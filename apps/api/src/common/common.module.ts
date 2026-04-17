import { Module, Global } from "@nestjs/common";
import { GlobalExceptionFilter } from "./filters/http-exception.filter";
import { TransformInterceptor } from "./interceptors/transform.interceptor";

@Global()
@Module({
  providers: [GlobalExceptionFilter, TransformInterceptor],
  exports: [GlobalExceptionFilter, TransformInterceptor],
})
export class CommonModule {}
