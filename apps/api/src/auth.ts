import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./database/schema";

const databaseUrl = process.env.DATABASE_URL || "./dev.sqlite";
const url = databaseUrl.startsWith("file:") ? databaseUrl : `file:${databaseUrl}`;
const client = createClient({ url });
const db = drizzle(client, { schema });

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "sqlite",
  }),
  emailAndPassword: {
    enabled: true,
  },
  trustedOrigins: ["http://localhost:4000", "http://localhost:3000"],
  basePath: "/api/auth",
});

export type Auth = typeof auth;
