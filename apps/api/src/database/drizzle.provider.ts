import { drizzle } from "drizzle-orm/libsql";
import { createClient, type Client } from "@libsql/client";
import * as schema from "./schema";
import { ConfigService } from "@nestjs/config";
import { LibSQLDatabase } from "drizzle-orm/libsql";

export const DrizzleAsyncProvider = "DrizzleAsyncProvider";

export const drizzleProvider = [
  {
    provide: DrizzleAsyncProvider,
    inject: [ConfigService],
    useFactory: async (configService: ConfigService) => {
      const databaseUrl = configService.get<string>("DATABASE_URL") || "./dev.sqlite";
      const url = databaseUrl.startsWith("file:") ? databaseUrl : `file:${databaseUrl}`;
      const client = createClient({ url });
      return drizzle(client, { schema, logger: true }) as LibSQLDatabase<typeof schema>;
    },
  },
];
