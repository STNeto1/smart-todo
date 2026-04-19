import { eq } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "../database/schema";
import { tag, todo } from "../database/schema";

const { user } = schema;

export async function insertTestUser(
  db: LibSQLDatabase<typeof schema>,
  params: { id: string; email?: string },
): Promise<void> {
  await db.insert(user).values({
    id: params.id,
    name: "Test User",
    email: params.email ?? `${params.id}@test.local`,
    emailVerified: true,
  });
}

/** Deletes todos and tags for a user (preserves the user row). */
export async function clearUserTodoData(
  db: LibSQLDatabase<typeof schema>,
  userId: string,
): Promise<void> {
  await db.delete(todo).where(eq(todo.userId, userId));
  await db.delete(tag).where(eq(tag.userId, userId));
}

export async function insertTestTag(
  db: LibSQLDatabase<typeof schema>,
  params: { id: string; userId: string; name: string },
): Promise<void> {
  const now = new Date();
  await db.insert(tag).values({
    id: params.id,
    userId: params.userId,
    name: params.name,
    createdAt: now,
    updatedAt: now,
  });
}
