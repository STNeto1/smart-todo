import { drizzle } from "drizzle-orm/better-sqlite3";
import * as Database from "better-sqlite3";
import * as schema from "./schema";
import { ConfigService } from "@nestjs/config";
import { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

export const DrizzleAsyncProvider = "DrizzleAsyncProvider";

export const drizzleProvider = [
  {
    provide: DrizzleAsyncProvider,
    inject: [ConfigService],
    useFactory: async (configService: ConfigService) => {
      const databaseUrl = configService.get<string>("DATABASE_URL");
      const sqlite = new (Database as any)(databaseUrl);
      return drizzle(sqlite, { schema }) as BetterSQLite3Database<typeof schema>;
    },
  },
];
