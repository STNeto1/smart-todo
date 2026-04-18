import { Module, Global } from "@nestjs/common";
import { GlobalExceptionFilter } from "./filters/http-exception.filter";

@Global()
@Module({
  providers: [GlobalExceptionFilter],
  exports: [GlobalExceptionFilter],
})
export class CommonModule {}
