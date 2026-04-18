import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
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
  TodoGenerationSource,
  TodoCommentResponseDto,
  TodoResponseDto,
  TodoTagResponseDto,
  UpdateTodoCommentDto,
  UpdateTodoDto,
} from "./dto/todo.dto";

const generatedTodoSchema = z.object({
  title: z.string().min(1).max(200),
  tagNames: z.array(z.string().min(1).max(50)),
  comments: z.array(z.string().min(1).max(1000)),
});

const generatedTodosSchema = z.object({
  tags: z.array(z.string().min(1).max(50)),
  todos: z.array(generatedTodoSchema),
});

type GeneratedTodoPayload = z.infer<typeof generatedTodoSchema>;
type GeneratedTodosPayload = z.infer<typeof generatedTodosSchema>;

@Injectable()
export class TodosService {
  constructor(
    @Inject(DrizzleAsyncProvider) private db: LibSQLDatabase<typeof schema>,
    private readonly llmConfigService: LLMConfigService,
  ) {}

  private normalizeTitle(title: string): string {
    const normalized = title.trim();
    if (!normalized) {
      throw new BadRequestException("Todo title cannot be empty");
    }
    return normalized;
  }

  private normalizeTagIds(tagIds: string[]): string[] {
    const normalized = tagIds.map((id) => id.trim());

    if (normalized.some((id) => id.length === 0)) {
      throw new BadRequestException("Tag IDs cannot be empty");
    }

    const unique = new Set(normalized);
    if (unique.size !== normalized.length) {
      throw new BadRequestException("Duplicate tag IDs are not allowed");
    }

    return normalized;
  }

  private normalizeCommentContent(content: string): string {
    const normalized = content.trim();
    if (!normalized) {
      throw new BadRequestException("Comment content cannot be empty");
    }
    return normalized;
  }

  private normalizePrompt(prompt: string): string {
    const normalized = prompt.trim();
    if (!normalized) {
      throw new BadRequestException("Prompt cannot be empty");
    }
    return normalized;
  }

  private normalizeModel(model: string): string {
    const normalized = model.trim();
    if (!normalized) {
      throw new BadRequestException("Model is required");
    }
    return normalized;
  }

  private normalizeTagName(name: string): string {
    const normalized = name.trim();

    if (!normalized) {
      throw new BadRequestException("Tag name cannot be empty");
    }

    if (normalized.length > 50) {
      throw new BadRequestException("Tag name cannot exceed 50 characters");
    }

    return normalized;
  }

  private toFallbackTitle(prompt: string, index: number, count: number): string {
    const compactPrompt = prompt.replace(/\s+/g, " ").trim();
    const suffix = count > 1 ? ` (${index + 1}/${count})` : "";
    const base = compactPrompt;
    const maxLength = 200;
    const allowedBaseLength = Math.max(1, maxLength - suffix.length);
    const trimmedBase = base.slice(0, allowedBaseLength).trimEnd();
    return `${trimmedBase}${suffix}`;
  }

  private extractPromptTagNames(prompt: string): string[] {
    const hashtagPattern = /#([a-zA-Z0-9_-]{1,50})/g;
    const matches = [...prompt.matchAll(hashtagPattern)].map((match) => match[1]);
    const normalized = matches.map((name) => this.normalizeTagName(name));
    return [...new Set(normalized)].slice(0, 5);
  }

  private buildGeneratedTagName(): string {
    return this.normalizeTagName(
      `ai-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`,
    );
  }

  private async resolveTagsByName(
    userId: string,
    tagNames: string[],
  ): Promise<TodoTagResponseDto[]> {
    if (tagNames.length === 0) {
      return [];
    }

    const uniqueNames = [...new Set(tagNames.map((name) => this.normalizeTagName(name)))];

    const existing = await this.db
      .select({ id: tag.id, name: tag.name })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.name, uniqueNames)));

    const existingByName = new Map(existing.map((item) => [item.name, item]));
    const now = new Date();

    for (const name of uniqueNames) {
      if (existingByName.has(name)) {
        continue;
      }

      const id = crypto.randomUUID();
      await this.db.insert(tag).values({
        id,
        userId,
        name,
        createdAt: now,
        updatedAt: now,
      });

      existingByName.set(name, { id, name });
    }

    return uniqueNames
      .map((name) => existingByName.get(name))
      .filter((item): item is TodoTagResponseDto => Boolean(item));
  }

  private normalizeGeneratedTagNames(names: string[], limit: number): string[] {
    const uniqueNames = new Set<string>();

    for (const rawName of names) {
      if (uniqueNames.size >= limit) {
        break;
      }

      if (typeof rawName !== "string") {
        continue;
      }

      try {
        uniqueNames.add(this.normalizeTagName(rawName));
      } catch {
        continue;
      }
    }

    return [...uniqueNames];
  }

  private normalizeGeneratedComments(comments: string[], limit: number): string[] {
    const normalizedComments: string[] = [];

    for (const rawComment of comments) {
      if (normalizedComments.length >= limit) {
        break;
      }

      if (typeof rawComment !== "string") {
        continue;
      }

      try {
        normalizedComments.push(this.normalizeCommentContent(rawComment));
      } catch {
        continue;
      }
    }

    return normalizedComments;
  }

  private normalizeGeneratedTitle(
    title: string | undefined,
    prompt: string,
    index: number,
    count: number,
  ): string {
    if (typeof title === "string") {
      try {
        return this.normalizeTitle(title);
      } catch {
        // Falls through to fallback title
      }
    }

    return this.toFallbackTitle(prompt, index, count);
  }

  private ensureTagPool(generatedTags: string[], prompt: string, count: number): string[] {
    const normalized = this.normalizeGeneratedTagNames(generatedTags, count);

    if (normalized.length < count) {
      const extractedPromptTags = this.extractPromptTagNames(prompt);
      const byName = new Set(normalized);

      for (const extractedTag of extractedPromptTags) {
        if (byName.size >= count) {
          break;
        }
        byName.add(extractedTag);
      }

      while (byName.size < count) {
        byName.add(this.buildGeneratedTagName());
      }

      return [...byName];
    }

    return normalized;
  }

  private normalizeGeneratedTodos(
    payload: GeneratedTodosPayload,
    prompt: string,
    count: number,
    sharedTagNames: string[],
  ): GeneratedTodoPayload[] {
    const sharedTagNameSet = new Set(sharedTagNames);
    const normalizedTodos: GeneratedTodoPayload[] = [];

    for (let index = 0; index < count; index += 1) {
      const candidate = payload.todos[index];
      const title = this.normalizeGeneratedTitle(candidate?.title, prompt, index, count);

      const normalizedTagNames = this.normalizeGeneratedTagNames(
        candidate?.tagNames ?? [],
        count,
      ).filter((name) => sharedTagNameSet.has(name));

      const normalizedComments = this.normalizeGeneratedComments(candidate?.comments ?? [], count);

      normalizedTodos.push({
        title,
        tagNames: normalizedTagNames,
        comments: normalizedComments,
      });
    }

    return normalizedTodos;
  }

  private async validateAndResolveTags(
    userId: string,
    tagIds: string[],
  ): Promise<TodoTagResponseDto[]> {
    if (tagIds.length === 0) {
      return [];
    }

    const found = await this.db
      .select({ id: tag.id, name: tag.name })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.id, tagIds)));

    if (found.length !== tagIds.length) {
      throw new BadRequestException("One or more tags are invalid or do not belong to this user");
    }

    const byId = new Map(found.map((row) => [row.id, row]));
    return tagIds.map((id) => {
      const row = byId.get(id);
      if (!row) {
        throw new BadRequestException("One or more tags are invalid or do not belong to this user");
      }
      return row;
    });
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
    const title = this.normalizeTitle(dto.title);
    const generationSource = dto.generationSource ?? TodoGenerationSource.MANUAL;
    const tagIds = this.normalizeTagIds(dto.tagIds ?? []);
    const resolvedTags = await this.validateAndResolveTags(userId, tagIds);
    const id = crypto.randomUUID();
    const now = new Date();

    await this.db.transaction(async (tx) => {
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
    const prompt = this.normalizePrompt(dto.prompt);
    const model = this.normalizeModel(dto.model);
    const count = dto.count ?? 3;

    const connection = await this.llmConfigService.getEnabledConfigOrThrow(
      userId,
      dto.connectionId,
    );
    const availableModels = await this.llmConfigService.listModelsForConnection(
      userId,
      dto.connectionId,
    );

    if (!availableModels.includes(model)) {
      throw new BadRequestException("Selected model is not available for this connection");
    }

    const apiKey = await this.llmConfigService.getDecryptedApiKey(userId, dto.connectionId);
    if (!apiKey) {
      throw new BadRequestException("Could not access API key for selected connection");
    }

    const provider = connection.provider as LLMProvider;
    const systemPrompt = [
      "You generate structured todo plans.",
      `Return exactly ${count} todos.`,
      `Return exactly ${count} unique tags in the top-level tags array.`,
      "Todos can mix and match any of those tags.",
      `For each todo, comments are optional and can be empty, but when present keep at most ${count} comments.`,
      "Do not use markdown.",
    ].join(" ");

    let generatedPayload: GeneratedTodosPayload;

    try {
      const modelProvider =
        provider === LLMProvider.OPENAI
          ? createOpenAI({ apiKey })
          : provider === LLMProvider.ANTHROPIC
            ? createAnthropic({ apiKey })
            : null;

      if (!modelProvider) {
        throw new BadRequestException("Unsupported LLM provider");
      }

      const { object } = await generateObject({
        model: modelProvider(model),
        schema: generatedTodosSchema,
        system: systemPrompt,
        prompt,
      });

      generatedPayload = object;
    } catch (error) {
      throw new BadRequestException(
        `Failed to generate todos: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }

    const tagPool = this.ensureTagPool(generatedPayload.tags, prompt, count);
    const normalizedTodos = this.normalizeGeneratedTodos(generatedPayload, prompt, count, tagPool);
    const resolvedTags = await this.resolveTagsByName(userId, tagPool);
    const tagsByName = new Map(resolvedTags.map((resolvedTag) => [resolvedTag.name, resolvedTag]));

    const todos: TodoResponseDto[] = [];
    await this.db.transaction(async (tx) => {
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
      updateData.title = this.normalizeTitle(dto.title);
    }

    if (dto.isCompleted !== undefined) {
      updateData.isCompleted = dto.isCompleted;
    }

    if (dto.generationSource !== undefined) {
      updateData.generationSource = dto.generationSource;
    }

    const normalizedTagIds =
      dto.tagIds !== undefined ? this.normalizeTagIds(dto.tagIds) : undefined;
    const resolvedTags =
      normalizedTagIds !== undefined
        ? await this.validateAndResolveTags(userId, normalizedTagIds)
        : undefined;

    await this.db.transaction(async (tx) => {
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

    const content = this.normalizeCommentContent(dto.content);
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
      updateData.content = this.normalizeCommentContent(dto.content);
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
