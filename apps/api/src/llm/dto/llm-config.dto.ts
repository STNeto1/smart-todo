import { IsString, IsEnum, IsOptional, IsBoolean, IsNotEmpty, IsUUID } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export enum LLMProvider {
  OPENAI = "openai",
  ANTHROPIC = "anthropic",
}

export const OPENAI_MODELS = ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-3.5-turbo"] as const;

export const ANTHROPIC_MODELS = [
  "claude-3-5-sonnet-20241022",
  "claude-3-opus-20240229",
  "claude-3-haiku-20240307",
] as const;

export type OpenAIModel = (typeof OPENAI_MODELS)[number];
export type AnthropicModel = (typeof ANTHROPIC_MODELS)[number];

export const DEFAULT_MODELS: Record<LLMProvider, string> = {
  [LLMProvider.OPENAI]: "gpt-4o",
  [LLMProvider.ANTHROPIC]: "claude-3-5-sonnet-20241022",
};

export class CreateLLMConfigDto {
  @ApiProperty({
    description: "LLM provider",
    enum: LLMProvider,
    example: LLMProvider.OPENAI,
  })
  @IsEnum(LLMProvider)
  provider: LLMProvider;

  @ApiProperty({
    description: "API key for the provider",
    example: "sk-...",
  })
  @IsString()
  apiKey: string;

  @ApiProperty({
    description: "Description/label for this configuration",
    example: "Work Account",
  })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({
    description: "Whether this configuration is enabled",
    example: true,
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;
}

export class UpdateLLMConfigDto {
  @ApiProperty({
    description: "Description/label for this configuration",
    example: "Work Account",
    required: false,
  })
  @IsString()
  @IsOptional()
  @IsNotEmpty()
  description?: string;

  @ApiProperty({
    description: "Whether this configuration is enabled",
    example: true,
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;
}

export class LLMConfigResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: LLMProvider })
  provider: LLMProvider;

  @ApiProperty()
  description: string;

  @ApiProperty()
  isEnabled: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class LLMConfigParamsDto {
  @ApiProperty({
    description: "LLM configuration ID",
  })
  @IsUUID()
  id: string;
}

export class LLMActiveModelsItemDto {
  @ApiProperty({
    description: "LLM configuration ID",
  })
  connectionId: string;

  @ApiProperty({ enum: LLMProvider })
  provider: LLMProvider;

  @ApiProperty({
    description: "Whether models were fetched successfully",
  })
  ok: boolean;

  @ApiProperty({
    description: "Available model identifiers",
    type: [String],
  })
  models: string[];

  @ApiProperty({
    description: "Error message when model fetch failed",
    required: false,
  })
  error?: string;
}
