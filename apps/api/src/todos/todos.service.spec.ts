import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { generateText } from "ai";
import { eq } from "drizzle-orm";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { todo } from "../database/schema";
import { LLMConfigService } from "../llm/llm-config.service";
import { LLMProvider } from "../llm/dto/llm-config.dto";
import { createTestDatabase } from "../test-utils/create-test-database";
import { clearUserTodoData, insertTestUser } from "../test-utils/seed-test-user";
import { TodoGenerationJobService } from "./todo-generation.job.service";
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
    llmConfigServiceMock.listModelsForConnection.mockResolvedValue(["gpt-4o"]);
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
      llmConfigServiceMock.listModelsForConnection.mockResolvedValue(["other-model"]);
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
  });
});
