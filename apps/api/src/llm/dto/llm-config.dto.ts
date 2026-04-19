import { IsString, IsEnum, IsOptional, IsBoolean, IsNotEmpty, IsUUID } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export enum LLMProvider {
  OPENAI = "openai",
  ANTHROPIC = "anthropic",
}

/** Curated OpenAI model id → API-controlled display name (labels are not taken from the provider). */
export const OPENAI_MODELS = {
  "gpt-5.4": "GPT-5.4",
  "gpt-5.4-nano": "GPT-5.4 Nano",
  "gpt-5-codex": "GPT-5 Codex",
  "gpt-5.1": "GPT-5.1",
} as const satisfies Readonly<Record<string, string>>;

/** Curated Anthropic model id → API-controlled display name. */
export const ANTHROPIC_MODELS = {
  "claude-sonnet-4.6": "Claude Sonnet 4.6",
  "claude-opus-4.6": "Claude Opus 4.6",
  "claude-sonnet-4.5": "Claude Sonnet 4.5",
  "claude-opus-4.5": "Claude Opus 4.5",
  "claude-haiku-4.5": "Claude Haiku 4.5",
} as const satisfies Readonly<Record<string, string>>;

export type OpenAIModelId = keyof typeof OPENAI_MODELS;
export type AnthropicModelId = keyof typeof ANTHROPIC_MODELS;

/** Joined lookup for display names by provider. */
export const CURATED_MODEL_LABELS = {
  [LLMProvider.OPENAI]: OPENAI_MODELS,
  [LLMProvider.ANTHROPIC]: ANTHROPIC_MODELS,
} as const satisfies Record<LLMProvider, Readonly<Record<string, string>>>;

export function displayNameForCuratedModel(provider: LLMProvider, modelId: string): string {
  const table = CURATED_MODEL_LABELS[provider] as Readonly<Record<string, string>>;
  return table[modelId] ?? modelId;
}

export class LLMModelOptionDto {
  @ApiProperty({
    description: "Upstream / provider model identifier (sent to the vendor API)",
    example: "gpt-5.1",
  })
  id: string;

  @ApiProperty({
    description: "Human-readable model name defined by this API (not the provider’s title)",
    example: "GPT-5.1",
  })
  displayName: string;
}

export function toLlmModelOptionDtos(
  provider: LLMProvider,
  modelIds: string[],
): LLMModelOptionDto[] {
  return modelIds.map((id) => ({
    id,
    displayName: displayNameForCuratedModel(provider, id),
  }));
}

export const DEFAULT_MODELS: Record<LLMProvider, OpenAIModelId | AnthropicModelId> = {
  [LLMProvider.OPENAI]: "gpt-5.1",
  [LLMProvider.ANTHROPIC]: "claude-sonnet-4.6",
};

export class ProviderModelsCatalogBlockDto {
  @ApiProperty({
    description: "Curated models for this provider (id + API-defined display name)",
    type: [LLMModelOptionDto],
  })
  models: LLMModelOptionDto[];

  @ApiProperty({
    description: "Default model id for new selections",
    example: "gpt-5.1",
  })
  default: string;
}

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
    description: "Models allowed for this connection (id + API-defined display name)",
    type: [LLMModelOptionDto],
  })
  models: LLMModelOptionDto[];

  @ApiProperty({
    description: "Error message when model fetch failed",
    required: false,
  })
  error?: string;
}
