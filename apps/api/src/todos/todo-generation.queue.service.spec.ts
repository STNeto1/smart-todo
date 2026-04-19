import { InternalServerErrorException } from "@nestjs/common";
import { getQueueToken } from "@nestjs/bullmq";
import { Test, TestingModule } from "@nestjs/testing";
import type { Job } from "bullmq";
import { TodoGenerationJobService } from "./todo-generation.job.service";
import { TODO_GENERATION_QUEUE_NAME } from "./todo-generation.constants";
import {
  TodoGenerationQueueService,
  type TodoGenerationJobPayload,
} from "./todo-generation.queue.service";
import type { GenerateTodosSyncResponseDto } from "./dto/todo.dto";

describe("TodoGenerationQueueService", () => {
  const userId = "e0000000-0000-4000-8000-000000000001";
  const jobRecordId = "f0000000-0000-4000-8000-000000000002";

  const request = {
    prompt: "Do things",
    connectionId: "10000000-0000-4000-8000-000000000003",
    model: "gpt-4o",
    count: 2,
  };

  let service: TodoGenerationQueueService;
  const queueAdd = jest.fn();
  const createQueuedJob = jest.fn();
  const setBullJobId = jest.fn();
  const deleteJobRecord = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    createQueuedJob.mockResolvedValue({ id: jobRecordId });
    setBullJobId.mockResolvedValue(undefined);
    deleteJobRecord.mockResolvedValue(undefined);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      providers: [
        TodoGenerationQueueService,
        {
          provide: getQueueToken(TODO_GENERATION_QUEUE_NAME),
          useValue: { add: queueAdd },
        },
        {
          provide: TodoGenerationJobService,
          useValue: {
            createQueuedJob,
            setBullJobId,
            deleteJobRecord,
            getStatusForUser: jest.fn(),
          },
        },
      ],
    }).compile();

    service = moduleFixture.get(TodoGenerationQueueService);
  });

  function mockJob(
    id: string | undefined,
  ): Job<TodoGenerationJobPayload, GenerateTodosSyncResponseDto, string> {
    return {
      id,
      remove: jest.fn().mockResolvedValue(undefined),
    } as unknown as Job<TodoGenerationJobPayload, GenerateTodosSyncResponseDto, string>;
  }

  it("enqueues job and stores bull id", async () => {
    queueAdd.mockResolvedValue(mockJob("bull-xyz"));

    const result = await service.enqueue(userId, request);

    expect(createQueuedJob).toHaveBeenCalledWith(userId, request);
    expect(queueAdd).toHaveBeenCalled();
    expect(setBullJobId).toHaveBeenCalledWith(jobRecordId, "bull-xyz");
    expect(deleteJobRecord).not.toHaveBeenCalled();
    expect(result.jobId).toBe(jobRecordId);
  });

  it("deletes job row when queue.add fails", async () => {
    queueAdd.mockRejectedValue(new Error("redis unavailable"));

    await expect(service.enqueue(userId, request)).rejects.toThrow("redis unavailable");

    expect(deleteJobRecord).toHaveBeenCalledWith(jobRecordId);
    expect(setBullJobId).not.toHaveBeenCalled();
  });

  it("deletes job row when bull job id is missing", async () => {
    queueAdd.mockResolvedValue(mockJob(undefined));

    await expect(service.enqueue(userId, request)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );

    expect(deleteJobRecord).toHaveBeenCalledWith(jobRecordId);
    expect(setBullJobId).not.toHaveBeenCalled();
  });

  it("deletes job row and removes bull job when setBullJobId fails", async () => {
    const remove = jest.fn().mockResolvedValue(undefined);
    queueAdd.mockResolvedValue({
      id: "bull-1",
      remove,
    } as unknown as Job<TodoGenerationJobPayload, GenerateTodosSyncResponseDto, string>);
    setBullJobId.mockRejectedValue(new Error("db write failed"));

    await expect(service.enqueue(userId, request)).rejects.toThrow("db write failed");

    expect(deleteJobRecord).toHaveBeenCalledWith(jobRecordId);
    expect(remove).toHaveBeenCalled();
  });
});
