import { Test, TestingModule } from "@nestjs/testing";
import { eq } from "drizzle-orm";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { todoGenerationJob } from "../database/schema";
import { createTestDatabase } from "../test-utils/create-test-database";
import { insertTestUser } from "../test-utils/seed-test-user";
import { TodoGenerationJobService } from "./todo-generation.job.service";

describe("TodoGenerationJobService", () => {
  let service: TodoGenerationJobService;
  let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
  const userId = "f1000000-0000-4000-8000-000000000001";

  beforeAll(async () => {
    testDb = await createTestDatabase();
    await insertTestUser(testDb.db, { id: userId });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      providers: [TodoGenerationJobService, { provide: DrizzleAsyncProvider, useValue: testDb.db }],
    }).compile();

    service = moduleFixture.get(TodoGenerationJobService);
  });

  afterAll(() => {
    testDb.cleanup();
  });

  beforeEach(async () => {
    await testDb.db.delete(todoGenerationJob).where(eq(todoGenerationJob.userId, userId));
  });

  describe("createQueuedJob and deleteJobRecord", () => {
    it("creates a row that deleteJobRecord removes", async () => {
      const { id } = await service.createQueuedJob(userId, {
        prompt: "p",
        connectionId: "20000000-0000-4000-8000-000000000002",
        model: "gpt-4o",
        count: 1,
      });

      const before = await testDb.db
        .select()
        .from(todoGenerationJob)
        .where(eq(todoGenerationJob.id, id));
      expect(before).toHaveLength(1);

      await service.deleteJobRecord(id);

      const after = await testDb.db
        .select()
        .from(todoGenerationJob)
        .where(eq(todoGenerationJob.id, id));
      expect(after).toHaveLength(0);
    });
  });

  describe("getStatusForUser", () => {
    it("returns status for owned job", async () => {
      const { id } = await service.createQueuedJob(userId, {
        prompt: "x",
        connectionId: "30000000-0000-4000-8000-000000000003",
        model: "gpt-4o",
        count: 2,
      });

      const status = await service.getStatusForUser(userId, id);
      expect(status.jobId).toBe(id);
      expect(status.status).toBe("queued");
    });
  });
});
