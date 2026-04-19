import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { generateText } from "ai";
import { eq } from "drizzle-orm";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { todo } from "../database/schema";
import { LLMConfigService } from "../llm/llm-config.service";
import { LLMProvider } from "../llm/dto/llm-config.dto";
import { createTestDatabase } from "../test-utils/create-test-database";
import { clearUserTodoData, insertTestTag, insertTestUser } from "../test-utils/seed-test-user";
import { TodoGenerationJobService } from "./todo-generation.job.service";
import { TodoGenerationSource } from "./dto/todo.dto";
import { TodosService } from "./todos.service";

jest.mock("ai", () => ({
  ...jest.requireActual("ai"),
  generateText: jest.fn(),
}));

const mockedGenerateText = jest.mocked(generateText);

function buildGeneratedPayload(count: number) {
  const tags = Array.from({ length: count }, (_, i) => `tag-${i}`);
  const todos = Array.from({ length: count }, (_, i) => ({
    title: `Task ${i + 1}`,
    tagNames: [tags[i]!],
    comments: [] as string[],
  }));
  return { tags, todos };
}

function buildGeneratedPayloadWithComments(count: number) {
  const tags = Array.from({ length: count }, (_, i) => `tag-${i}`);
  const todos = Array.from({ length: count }, (_, i) => ({
    title: `Task ${i + 1}`,
    tagNames: [tags[i]!],
    comments: [`Comment ${i + 1}`],
  }));
  return { tags, todos };
}

describe("TodosService", () => {
  let service: TodosService;
  let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
  const userId = "00000000-0000-4000-8000-000000000001";
  const connectionId = "10000000-0000-4000-8000-000000000002";

  const llmConfigServiceMock = {
    getEnabledConfigOrThrow: jest.fn(),
    listModelsForConnection: jest.fn(),
    getDecryptedApiKey: jest.fn(),
  };

  const todoGenerationJobServiceMock = {
    listIncompleteJobsForUser: jest.fn().mockResolvedValue([]),
  };

  beforeAll(async () => {
    testDb = await createTestDatabase();
    await insertTestUser(testDb.db, { id: userId });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      providers: [
        TodosService,
        { provide: DrizzleAsyncProvider, useValue: testDb.db },
        { provide: LLMConfigService, useValue: llmConfigServiceMock },
        { provide: TodoGenerationJobService, useValue: todoGenerationJobServiceMock },
      ],
    }).compile();

    service = moduleFixture.get(TodosService);
  });

  afterAll(() => {
    testDb.cleanup();
  });

  beforeEach(async () => {
    await clearUserTodoData(testDb.db, userId);
    jest.clearAllMocks();
    llmConfigServiceMock.getEnabledConfigOrThrow.mockResolvedValue({
      id: connectionId,
      userId,
      provider: LLMProvider.OPENAI,
      isEnabled: true,
    } as never);
    llmConfigServiceMock.listModelsForConnection.mockResolvedValue([
      { id: "gpt-4o", displayName: "GPT-4o" },
    ]);
    llmConfigServiceMock.getDecryptedApiKey.mockResolvedValue("sk-test-key");
    todoGenerationJobServiceMock.listIncompleteJobsForUser.mockResolvedValue([]);
    mockedGenerateText.mockReset();
  });

  describe("create", () => {
    it("throws when title is empty after trim", async () => {
      await expect(service.create(userId, { title: "   " } as never)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("throws on duplicate tag IDs", async () => {
      await expect(
        service.create(userId, {
          title: "Hi",
          tagIds: ["a", "a"],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("persists a todo", async () => {
      const created = await service.create(userId, { title: "Buy milk" });
      expect(created.title).toBe("Buy milk");
      const rows = await testDb.db.select().from(todo).where(eq(todo.userId, userId));
      expect(rows).toHaveLength(1);
    });
  });

  describe("findOne", () => {
    it("throws when todo is missing", async () => {
      await expect(
        service.findOne(userId, "00000000-0000-4000-8000-000000000099"),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("returns a todo when present", async () => {
      const created = await service.create(userId, { title: "X" });
      const found = await service.findOne(userId, created.id);
      expect(found.id).toBe(created.id);
    });
  });

  describe("generateAndPersistTodos", () => {
    const baseDto = {
      prompt: "Plan my day",
      connectionId,
      model: "gpt-4o",
      count: 2,
    };

    it("throws when model is not available for connection", async () => {
      llmConfigServiceMock.listModelsForConnection.mockResolvedValue([
        { id: "other-model", displayName: "Other" },
      ]);
      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("throws when API key is missing", async () => {
      llmConfigServiceMock.getDecryptedApiKey.mockResolvedValue(null as never);
      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("persists todos when generateText returns structured output", async () => {
      const payload = buildGeneratedPayload(2);
      mockedGenerateText.mockResolvedValue({ output: payload } as never);

      const result = await service.generateAndPersistTodos(userId, baseDto);
      expect(result.todos).toHaveLength(2);
      const rows = await testDb.db.select().from(todo).where(eq(todo.userId, userId));
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.generationSource === "ai")).toBe(true);
    });

    it("falls back to JSON parse path when structured output is unsupported", async () => {
      const payload = buildGeneratedPayload(2);
      mockedGenerateText
        .mockRejectedValueOnce(new Error("json_schema is not supported"))
        .mockResolvedValueOnce({ text: JSON.stringify(payload) } as never);

      const result = await service.generateAndPersistTodos(userId, baseDto);
      expect(result.todos).toHaveLength(2);
    });

    it("wraps generic generateText errors in BadRequestException", async () => {
      mockedGenerateText.mockRejectedValue(new Error("upstream failure"));
      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          message: expect.stringContaining("Failed to generate todos"),
        }),
      });
    });

    it("rethrows BadRequestException from generation unchanged", async () => {
      mockedGenerateText.mockRejectedValue(new BadRequestException("blocked"));
      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          message: "blocked",
        }),
      });
    });

    it("maps aborted generation requests to timeout error", async () => {
      const abortError = new Error("The operation was aborted");
      abortError.name = "AbortError";
      mockedGenerateText.mockRejectedValue(abortError);

      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          message: "Failed to generate todos: LLM request timed out after 20000ms",
        }),
      });
    });

    it("throws Unsupported LLM provider for unknown provider", async () => {
      llmConfigServiceMock.getEnabledConfigOrThrow.mockResolvedValue({
        id: connectionId,
        userId,
        provider: "unknown-provider",
        isEnabled: true,
      } as never);
      mockedGenerateText.mockResolvedValue({ output: buildGeneratedPayload(2) } as never);
      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          message: "Unsupported LLM provider",
        }),
      });
    });

    it("uses Anthropic when connection is anthropic", async () => {
      llmConfigServiceMock.getEnabledConfigOrThrow.mockResolvedValue({
        id: connectionId,
        userId,
        provider: LLMProvider.ANTHROPIC,
        isEnabled: true,
      } as never);
      llmConfigServiceMock.listModelsForConnection.mockResolvedValue([
        { id: "claude-3-5-sonnet-20241022", displayName: "Claude 3.5 Sonnet" },
      ]);
      const payload = buildGeneratedPayload(2);
      mockedGenerateText.mockResolvedValue({ output: payload } as never);

      const result = await service.generateAndPersistTodos(userId, {
        ...baseDto,
        model: "claude-3-5-sonnet-20241022",
      });
      expect(result.provider).toBe(LLMProvider.ANTHROPIC);
      expect(result.todos).toHaveLength(2);
    });

    it("persists AI comments when model returns them", async () => {
      const payload = buildGeneratedPayloadWithComments(2);
      mockedGenerateText.mockResolvedValue({ output: payload } as never);

      const result = await service.generateAndPersistTodos(userId, baseDto);
      expect(result.todos[0].comments).toHaveLength(1);
      expect(result.todos[0].comments[0].content).toBe("Comment 1");
    });

    it("throws when fallback JSON cannot be parsed", async () => {
      mockedGenerateText
        .mockRejectedValueOnce(new Error("json_schema is not supported"))
        .mockResolvedValueOnce({ text: "not valid json {" } as never);

      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          message: expect.stringContaining("could not parse JSON from model"),
        }),
      });
    });

    it("throws when fallback JSON fails schema validation", async () => {
      mockedGenerateText
        .mockRejectedValueOnce(new Error("json_schema is not supported"))
        .mockResolvedValueOnce({ text: JSON.stringify({ wrong: true }) } as never);

      await expect(service.generateAndPersistTodos(userId, baseDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          message: expect.stringContaining("invalid JSON structure"),
        }),
      });
    });
  });

  describe("findAll", () => {
    it("returns empty list when user has no todos", async () => {
      expect(await service.findAll(userId)).toEqual([]);
    });

    it("returns todos ordered by creation", async () => {
      await service.create(userId, { title: "First" });
      await service.create(userId, { title: "Second" });
      const all = await service.findAll(userId);
      expect(all).toHaveLength(2);
      expect(all[0].title).toBe("Second");
      expect(all[1].title).toBe("First");
    });
  });

  describe("findActivityFeed", () => {
    it("merges todos and generation jobs", async () => {
      const jobCreated = new Date("2026-06-01T12:00:00.000Z");
      todoGenerationJobServiceMock.listIncompleteJobsForUser.mockResolvedValue([
        {
          id: "job-1",
          userId,
          status: "queued",
          error: null,
          requestJson: JSON.stringify({
            prompt: "Gen prompt",
            connectionId,
            model: "gpt-4o",
            count: 2,
          }),
          bullJobId: null,
          createdAt: jobCreated,
          updatedAt: jobCreated,
        },
      ] as never);

      await service.create(userId, { title: "Manual todo" });
      const feed = await service.findActivityFeed(userId);

      const kinds = feed.map((i) => i.kind);
      expect(kinds).toContain("todo");
      expect(kinds).toContain("generation_job");
      const jobItem = feed.find((i) => i.kind === "generation_job");
      expect(jobItem?.kind === "generation_job" && jobItem.generationJob.prompt).toBe("Gen prompt");
    });
  });

  describe("create with tags", () => {
    it("associates existing tags", async () => {
      const tagId = "20000000-0000-4000-8000-000000000001";
      await insertTestTag(testDb.db, { id: tagId, userId, name: "work" });

      const created = await service.create(userId, { title: "Tagged", tagIds: [tagId] });
      expect(created.tags).toHaveLength(1);
      expect(created.tags[0].name).toBe("work");
    });

    it("throws when tag id does not exist for user", async () => {
      await expect(
        service.create(userId, {
          title: "Nope",
          tagIds: ["30000000-0000-4000-8000-000000000099"],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe("update", () => {
    it("throws when todo not found", async () => {
      await expect(
        service.update(userId, "40000000-0000-4000-8000-000000000001", { title: "x" }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("updates title and completion", async () => {
      const created = await service.create(userId, { title: "Old" });
      const updated = await service.update(userId, created.id, {
        title: "New",
        isCompleted: true,
      });
      expect(updated.title).toBe("New");
      expect(updated.isCompleted).toBe(true);
    });

    it("replaces tags when tagIds provided", async () => {
      const tagA = "50000000-0000-4000-8000-000000000001";
      const tagB = "50000000-0000-4000-8000-000000000002";
      await insertTestTag(testDb.db, { id: tagA, userId, name: "a" });
      await insertTestTag(testDb.db, { id: tagB, userId, name: "b" });

      const created = await service.create(userId, { title: "T", tagIds: [tagA] });
      const updated = await service.update(userId, created.id, { tagIds: [tagB] });
      expect(updated.tags.map((t) => t.name)).toEqual(["b"]);
    });
  });

  describe("remove", () => {
    it("throws when todo not found", async () => {
      await expect(
        service.remove(userId, "60000000-0000-4000-8000-000000000001"),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("deletes a todo", async () => {
      const created = await service.create(userId, { title: "Delete me" });
      await service.remove(userId, created.id);
      await expect(service.findOne(userId, created.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("comments", () => {
    it("throws createComment when todo missing", async () => {
      await expect(
        service.createComment(userId, "70000000-0000-4000-8000-000000000001", {
          content: "c",
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("creates, updates, and removes a comment", async () => {
      const t = await service.create(userId, { title: "With comments" });
      const comment = await service.createComment(userId, t.id, { content: " First " });
      expect(comment.content).toBe("First");
      expect(comment.generationSource).toBe(TodoGenerationSource.MANUAL);

      const updated = await service.updateComment(userId, t.id, comment.id, {
        content: "Second",
      });
      expect(updated.content).toBe("Second");

      await service.removeComment(userId, t.id, comment.id);
      const after = await service.findOne(userId, t.id);
      expect(after.comments).toHaveLength(0);
    });

    it("throws updateComment when comment missing", async () => {
      const t = await service.create(userId, { title: "T" });
      await expect(
        service.updateComment(userId, t.id, "80000000-0000-4000-8000-000000000001", {
          content: "x",
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("throws removeComment when comment missing", async () => {
      const t = await service.create(userId, { title: "T2" });
      await expect(
        service.removeComment(userId, t.id, "90000000-0000-4000-8000-000000000001"),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("generateSync", () => {
    it("delegates to generateAndPersistTodos", async () => {
      const payload = buildGeneratedPayload(2);
      mockedGenerateText.mockResolvedValue({ output: payload } as never);

      const result = await service.generateSync(userId, {
        prompt: "x",
        connectionId,
        model: "gpt-4o",
        count: 2,
      });
      expect(result.todos).toHaveLength(2);
    });
  });
});
