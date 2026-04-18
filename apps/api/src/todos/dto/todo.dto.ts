import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export enum TodoGenerationSource {
  MANUAL = "manual",
  AI = "ai",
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

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}
