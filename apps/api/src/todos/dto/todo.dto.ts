import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { LLMProvider } from "../../llm/dto/llm-config.dto";

export enum TodoGenerationSource {
  MANUAL = "manual",
  AI = "ai",
}

export enum TodoGenerationJobStatus {
  QUEUED = "queued",
  RUNNING = "running",
  COMPLETED = "completed",
  FAILED = "failed",
}

export class CreateTodoDto {
  @ApiProperty({
    description: "Todo title",
    example: "Plan sprint kickoff",
    maxLength: 200,
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    description: "Source of generation for this todo",
    enum: TodoGenerationSource,
    example: TodoGenerationSource.MANUAL,
  })
  @IsEnum(TodoGenerationSource)
  @IsOptional()
  generationSource?: TodoGenerationSource;

  @ApiPropertyOptional({
    description: "Tag IDs to associate with this todo",
    type: [String],
    example: ["tag_123", "tag_456"],
  })
  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  @IsOptional()
  tagIds?: string[];
}

export class UpdateTodoDto {
  @ApiPropertyOptional({
    description: "Todo title",
    example: "Plan sprint kickoff",
    maxLength: 200,
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({
    description: "Whether the todo is completed",
    example: true,
  })
  @IsBoolean()
  @IsOptional()
  isCompleted?: boolean;

  @ApiPropertyOptional({
    description: "Source of generation for this todo",
    enum: TodoGenerationSource,
    example: TodoGenerationSource.AI,
  })
  @IsEnum(TodoGenerationSource)
  @IsOptional()
  generationSource?: TodoGenerationSource;

  @ApiPropertyOptional({
    description: "Replaces all associated tags with this list",
    type: [String],
    example: ["tag_123", "tag_456"],
  })
  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  @IsOptional()
  tagIds?: string[];
}

export class TodoTagResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class TodoCommentResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  content: string;

  @ApiProperty({ enum: TodoGenerationSource })
  generationSource: TodoGenerationSource;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class CreateTodoCommentDto {
  @ApiProperty({
    description: "Comment content",
    example: "Need this done before Friday",
    maxLength: 1000,
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  content: string;

  @ApiPropertyOptional({
    description: "Source of generation for this comment",
    enum: TodoGenerationSource,
    example: TodoGenerationSource.MANUAL,
  })
  @IsEnum(TodoGenerationSource)
  @IsOptional()
  generationSource?: TodoGenerationSource;
}

export class UpdateTodoCommentDto {
  @ApiPropertyOptional({
    description: "Comment content",
    example: "Need this done before Friday",
    maxLength: 1000,
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  @IsOptional()
  content?: string;

  @ApiPropertyOptional({
    description: "Source of generation for this comment",
    enum: TodoGenerationSource,
    example: TodoGenerationSource.AI,
  })
  @IsEnum(TodoGenerationSource)
  @IsOptional()
  generationSource?: TodoGenerationSource;
}

export class TodoResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  isCompleted: boolean;

  @ApiProperty({ enum: TodoGenerationSource })
  generationSource: TodoGenerationSource;

  @ApiProperty({ type: [TodoTagResponseDto] })
  tags: TodoTagResponseDto[];

  @ApiProperty({ type: [TodoCommentResponseDto] })
  comments: TodoCommentResponseDto[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class GenerateTodosSyncRequestDto {
  @ApiProperty({
    description: "Prompt used to generate todos",
    example: "Plan launch prep for next week",
    maxLength: 2000,
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  prompt: string;

  @ApiProperty({
    description: "Selected LLM connection ID",
    example: "3e17b9dc-a988-4cf6-82fd-0e7f31cc18dc",
  })
  @IsUUID()
  connectionId: string;

  @ApiProperty({
    description: "Model name selected from the connection's available models",
    example: "gpt-4o-mini",
  })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  model: string;

  @ApiProperty({
    description: "Number of todos to generate",
    required: false,
    minimum: 1,
    maximum: 10,
    example: 3,
  })
  @IsInt()
  @Min(1)
  @Max(10)
  @IsOptional()
  count?: number;
}

export class GenerateTodosAsyncRequestDto extends GenerateTodosSyncRequestDto {}

export class GenerateTodosSyncResponseDto {
  @ApiProperty({
    description: "Indicates whether the response came from a stubbed generator",
    example: false,
  })
  mocked: boolean;

  @ApiProperty({
    description: "Selected LLM connection ID",
  })
  connectionId: string;

  @ApiProperty({ enum: LLMProvider })
  provider: LLMProvider;

  @ApiProperty()
  model: string;

  @ApiProperty({ type: [TodoResponseDto] })
  todos: TodoResponseDto[];
}

export class GenerateTodosAsyncResponseDto {
  @ApiProperty({
    description: "Queued generation job ID",
    example: "21",
  })
  jobId: string;

  @ApiProperty({ enum: TodoGenerationJobStatus })
  status: TodoGenerationJobStatus;
}

export class TodoGenerationJobStatusResponseDto {
  @ApiProperty({
    description: "Generation job ID",
    example: "21",
  })
  jobId: string;

  @ApiProperty({ enum: TodoGenerationJobStatus })
  status: TodoGenerationJobStatus;

  @ApiPropertyOptional({
    description: "Generation result when job is completed",
    type: GenerateTodosSyncResponseDto,
  })
  result?: GenerateTodosSyncResponseDto;

  @ApiPropertyOptional({
    description: "Failure reason when job fails",
    example: "Failed to generate todos: OpenAI API returned 429",
  })
  error?: string;
}

export class TodoGenerationJobActivityDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: TodoGenerationJobStatus })
  status: TodoGenerationJobStatus;

  @ApiPropertyOptional()
  error?: string;

  @ApiProperty()
  prompt: string;

  @ApiProperty()
  connectionId: string;

  @ApiProperty()
  model: string;

  @ApiProperty()
  count: number;
}

export class TodoActivityItemDto {
  @ApiProperty({ enum: ["todo", "generation_job"] })
  kind: "todo" | "generation_job";

  @ApiProperty()
  createdAt: Date;

  @ApiPropertyOptional({ type: TodoResponseDto })
  todo?: TodoResponseDto;

  @ApiPropertyOptional({ type: TodoGenerationJobActivityDto })
  generationJob?: TodoGenerationJobActivityDto;
}
