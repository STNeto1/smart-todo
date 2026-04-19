import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { todoGenerationJob } from "../database/schema";
import * as schema from "../database/schema";
import {
  GenerateTodosAsyncRequestDto,
  TodoGenerationJobStatus,
  TodoGenerationJobStatusResponseDto,
} from "./dto/todo.dto";

export type TodoGenerationJobRequestPayload = {
  prompt: string;
  connectionId: string;
  model: string;
  count: number;
};

@Injectable()
export class TodoGenerationJobService {
  constructor(@Inject(DrizzleAsyncProvider) private readonly db: LibSQLDatabase<typeof schema>) {}

  async createQueuedJob(
    userId: string,
    dto: GenerateTodosAsyncRequestDto,
  ): Promise<{ id: string }> {
    const id = crypto.randomUUID();
    const now = new Date();
    const payload: TodoGenerationJobRequestPayload = {
      prompt: dto.prompt,
      connectionId: dto.connectionId,
      model: dto.model,
      count: dto.count ?? 3,
    };

    await this.db.insert(todoGenerationJob).values({
      id,
      userId,
      status: "queued",
      error: null,
      requestJson: JSON.stringify(payload),
      bullJobId: null,
      createdAt: now,
      updatedAt: now,
    });

    return { id };
  }

  async setBullJobId(jobRecordId: string, bullJobId: string): Promise<void> {
    await this.db
      .update(todoGenerationJob)
      .set({ bullJobId, updatedAt: new Date() })
      .where(eq(todoGenerationJob.id, jobRecordId));
  }

  /** Removes a queued job row (e.g. compensating action when enqueue fails after insert). */
  async deleteJobRecord(jobRecordId: string): Promise<void> {
    await this.db.delete(todoGenerationJob).where(eq(todoGenerationJob.id, jobRecordId));
  }

  async markRunning(jobRecordId: string): Promise<void> {
    await this.db
      .update(todoGenerationJob)
      .set({ status: "running", updatedAt: new Date() })
      .where(eq(todoGenerationJob.id, jobRecordId));
  }

  async markCompleted(jobRecordId: string): Promise<void> {
    await this.db
      .update(todoGenerationJob)
      .set({ status: "completed", error: null, updatedAt: new Date() })
      .where(eq(todoGenerationJob.id, jobRecordId));
  }

  async markFailed(jobRecordId: string, errorMessage: string): Promise<void> {
    const truncated =
      errorMessage.length > 4000 ? `${errorMessage.slice(0, 3997)}...` : errorMessage;
    await this.db
      .update(todoGenerationJob)
      .set({ status: "failed", error: truncated, updatedAt: new Date() })
      .where(eq(todoGenerationJob.id, jobRecordId));
  }

  parseRequestPayload(json: string): GenerateTodosAsyncRequestDto {
    const raw = JSON.parse(json) as TodoGenerationJobRequestPayload;
    return {
      prompt: raw.prompt,
      connectionId: raw.connectionId,
      model: raw.model,
      count: raw.count,
    };
  }

  async getRequestForWorker(
    jobRecordId: string,
    expectedUserId: string,
  ): Promise<GenerateTodosAsyncRequestDto> {
    const rows = await this.db
      .select()
      .from(todoGenerationJob)
      .where(
        and(eq(todoGenerationJob.id, jobRecordId), eq(todoGenerationJob.userId, expectedUserId)),
      )
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException("Generation job not found");
    }

    return this.parseRequestPayload(rows[0].requestJson);
  }

  async getStatusForUser(
    userId: string,
    jobId: string,
  ): Promise<TodoGenerationJobStatusResponseDto> {
    const rows = await this.db
      .select()
      .from(todoGenerationJob)
      .where(and(eq(todoGenerationJob.id, jobId), eq(todoGenerationJob.userId, userId)))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException("Generation job not found");
    }

    const row = rows[0];
    const status = row.status as TodoGenerationJobStatus;

    return {
      jobId: row.id,
      status,
      error: status === TodoGenerationJobStatus.FAILED ? (row.error ?? undefined) : undefined,
    };
  }

  async listIncompleteJobsForUser(userId: string) {
    return this.db
      .select()
      .from(todoGenerationJob)
      .where(
        and(
          eq(todoGenerationJob.userId, userId),
          inArray(todoGenerationJob.status, ["queued", "running", "failed"]),
        ),
      )
      .orderBy(desc(todoGenerationJob.createdAt));
  }
}
