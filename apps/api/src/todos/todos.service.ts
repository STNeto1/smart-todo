import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { ResultSet } from "@libsql/client";
import { generateText, Output, stepCountIs, tool } from "ai";
import { and, asc, desc, eq, inArray, like, type SQL } from "drizzle-orm";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import type { SQLiteColumn, SQLiteTransaction } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { tag, todo, todoComment, todoTag } from "../database/schema";
import * as schema from "../database/schema";
import { LLMConfigService } from "../llm/llm-config.service";
import { LLMProvider } from "../llm/dto/llm-config.dto";
import {
  CreateTodoCommentDto,
  CreateTodoDto,
  GenerateTodosSyncRequestDto,
  GenerateTodosSyncResponseDto,
  TodoActivityItemDto,
  TodoGenerationJobActivityDto,
  TodoGenerationJobStatus,
  TodoGenerationSource,
  TodoCommentResponseDto,
  TodoResponseDto,
  TodoTagResponseDto,
  UpdateTodoCommentDto,
  UpdateTodoDto,
} from "./dto/todo.dto";
import { TodoGenerationJobService } from "./todo-generation.job.service";
import {
  assertUniqueTrimmedTagIds,
  requireNonEmptyTrimmed,
  requireTagNameTrimmed,
} from "./todos-field-validation";
import {
  clampGenerationLimit,
  ensureTagPool,
  extractJsonObjectFromModelText,
  generatedTodosSchema,
  isStructuredJsonSchemaUnsupportedError,
  normalizeGeneratedTodos,
  sanitizeGenerationSearchQuery,
  TODO_GENERATION_AGENT_MAX_STEPS,
  TODO_GENERATION_COMMENT_SEARCH_DEFAULT,
  TODO_GENERATION_COMMENT_SEARCH_MAX,
  TODO_GENERATION_COMMENT_SNIPPET_MAX,
  TODO_GENERATION_QUERY_MAX_LEN,
  TODO_GENERATION_TAG_LIST_DEFAULT,
  TODO_GENERATION_TAG_LIST_MAX,
  TODO_GENERATION_TODO_SEARCH_DEFAULT,
  TODO_GENERATION_TODO_SEARCH_MAX,
  type GeneratedTodosPayload,
} from "./todos-generation.utils";

const INVALID_TAGS_FOR_USER_MSG = "One or more tags are invalid or do not belong to this user";
const TODO_GENERATION_DEFAULT_TIMEOUT_MS = 20_000;
const TODO_GENERATION_TIMEOUT_MIN_MS = 1_000;
const TODO_GENERATION_TIMEOUT_REASON = "todo_generation_timeout";

type TodosDbTransaction = SQLiteTransaction<
  "async",
  ResultSet,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;
type TodosDbExecutor = LibSQLDatabase<typeof schema> | TodosDbTransaction;

@Injectable()
export class TodosService {
  constructor(
    @Inject(DrizzleAsyncProvider) private db: LibSQLDatabase<typeof schema>,
    private readonly llmConfigService: LLMConfigService,
    private readonly todoGenerationJobService: TodoGenerationJobService,
  ) {}

  private getTodoGenerationTimeoutMs(): number {
    const parsed = Number.parseInt(process.env.LLM_REQUEST_TIMEOUT_MS ?? "", 10);
    if (Number.isNaN(parsed) || parsed < TODO_GENERATION_TIMEOUT_MIN_MS) {
      return TODO_GENERATION_DEFAULT_TIMEOUT_MS;
    }
    return parsed;
  }

  private isAbortLikeError(error: unknown): boolean {
    if (error instanceof Error) {
      const name = error.name.toLowerCase();
      const message = error.message.toLowerCase();
      return name.includes("abort") || message.includes("abort");
    }
    if (typeof error === "string") {
      return error.toLowerCase().includes("abort");
    }
    return false;
  }

  private async runWithTodoGenerationTimeout<T>(
    fn: (abortSignal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const timeoutMs = this.getTodoGenerationTimeoutMs();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(TODO_GENERATION_TIMEOUT_REASON), timeoutMs);

    try {
      return await fn(controller.signal);
    } catch (error) {
      if (this.isAbortLikeError(error)) {
        throw new BadRequestException(
          `Failed to generate todos: LLM request timed out after ${timeoutMs}ms`,
        );
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  private buildUserScopedOptionalSubstringConditions(
    userId: string,
    matchColumn: SQLiteColumn,
    query: string | undefined,
  ): SQL[] {
    const q = sanitizeGenerationSearchQuery(query);
    const conditions: SQL[] = [eq(todo.userId, userId)];
    if (q !== undefined) {
      conditions.push(like(matchColumn, `%${q}%`));
    }
    return conditions;
  }

  private async resolveTagsByNameInTx(
    tx: TodosDbExecutor,
    userId: string,
    tagNames: string[],
  ): Promise<TodoTagResponseDto[]> {
    if (tagNames.length === 0) {
      return [];
    }

    const uniqueNames = [...new Set(tagNames.map((name) => requireTagNameTrimmed(name)))];
    const now = new Date();

    const existing = await tx
      .select({ id: tag.id, name: tag.name })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.name, uniqueNames)));

    const existingByName = new Map(existing.map((item) => [item.name, item]));

    for (const name of uniqueNames) {
      if (existingByName.has(name)) {
        continue;
      }

      const id = crypto.randomUUID();
      await tx
        .insert(tag)
        .values({
          id,
          userId,
          name,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: [tag.userId, tag.name] });
    }

    const resolved = await tx
      .select({ id: tag.id, name: tag.name })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.name, uniqueNames)));

    const byName = new Map(resolved.map((row) => [row.name, row]));
    return uniqueNames
      .map((name) => byName.get(name))
      .filter((item): item is TodoTagResponseDto => Boolean(item));
  }

  private async listTagsForGeneration(userId: string, limit: number): Promise<{ tags: string[] }> {
    const rows = await this.db
      .select({ name: tag.name })
      .from(tag)
      .where(eq(tag.userId, userId))
      .orderBy(asc(tag.name))
      .limit(limit);

    return { tags: rows.map((row) => row.name) };
  }

  private async searchTodosForGeneration(
    userId: string,
    query: string | undefined,
    limit: number,
  ): Promise<
    Array<{
      title: string;
      tagNames: string[];
      isCompleted: boolean;
      createdAt: string | null;
    }>
  > {
    const conditions = this.buildUserScopedOptionalSubstringConditions(userId, todo.title, query);

    const rows = await this.db
      .select({
        id: todo.id,
        title: todo.title,
        isCompleted: todo.isCompleted,
        createdAt: todo.createdAt,
      })
      .from(todo)
      .where(and(...conditions))
      .orderBy(desc(todo.createdAt))
      .limit(limit);

    const tagsByTodo = await this.getTagsForTodoIds(rows.map((row) => row.id));

    return rows.map((row) => ({
      title: row.title,
      tagNames: (tagsByTodo.get(row.id) ?? []).map((t) => t.name),
      isCompleted: row.isCompleted,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    }));
  }

  private async searchCommentsForGeneration(
    userId: string,
    query: string | undefined,
    limit: number,
  ): Promise<Array<{ content: string; todoTitle: string }>> {
    const conditions = this.buildUserScopedOptionalSubstringConditions(
      userId,
      todoComment.content,
      query,
    );

    const rows = await this.db
      .select({
        content: todoComment.content,
        todoTitle: todo.title,
      })
      .from(todoComment)
      .innerJoin(todo, eq(todoComment.todoId, todo.id))
      .where(and(...conditions))
      .orderBy(desc(todoComment.createdAt))
      .limit(limit);

    return rows.map((row) => {
      const content =
        row.content.length > TODO_GENERATION_COMMENT_SNIPPET_MAX
          ? `${row.content.slice(0, TODO_GENERATION_COMMENT_SNIPPET_MAX)}…`
          : row.content;
      return { content, todoTitle: row.todoTitle };
    });
  }

  private buildTodoGenerationTools(userId: string) {
    return {
      listUserTags: tool({
        description:
          "List tag names this user already uses. Prefer reusing these names in generated todos when they fit the request.",
        inputSchema: z.object({
          limit: z
            .number()
            .int()
            .optional()
            .describe("Maximum number of tag names to return (server-capped)."),
        }),
        execute: async ({ limit }) => {
          const cap = clampGenerationLimit(
            limit,
            TODO_GENERATION_TAG_LIST_DEFAULT,
            TODO_GENERATION_TAG_LIST_MAX,
          );
          return this.listTagsForGeneration(userId, cap);
        },
      }),
      searchUserTodos: tool({
        description:
          "Search this user's existing todos by optional title substring, or list their most recent todos when query is omitted. Use for title wording and tagging patterns.",
        inputSchema: z.object({
          query: z
            .string()
            .max(TODO_GENERATION_QUERY_MAX_LEN)
            .optional()
            .describe("Substring to match against todo titles (optional)."),
          limit: z.number().int().optional().describe("Maximum rows to return (server-capped)."),
        }),
        execute: async ({ query, limit }) => {
          const cap = clampGenerationLimit(
            limit,
            TODO_GENERATION_TODO_SEARCH_DEFAULT,
            TODO_GENERATION_TODO_SEARCH_MAX,
          );
          return this.searchTodosForGeneration(userId, query, cap);
        },
      }),
      searchUserComments: tool({
        description:
          "Search this user's existing todo comments by optional text substring, or list recent comments when query is omitted. Use for comment tone and length.",
        inputSchema: z.object({
          query: z
            .string()
            .max(TODO_GENERATION_QUERY_MAX_LEN)
            .optional()
            .describe("Substring to match against comment text (optional)."),
          limit: z.number().int().optional().describe("Maximum rows to return (server-capped)."),
        }),
        execute: async ({ query, limit }) => {
          const cap = clampGenerationLimit(
            limit,
            TODO_GENERATION_COMMENT_SEARCH_DEFAULT,
            TODO_GENERATION_COMMENT_SEARCH_MAX,
          );
          return this.searchCommentsForGeneration(userId, query, cap);
        },
      }),
    };
  }

  private assertNotInjectedTodoGenerationFailure(): void {
    if (process.env.NODE_ENV === "production") {
      return;
    }

    const alwaysRaw = process.env.DEBUG_TODO_GENERATION_FAIL_ALWAYS?.trim().toLowerCase();
    const failAlways = alwaysRaw === "1" || alwaysRaw === "true" || alwaysRaw === "yes";

    if (failAlways) {
      throw new BadRequestException(
        "Simulated todo generation failure (DEBUG_TODO_GENERATION_FAIL_ALWAYS)",
      );
    }

    const probRaw = process.env.DEBUG_TODO_GENERATION_FAIL_PROBABILITY?.trim();
    if (!probRaw) {
      return;
    }

    const probability = Number.parseFloat(probRaw);
    if (!Number.isFinite(probability) || probability <= 0) {
      return;
    }

    const p = Math.min(1, Math.max(0, probability));
    if (Math.random() < p) {
      throw new BadRequestException(
        "Simulated todo generation failure (DEBUG_TODO_GENERATION_FAIL_PROBABILITY)",
      );
    }
  }

  private async generateStructuredTodosPayload(
    languageModel: Parameters<typeof generateText>[0]["model"],
    systemPrompt: string,
    prompt: string,
    userId: string,
  ): Promise<GeneratedTodosPayload> {
    const tools = this.buildTodoGenerationTools(userId);
    const shared = {
      model: languageModel,
      system: systemPrompt,
      tools,
      stopWhen: stepCountIs(TODO_GENERATION_AGENT_MAX_STEPS),
    } as const;

    try {
      const { output } = await this.runWithTodoGenerationTimeout((abortSignal) =>
        generateText({
          ...shared,
          output: Output.object({
            schema: generatedTodosSchema,
          }),
          prompt,
          abortSignal,
        }),
      );
      return output;
    } catch (error) {
      if (!isStructuredJsonSchemaUnsupportedError(error)) {
        throw error;
      }

      const jsonPrompt = `${prompt}\n\nRespond with ONLY one JSON object (no markdown, no prose) with this exact shape: {"tags": string[], "todos": [{"title": string, "tagNames": string[], "comments": string[]}]}.`;
      const { text } = await this.runWithTodoGenerationTimeout((abortSignal) =>
        generateText({
          ...shared,
          prompt: jsonPrompt,
          abortSignal,
        }),
      );

      let parsed: unknown;
      try {
        parsed = extractJsonObjectFromModelText(text);
      } catch (parseError) {
        throw new BadRequestException(
          `Failed to generate todos: could not parse JSON from model: ${parseError instanceof Error ? parseError.message : "Unknown parse error"}`,
        );
      }

      const result = generatedTodosSchema.safeParse(parsed);
      if (!result.success) {
        throw new BadRequestException(
          `Failed to generate todos: model returned invalid JSON structure — ${result.error.message}`,
        );
      }

      return result.data;
    }
  }

  private async validateAndResolveTags(
    dbOrTx: TodosDbExecutor,
    userId: string,
    tagIds: string[],
  ): Promise<TodoTagResponseDto[]> {
    if (tagIds.length === 0) {
      return [];
    }

    const found = await dbOrTx
      .select({ id: tag.id, name: tag.name })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.id, tagIds)));

    if (found.length !== tagIds.length) {
      throw new BadRequestException(INVALID_TAGS_FOR_USER_MSG);
    }

    const byId = new Map(found.map((row) => [row.id, row]));
    return tagIds.map((id) => byId.get(id)!);
  }

  private async getTagsForTodoIds(todoIds: string[]): Promise<Map<string, TodoTagResponseDto[]>> {
    const tagsByTodo = new Map<string, TodoTagResponseDto[]>();

    if (todoIds.length === 0) {
      return tagsByTodo;
    }

    const rows = await this.db
      .select({
        todoId: todoTag.todoId,
        tagId: tag.id,
        tagName: tag.name,
      })
      .from(todoTag)
      .innerJoin(tag, eq(todoTag.tagId, tag.id))
      .where(inArray(todoTag.todoId, todoIds));

    for (const row of rows) {
      const current = tagsByTodo.get(row.todoId) ?? [];
      current.push({
        id: row.tagId,
        name: row.tagName,
      });
      tagsByTodo.set(row.todoId, current);
    }

    return tagsByTodo;
  }

  private toCommentResponseDto(record: typeof todoComment.$inferSelect): TodoCommentResponseDto {
    return {
      id: record.id,
      content: record.content,
      generationSource: record.generationSource as TodoGenerationSource,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private async getCommentsForTodoIds(
    todoIds: string[],
  ): Promise<Map<string, TodoCommentResponseDto[]>> {
    const commentsByTodo = new Map<string, TodoCommentResponseDto[]>();

    if (todoIds.length === 0) {
      return commentsByTodo;
    }

    const rows = await this.db
      .select()
      .from(todoComment)
      .where(inArray(todoComment.todoId, todoIds))
      .orderBy(asc(todoComment.createdAt));

    for (const row of rows) {
      const current = commentsByTodo.get(row.todoId) ?? [];
      current.push(this.toCommentResponseDto(row));
      commentsByTodo.set(row.todoId, current);
    }

    return commentsByTodo;
  }

  private toResponseDto(
    record: typeof todo.$inferSelect,
    tags: TodoTagResponseDto[],
    comments: TodoCommentResponseDto[],
  ): TodoResponseDto {
    return {
      id: record.id,
      title: record.title,
      isCompleted: record.isCompleted,
      generationSource: record.generationSource as TodoGenerationSource,
      tags,
      comments,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  async findAll(userId: string): Promise<TodoResponseDto[]> {
    const records = await this.db
      .select()
      .from(todo)
      .where(eq(todo.userId, userId))
      .orderBy(desc(todo.createdAt));

    const tagsByTodo = await this.getTagsForTodoIds(records.map((record) => record.id));
    const commentsByTodo = await this.getCommentsForTodoIds(records.map((record) => record.id));

    return records.map((record) =>
      this.toResponseDto(
        record,
        tagsByTodo.get(record.id) ?? [],
        commentsByTodo.get(record.id) ?? [],
      ),
    );
  }

  async findActivityFeed(userId: string): Promise<TodoActivityItemDto[]> {
    const [todos, jobRows] = await Promise.all([
      this.findAll(userId),
      this.todoGenerationJobService.listIncompleteJobsForUser(userId),
    ]);

    const items: TodoActivityItemDto[] = [
      ...todos.map((todoItem) => ({
        kind: "todo" as const,
        createdAt: todoItem.createdAt,
        todo: todoItem,
      })),
      ...jobRows.map((row) => {
        const req = JSON.parse(row.requestJson) as {
          prompt: string;
          connectionId: string;
          model: string;
          count: number;
        };
        const generationJob: TodoGenerationJobActivityDto = {
          id: row.id,
          status: row.status as TodoGenerationJobStatus,
          error: row.error ?? undefined,
          prompt: req.prompt,
          connectionId: req.connectionId,
          model: req.model,
          count: req.count,
        };
        return {
          kind: "generation_job" as const,
          createdAt: row.createdAt,
          generationJob,
        };
      }),
    ];

    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return items;
  }

  async findOne(userId: string, id: string): Promise<TodoResponseDto> {
    const result = await this.db
      .select()
      .from(todo)
      .where(and(eq(todo.id, id), eq(todo.userId, userId)))
      .limit(1);

    if (result.length === 0) {
      throw new NotFoundException("Todo not found");
    }

    const tagsByTodo = await this.getTagsForTodoIds([id]);
    const commentsByTodo = await this.getCommentsForTodoIds([id]);
    return this.toResponseDto(result[0], tagsByTodo.get(id) ?? [], commentsByTodo.get(id) ?? []);
  }

  async create(userId: string, dto: CreateTodoDto): Promise<TodoResponseDto> {
    const title = requireNonEmptyTrimmed(dto.title, "Todo title cannot be empty");
    const generationSource = dto.generationSource ?? TodoGenerationSource.MANUAL;
    const tagIds = assertUniqueTrimmedTagIds(dto.tagIds ?? []);
    const id = crypto.randomUUID();
    const now = new Date();

    let resolvedTags: TodoTagResponseDto[] = [];

    await this.db.transaction(async (tx) => {
      resolvedTags = await this.validateAndResolveTags(tx, userId, tagIds);

      await tx.insert(todo).values({
        id,
        userId,
        title,
        isCompleted: false,
        generationSource,
        createdAt: now,
        updatedAt: now,
      });

      if (tagIds.length > 0) {
        await tx.insert(todoTag).values(
          tagIds.map((tagId) => ({
            id: crypto.randomUUID(),
            todoId: id,
            tagId,
            createdAt: now,
          })),
        );
      }
    });

    return {
      id,
      title,
      isCompleted: false,
      generationSource,
      tags: resolvedTags,
      comments: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  async generateSync(
    userId: string,
    dto: GenerateTodosSyncRequestDto,
  ): Promise<GenerateTodosSyncResponseDto> {
    return this.generateAndPersistTodos(userId, dto);
  }

  async generateAndPersistTodos(
    userId: string,
    dto: GenerateTodosSyncRequestDto,
  ): Promise<GenerateTodosSyncResponseDto> {
    const prompt = requireNonEmptyTrimmed(dto.prompt, "Prompt cannot be empty");
    const model = requireNonEmptyTrimmed(dto.model, "Model is required");
    const count = dto.count ?? 3;

    const connection = await this.llmConfigService.getEnabledConfigOrThrow(
      userId,
      dto.connectionId,
    );
    const availableModels = await this.llmConfigService.listModelsForConnection(
      userId,
      dto.connectionId,
    );

    if (!availableModels.some((entry) => entry.id === model)) {
      throw new BadRequestException("Selected model is not available for this connection");
    }

    const apiKey = await this.llmConfigService.getDecryptedApiKey(userId, dto.connectionId);
    if (!apiKey) {
      throw new BadRequestException("Could not access API key for selected connection");
    }

    const provider = connection.provider as LLMProvider;
    const systemPrompt = [
      "You generate structured todo plans.",
      "Before finalizing, you may call tools to read this user's existing tags, past todos, and past comments.",
      "Prefer reusing their existing tag names when they fit the request; align title wording and comment tone with examples when helpful.",
      `Return exactly ${count} todos.`,
      `Return exactly ${count} unique tags in the top-level tags array.`,
      "Todos can mix and match any of those tags.",
      `For each todo, comments are optional and can be empty, but when present keep at most ${count} comments.`,
      "Do not use markdown.",
    ].join(" ");

    const modelProvider =
      provider === LLMProvider.OPENAI
        ? createOpenAI({ apiKey })
        : provider === LLMProvider.ANTHROPIC
          ? createAnthropic({ apiKey })
          : null;

    if (!modelProvider) {
      throw new BadRequestException("Unsupported LLM provider");
    }

    const languageModel = modelProvider(model);

    this.assertNotInjectedTodoGenerationFailure();

    let generatedPayload: GeneratedTodosPayload;

    try {
      generatedPayload = await this.generateStructuredTodosPayload(
        languageModel,
        systemPrompt,
        prompt,
        userId,
      );
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        `Failed to generate todos: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }

    const tagPool = ensureTagPool(generatedPayload.tags, prompt, count);
    const normalizedTodos = normalizeGeneratedTodos(generatedPayload, prompt, count, tagPool);

    const todos: TodoResponseDto[] = [];
    await this.db.transaction(async (tx) => {
      const resolvedTags = await this.resolveTagsByNameInTx(tx, userId, tagPool);
      const tagsByName = new Map(
        resolvedTags.map((resolvedTag) => [resolvedTag.name, resolvedTag]),
      );

      for (const generatedTodo of normalizedTodos) {
        const id = crypto.randomUUID();
        const now = new Date();

        await tx.insert(todo).values({
          id,
          userId,
          title: generatedTodo.title,
          isCompleted: false,
          generationSource: TodoGenerationSource.AI,
          createdAt: now,
          updatedAt: now,
        });

        const selectedTags = generatedTodo.tagNames
          .map((name) => tagsByName.get(name))
          .filter((value): value is TodoTagResponseDto => Boolean(value));
        const uniqueSelectedTags = [
          ...new Map(selectedTags.map((item) => [item.id, item])).values(),
        ];

        if (uniqueSelectedTags.length > 0) {
          await tx.insert(todoTag).values(
            uniqueSelectedTags.map((resolvedTag) => ({
              id: crypto.randomUUID(),
              todoId: id,
              tagId: resolvedTag.id,
              createdAt: now,
            })),
          );
        }

        const createdComments = generatedTodo.comments.map((content) => ({
          id: crypto.randomUUID(),
          todoId: id,
          content,
          generationSource: TodoGenerationSource.AI,
          createdAt: now,
          updatedAt: now,
        }));

        if (createdComments.length > 0) {
          await tx.insert(todoComment).values(createdComments);
        }

        todos.push({
          id,
          title: generatedTodo.title,
          isCompleted: false,
          generationSource: TodoGenerationSource.AI,
          tags: uniqueSelectedTags,
          comments: createdComments.map((comment) => ({
            id: comment.id,
            content: comment.content,
            generationSource: comment.generationSource,
            createdAt: comment.createdAt,
            updatedAt: comment.updatedAt,
          })),
          createdAt: now,
          updatedAt: now,
        });
      }
    });

    return {
      mocked: false,
      connectionId: dto.connectionId,
      provider: connection.provider as LLMProvider,
      model,
      todos,
    };
  }

  async update(userId: string, id: string, dto: UpdateTodoDto): Promise<TodoResponseDto> {
    const current = await this.db
      .select()
      .from(todo)
      .where(and(eq(todo.id, id), eq(todo.userId, userId)))
      .limit(1);

    if (current.length === 0) {
      throw new NotFoundException("Todo not found");
    }

    const updateData: Partial<typeof todo.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (dto.title !== undefined) {
      updateData.title = requireNonEmptyTrimmed(dto.title, "Todo title cannot be empty");
    }

    if (dto.isCompleted !== undefined) {
      updateData.isCompleted = dto.isCompleted;
    }

    if (dto.generationSource !== undefined) {
      updateData.generationSource = dto.generationSource;
    }

    const normalizedTagIds =
      dto.tagIds !== undefined ? assertUniqueTrimmedTagIds(dto.tagIds) : undefined;
    let resolvedTags: TodoTagResponseDto[] | undefined;

    await this.db.transaction(async (tx) => {
      if (normalizedTagIds !== undefined) {
        resolvedTags = await this.validateAndResolveTags(tx, userId, normalizedTagIds);
      }

      await tx
        .update(todo)
        .set(updateData)
        .where(and(eq(todo.id, id), eq(todo.userId, userId)));

      if (normalizedTagIds !== undefined) {
        await tx.delete(todoTag).where(eq(todoTag.todoId, id));

        if (normalizedTagIds.length > 0) {
          const now = new Date();
          await tx.insert(todoTag).values(
            normalizedTagIds.map((tagId) => ({
              id: crypto.randomUUID(),
              todoId: id,
              tagId,
              createdAt: now,
            })),
          );
        }
      }
    });

    const updatedRecord = {
      ...current[0],
      ...updateData,
      title: updateData.title ?? current[0].title,
      isCompleted: updateData.isCompleted ?? current[0].isCompleted,
      generationSource: updateData.generationSource ?? current[0].generationSource,
      updatedAt: updateData.updatedAt ?? current[0].updatedAt,
    } as typeof todo.$inferSelect;

    const tags = resolvedTags ?? (await this.getTagsForTodoIds([id])).get(id) ?? [];
    const comments = (await this.getCommentsForTodoIds([id])).get(id) ?? [];

    return this.toResponseDto(updatedRecord, tags, comments);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.db
      .select({ id: todo.id })
      .from(todo)
      .where(and(eq(todo.id, id), eq(todo.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      throw new NotFoundException("Todo not found");
    }

    await this.db.delete(todo).where(and(eq(todo.id, id), eq(todo.userId, userId)));
  }

  async createComment(
    userId: string,
    todoId: string,
    dto: CreateTodoCommentDto,
  ): Promise<TodoCommentResponseDto> {
    const parentTodo = await this.db
      .select({ id: todo.id })
      .from(todo)
      .where(and(eq(todo.id, todoId), eq(todo.userId, userId)))
      .limit(1);

    if (parentTodo.length === 0) {
      throw new NotFoundException("Todo not found");
    }

    const content = requireNonEmptyTrimmed(dto.content, "Comment content cannot be empty");
    const generationSource = dto.generationSource ?? TodoGenerationSource.MANUAL;
    const id = crypto.randomUUID();
    const now = new Date();

    await this.db.insert(todoComment).values({
      id,
      todoId,
      content,
      generationSource,
      createdAt: now,
      updatedAt: now,
    });

    return {
      id,
      content,
      generationSource,
      createdAt: now,
      updatedAt: now,
    };
  }

  async updateComment(
    userId: string,
    todoId: string,
    commentId: string,
    dto: UpdateTodoCommentDto,
  ): Promise<TodoCommentResponseDto> {
    const current = await this.db
      .select({
        id: todoComment.id,
        todoId: todoComment.todoId,
        content: todoComment.content,
        generationSource: todoComment.generationSource,
        createdAt: todoComment.createdAt,
        updatedAt: todoComment.updatedAt,
      })
      .from(todoComment)
      .innerJoin(todo, eq(todoComment.todoId, todo.id))
      .where(
        and(eq(todoComment.id, commentId), eq(todoComment.todoId, todoId), eq(todo.userId, userId)),
      )
      .limit(1);

    if (current.length === 0) {
      throw new NotFoundException("Comment not found");
    }

    const updateData: Partial<typeof todoComment.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (dto.content !== undefined) {
      updateData.content = requireNonEmptyTrimmed(dto.content, "Comment content cannot be empty");
    }

    if (dto.generationSource !== undefined) {
      updateData.generationSource = dto.generationSource;
    }

    await this.db
      .update(todoComment)
      .set(updateData)
      .where(and(eq(todoComment.id, commentId), eq(todoComment.todoId, todoId)));

    const updated = {
      ...current[0],
      ...updateData,
      content: updateData.content ?? current[0].content,
      generationSource: updateData.generationSource ?? current[0].generationSource,
      updatedAt: updateData.updatedAt ?? current[0].updatedAt,
    } as typeof todoComment.$inferSelect;

    return this.toCommentResponseDto(updated);
  }

  async removeComment(userId: string, todoId: string, commentId: string): Promise<void> {
    const existing = await this.db
      .select({ id: todoComment.id })
      .from(todoComment)
      .innerJoin(todo, eq(todoComment.todoId, todo.id))
      .where(
        and(eq(todoComment.id, commentId), eq(todoComment.todoId, todoId), eq(todo.userId, userId)),
      )
      .limit(1);

    if (existing.length === 0) {
      throw new NotFoundException("Comment not found");
    }

    await this.db
      .delete(todoComment)
      .where(and(eq(todoComment.id, commentId), eq(todoComment.todoId, todoId)));
  }
}
