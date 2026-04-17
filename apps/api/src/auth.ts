import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./database/schema";

const databaseUrl = process.env.DATABASE_URL || "./dev.sqlite";
const sqlite = new (Database as any)(databaseUrl);
const db = drizzle(sqlite, { schema });

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "sqlite",
  }),
  emailAndPassword: {
    enabled: true,
  },
  trustedOrigins: [
    "http://localhost:4000",
    "http://localhost:3000",
  ],
});

export type Auth = typeof auth;
