import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { ThrottlerModule } from "@nestjs/throttler";
import { AuthModule } from "@thallesp/nestjs-better-auth";
import { LoggerModule } from "nestjs-pino";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import appConfig from "./config/app.config";
import { envValidationSchema } from "./config/env.validation";
import { CommonModule } from "./common/common.module";
import { HealthModule } from "./health/health.module";
import { DrizzleModule } from "./database/drizzle.module";
import { auth } from "./auth";
import { LLMModule } from "./llm/llm.module";
import { TagsModule } from "./tags/tags.module";
import { TodosModule } from "./todos/todos.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
      validationSchema: envValidationSchema,
      validationOptions: {
        allowUnknown: true,
        abortEarly: false,
      },
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: parseInt(process.env.RATE_LIMIT_TTL || "60", 10) * 1000,
          limit: parseInt(process.env.RATE_LIMIT_MAX || "100", 10),
        },
      ],
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redisUrl = new URL(
          configService.get<string>("REDIS_URL") || "redis://localhost:6379",
        );
        const redisDb = redisUrl.pathname.slice(1);

        return {
          connection: {
            host: redisUrl.hostname,
            port: Number.parseInt(redisUrl.port, 10) || 6379,
            username: redisUrl.username || undefined,
            password: redisUrl.password || undefined,
            db: Number.parseInt(redisDb, 10) || 0,
          },
        };
      },
    }),
    DrizzleModule,
    CommonModule,
    HealthModule,
    LoggerModule.forRoot(),
    LLMModule,
    TagsModule,
    TodosModule,
    AuthModule.forRoot({
      auth,
      bodyParser: {
        json: { limit: "2mb" },
        urlencoded: { limit: "2mb", extended: true },
      },
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
