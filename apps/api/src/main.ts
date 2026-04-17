import { NestFactory } from "@nestjs/core";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { VersioningType, ValidationPipe, Logger } from "@nestjs/common";
import helmet from "helmet";
import * as compression from "compression";
import { AppModule } from "./app.module";
import { GlobalExceptionFilter } from "./common/filters/http-exception.filter";
import { TransformInterceptor } from "./common/interceptors/transform.interceptor";

async function bootstrap() {
  const logger = new Logger("Bootstrap");
  const isProduction = process.env.NODE_ENV === "production";

  const app = await NestFactory.create(AppModule, {
    logger: isProduction ? ["log", "warn", "error"] : ["log", "debug", "warn", "error", "verbose"],
    bodyParser: false,
  });

  // Security
  if (isProduction) {
    app.use(helmet());
  } else {
    app.use(
      helmet({
        contentSecurityPolicy: false,
        hsts: false,
        referrerPolicy: { policy: "no-referrer" },
      }),
    );
  }
  app.enableCors({
    origin: true,
    credentials: true,
  });
  app.use(compression());

  // API Prefix & Versioning
  app.setGlobalPrefix("api");
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: "1",
  });

  // Global Pipes, Filters & Interceptors
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  // Swagger Documentation
  const config = new DocumentBuilder()
    .setTitle("Smart Todo API")
    .setDescription("The Smart Todo API documentation")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api/docs", app, document);

  const port = process.env.PORT || 4000;
  await app.listen(port);
  logger.log(`Application is running on: http://localhost:${port}/api`);
  logger.log(`Swagger docs available at: http://localhost:${port}/api/docs`);
  logger.log(`Health check available at: http://localhost:${port}/api/v1/health`);
}
bootstrap();
