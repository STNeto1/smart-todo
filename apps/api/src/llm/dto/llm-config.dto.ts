import { IsString, IsEnum, IsOptional, IsBoolean } from "class-validator";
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
    required: false,
  })
  @IsString()
  @IsOptional()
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

export class UpdateLLMConfigDto {
  @ApiProperty({
    description: "LLM provider",
    enum: LLMProvider,
    example: LLMProvider.OPENAI,
    required: false,
  })
  @IsEnum(LLMProvider)
  @IsOptional()
  provider?: LLMProvider;

  @ApiProperty({
    description: "API key for the provider",
    example: "sk-...",
    required: false,
  })
  @IsString()
  @IsOptional()
  apiKey?: string;

  @ApiProperty({
    description: "Model to use",
    example: "gpt-4o",
    required: false,
  })
  @IsString()
  @IsOptional()
  model?: string;

  @ApiProperty({
    description: "Description/label for this configuration",
    example: "Work Account",
    required: false,
  })
  @IsString()
  @IsOptional()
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
  description: string | null;

  @ApiProperty()
  isEnabled: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}
