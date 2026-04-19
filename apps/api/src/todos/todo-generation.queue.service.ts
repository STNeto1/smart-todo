import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, InternalServerErrorException } from "@nestjs/common";
import type { Job } from "bullmq";
import { Queue } from "bullmq";
import {
  GenerateTodosAsyncRequestDto,
  GenerateTodosAsyncResponseDto,
  GenerateTodosSyncResponseDto,
  TodoGenerationJobStatus,
  TodoGenerationJobStatusResponseDto,
} from "./dto/todo.dto";
import { TODO_GENERATION_JOB_NAME, TODO_GENERATION_QUEUE_NAME } from "./todo-generation.constants";
import { TodoGenerationJobService } from "./todo-generation.job.service";

export type TodoGenerationJobPayload = {
  jobRecordId: string;
  userId: string;
};

@Injectable()
export class TodoGenerationQueueService {
  constructor(
    @InjectQueue(TODO_GENERATION_QUEUE_NAME)
    private readonly queue: Queue<TodoGenerationJobPayload, GenerateTodosSyncResponseDto, string>,
    private readonly todoGenerationJobService: TodoGenerationJobService,
  ) {}

  private parsePositiveInt(value: string | undefined, fallback: number): number {
    const parsed = Number.parseInt(value ?? "", 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      return fallback;
    }
    return parsed;
  }

  /**
   * Persists a queued job row, enqueues Bull work, then stores the Bull job id.
   * If Redis enqueue or persisting `bullJobId` fails, the DB row is removed (and Bull job removed when possible) so we do not leave orphan `todo_generation_job` rows without a worker id.
   */
  async enqueue(
    userId: string,
    request: GenerateTodosAsyncRequestDto,
  ): Promise<GenerateTodosAsyncResponseDto> {
    const attempts = this.parsePositiveInt(process.env.QUEUE_ATTEMPTS, 3);
    const backoffDelay = this.parsePositiveInt(process.env.QUEUE_BACKOFF_MS, 2000);
    const removeOnComplete = this.parsePositiveInt(process.env.QUEUE_REMOVE_ON_COMPLETE, 100);
    const removeOnFail = this.parsePositiveInt(process.env.QUEUE_REMOVE_ON_FAIL, 200);

    const { id: jobRecordId } = await this.todoGenerationJobService.createQueuedJob(
      userId,
      request,
    );

    let queuedJob: Job<TodoGenerationJobPayload, GenerateTodosSyncResponseDto, string> | undefined;
    try {
      queuedJob = await this.queue.add(
        TODO_GENERATION_JOB_NAME,
        {
          jobRecordId,
          userId,
        },
        {
          jobId: jobRecordId,
          attempts,
          backoff: {
            type: "exponential",
            delay: backoffDelay,
          },
          removeOnComplete,
          removeOnFail,
        },
      );

      const bullId = queuedJob.id?.toString();
      if (!bullId) {
        await this.todoGenerationJobService.deleteJobRecord(jobRecordId);
        throw new InternalServerErrorException("Failed to enqueue generation job");
      }

      try {
        await this.todoGenerationJobService.setBullJobId(jobRecordId, bullId);
      } catch (err) {
        await this.todoGenerationJobService.deleteJobRecord(jobRecordId);
        try {
          await queuedJob.remove();
        } catch {
          // best-effort: drop orphaned Bull job if remove is supported
        }
        throw err;
      }
    } catch (err) {
      if (queuedJob === undefined) {
        await this.todoGenerationJobService.deleteJobRecord(jobRecordId);
      }
      throw err;
    }

    return {
      jobId: jobRecordId,
      status: TodoGenerationJobStatus.QUEUED,
    };
  }

  async getStatusForUser(
    userId: string,
    jobId: string,
  ): Promise<TodoGenerationJobStatusResponseDto> {
    return this.todoGenerationJobService.getStatusForUser(userId, jobId);
  }
}
