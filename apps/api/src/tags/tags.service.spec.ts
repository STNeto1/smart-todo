import { ConflictException, NotFoundException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { eq } from "drizzle-orm";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { tag } from "../database/schema";
import { createTestDatabase } from "../test-utils/create-test-database";
import { clearUserTodoData, insertTestUser } from "../test-utils/seed-test-user";
import { TagsService } from "./tags.service";

describe("TagsService", () => {
  let service: TagsService;
  let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
  const userId = "a0000000-0000-4000-8000-000000000001";

  beforeAll(async () => {
    testDb = await createTestDatabase();
    await insertTestUser(testDb.db, { id: userId });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      providers: [TagsService, { provide: DrizzleAsyncProvider, useValue: testDb.db }],
    }).compile();

    service = moduleFixture.get(TagsService);
  });

  afterAll(() => {
    testDb.cleanup();
  });

  beforeEach(async () => {
    await clearUserTodoData(testDb.db, userId);
  });

  describe("create", () => {
    it("creates a tag", async () => {
      const created = await service.create(userId, { name: "  Work  " });
      expect(created.name).toBe("Work");
      const rows = await testDb.db.select().from(tag).where(eq(tag.userId, userId));
      expect(rows).toHaveLength(1);
    });

    it("throws ConflictException when name already exists", async () => {
      await service.create(userId, { name: "dup" });
      await expect(service.create(userId, { name: "dup" })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe("findOne", () => {
    it("throws when missing", async () => {
      await expect(
        service.findOne(userId, "b0000000-0000-4000-8000-000000000099"),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("returns a tag", async () => {
      const created = await service.create(userId, { name: "find-me" });
      const found = await service.findOne(userId, created.id);
      expect(found.name).toBe("find-me");
    });
  });

  describe("findAll", () => {
    it("returns empty list", async () => {
      expect(await service.findAll(userId)).toEqual([]);
    });

    it("returns all user tags", async () => {
      await service.create(userId, { name: "a" });
      await service.create(userId, { name: "b" });
      const all = await service.findAll(userId);
      expect(all.map((t) => t.name).sort()).toEqual(["a", "b"]);
    });
  });

  describe("update", () => {
    it("throws when tag not found", async () => {
      await expect(
        service.update(userId, "c0000000-0000-4000-8000-000000000001", { name: "x" }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("renames a tag", async () => {
      const t = await service.create(userId, { name: "old" });
      const updated = await service.update(userId, t.id, { name: "new" });
      expect(updated.name).toBe("new");
    });

    it("throws ConflictException when target name exists on another tag", async () => {
      await service.create(userId, { name: "keep" });
      const other = await service.create(userId, { name: "other" });
      await expect(service.update(userId, other.id, { name: "keep" })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe("remove", () => {
    it("throws when tag not found", async () => {
      await expect(
        service.remove(userId, "d0000000-0000-4000-8000-000000000001"),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("deletes a tag", async () => {
      const t = await service.create(userId, { name: "gone" });
      await service.remove(userId, t.id);
      expect(await service.findAll(userId)).toHaveLength(0);
    });
  });
});
