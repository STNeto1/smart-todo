import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { LLMModule } from "../llm/llm.module";
import { TODO_GENERATION_QUEUE_NAME } from "./todo-generation.constants";
import { TodoGenerationJobService } from "./todo-generation.job.service";
import { TodoGenerationProcessor } from "./todo-generation.processor";
import { TodoGenerationQueueService } from "./todo-generation.queue.service";
import { TodosController } from "./todos.controller";
import { TodosService } from "./todos.service";

@Module({
  imports: [LLMModule, BullModule.registerQueue({ name: TODO_GENERATION_QUEUE_NAME })],
  controllers: [TodosController],
  providers: [
    TodosService,
    TodoGenerationJobService,
    TodoGenerationQueueService,
    TodoGenerationProcessor,
  ],
  exports: [TodosService, TodoGenerationJobService, TodoGenerationQueueService],
})
export class TodosModule {}
