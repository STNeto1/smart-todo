import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "../database/schema";

export type TestDatabase = {
  db: LibSQLDatabase<typeof schema>;
  cleanup: () => void;
};

/**
 * Creates a temporary SQLite file, runs Drizzle migrations, and returns a Drizzle client.
 * `process.cwd()` must be `apps/api` so the `drizzle/` migrations folder resolves.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smart-todo-api-test-"));
  const dbPath = path.join(dir, "test.sqlite");
  const client = createClient({ url: `file:${dbPath}` });
  const db = drizzle(client, { schema }) as LibSQLDatabase<typeof schema>;
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  await migrate(db, { migrationsFolder });
  return {
    db,
    cleanup: () => {
      client.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
