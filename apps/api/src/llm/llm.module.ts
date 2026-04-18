import { Module } from "@nestjs/common";
import { LLMConfigController } from "./llm-config.controller";
import { LLMConfigService } from "./llm-config.service";

@Module({
  controllers: [LLMConfigController],
  providers: [LLMConfigService],
  exports: [LLMConfigService],
})
export class LLMModule {}
