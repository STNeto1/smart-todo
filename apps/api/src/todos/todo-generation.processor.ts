import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job, UnrecoverableError } from "bullmq";
import { GenerateTodosSyncResponseDto } from "./dto/todo.dto";
import { TODO_GENERATION_QUEUE_NAME } from "./todo-generation.constants";
import { TodoGenerationJobService } from "./todo-generation.job.service";
import { TodoGenerationJobPayload } from "./todo-generation.queue.service";
import { TodosService } from "./todos.service";

@Processor(TODO_GENERATION_QUEUE_NAME)
export class TodoGenerationProcessor extends WorkerHost {
  constructor(
    private readonly todosService: TodosService,
    private readonly todoGenerationJobService: TodoGenerationJobService,
  ) {
    super();
  }

  async process(
    job: Job<TodoGenerationJobPayload, GenerateTodosSyncResponseDto, string>,
  ): Promise<GenerateTodosSyncResponseDto> {
    const { jobRecordId, userId } = job.data;

    await this.todoGenerationJobService.markRunning(jobRecordId);

    try {
      const dto = await this.todoGenerationJobService.getRequestForWorker(jobRecordId, userId);
      const result = await this.todosService.generateAndPersistTodos(userId, dto);
      await this.todoGenerationJobService.markCompleted(jobRecordId);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.todoGenerationJobService.markFailed(jobRecordId, message);
      throw new UnrecoverableError(message);
    }
  }
}
