import { Injectable, NotFoundException, Inject, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, desc, eq } from "drizzle-orm";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { llmConfig } from "../database/schema";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "../database/schema";
import {
  ANTHROPIC_MODELS,
  CreateLLMConfigDto,
  LLMActiveModelsItemDto,
  LLMModelOptionDto,
  OPENAI_MODELS,
  UpdateLLMConfigDto,
  LLMConfigResponseDto,
  LLMProvider,
  toLlmModelOptionDtos,
} from "./dto/llm-config.dto";
import { EncryptionUtil } from "./utils/encryption.util";

@Injectable()
export class LLMConfigService {
  constructor(
    @Inject(DrizzleAsyncProvider) private db: LibSQLDatabase<typeof schema>,
    private configService: ConfigService,
  ) {}

  private get encryptionKey(): string {
    return this.configService.get<string>("LLM_ENCRYPTION_KEY")!;
  }

  private encryptApiKey(apiKey: string): string {
    return EncryptionUtil.encrypt(apiKey, this.encryptionKey);
  }

  private decryptApiKey(encryptedKey: string): string {
    return EncryptionUtil.decrypt(encryptedKey, this.encryptionKey);
  }

  private parseProviderModelIds(payload: unknown): string[] {
    if (typeof payload !== "object" || payload === null || !("data" in payload)) {
      return [];
    }

    const data = (payload as { data?: unknown }).data;
    if (!Array.isArray(data)) {
      return [];
    }

    const modelIds = data
      .map((item) => (typeof item === "object" && item !== null ? item : null))
      .map((item) => (item && "id" in item ? (item as { id?: unknown }).id : null))
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      .map((id) => id.trim());

    return [...new Set(modelIds)];
  }

  private filterToCuratedModels(provider: LLMProvider, providerModelIds: string[]): string[] {
    const curated = provider === LLMProvider.OPENAI ? OPENAI_MODELS : ANTHROPIC_MODELS;
    const available = new Set(providerModelIds);
    return Object.keys(curated).filter((id) => available.has(id));
  }

  private async listProviderModels(provider: LLMProvider, apiKey: string): Promise<string[]> {
    try {
      if (provider === LLMProvider.OPENAI) {
        const response = await fetch("https://api.openai.com/v1/models", {
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        });

        if (!response.ok) {
          throw new Error(`OpenAI API returned ${response.status}`);
        }

        const payload = await response.json();
        return this.parseProviderModelIds(payload);
      }

      if (provider === LLMProvider.ANTHROPIC) {
        const response = await fetch("https://api.anthropic.com/v1/models", {
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
        });

        if (!response.ok) {
          throw new Error(`Anthropic API returned ${response.status}`);
        }

        const payload = await response.json();
        return this.parseProviderModelIds(payload);
      }

      return [];
    } catch (error) {
      throw new BadRequestException(
        `Failed to list models for ${provider}: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  private async testConnection(provider: LLMProvider, apiKey: string): Promise<void> {
    try {
      if (provider === LLMProvider.OPENAI) {
        const response = await fetch("https://api.openai.com/v1/models", {
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        });
        if (!response.ok) {
          throw new Error(`OpenAI API returned ${response.status}`);
        }
      } else if (provider === LLMProvider.ANTHROPIC) {
        const response = await fetch("https://api.anthropic.com/v1/models", {
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
        });
        if (!response.ok) {
          throw new Error(`Anthropic API returned ${response.status}`);
        }
      }
    } catch (error) {
      throw new BadRequestException(
        `Failed to connect to ${provider} API: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  private toResponseDto(config: typeof llmConfig.$inferSelect): LLMConfigResponseDto {
    return {
      id: config.id,
      provider: config.provider as LLMProvider,
      description: config.description,
      isEnabled: config.isEnabled,
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
    };
  }

  private async findOwnedConfigOrThrow(userId: string, configId: string) {
    const result = await this.db
      .select()
      .from(llmConfig)
      .where(and(eq(llmConfig.userId, userId), eq(llmConfig.id, configId)))
      .limit(1);

    if (result.length === 0) {
      throw new NotFoundException("LLM configuration not found");
    }

    return result[0];
  }

  async listConfigs(userId: string): Promise<LLMConfigResponseDto[]> {
    const result = await this.db
      .select()
      .from(llmConfig)
      .where(eq(llmConfig.userId, userId))
      .orderBy(desc(llmConfig.updatedAt));

    return result.map((config) => this.toResponseDto(config));
  }

  async getEnabledConfigOrThrow(
    userId: string,
    configId: string,
  ): Promise<typeof llmConfig.$inferSelect> {
    const config = await this.findOwnedConfigOrThrow(userId, configId);

    if (!config.isEnabled) {
      throw new BadRequestException("LLM connection is disabled");
    }

    return config;
  }

  async listModelsForConnection(userId: string, configId: string): Promise<LLMModelOptionDto[]> {
    const config = await this.getEnabledConfigOrThrow(userId, configId);
    const provider = config.provider as LLMProvider;
    const decryptedApiKey = this.decryptApiKey(config.apiKey);
    const providerModels = await this.listProviderModels(provider, decryptedApiKey);
    const modelIds = this.filterToCuratedModels(provider, providerModels);

    if (modelIds.length === 0) {
      throw new BadRequestException(
        "No supported models match both our curated list and models available to your API key",
      );
    }

    return toLlmModelOptionDtos(provider, modelIds);
  }

  async listActiveConfigsWithModels(userId: string): Promise<LLMActiveModelsItemDto[]> {
    const enabledConfigs = await this.db
      .select()
      .from(llmConfig)
      .where(and(eq(llmConfig.userId, userId), eq(llmConfig.isEnabled, true)))
      .orderBy(desc(llmConfig.updatedAt));

    return Promise.all(
      enabledConfigs.map(async (config) => {
        try {
          const provider = config.provider as LLMProvider;
          const decryptedApiKey = this.decryptApiKey(config.apiKey);
          const providerModels = await this.listProviderModels(provider, decryptedApiKey);
          const modelIds = this.filterToCuratedModels(provider, providerModels);

          if (modelIds.length === 0) {
            return {
              connectionId: config.id,
              provider,
              ok: false,
              models: [],
              error:
                "No supported models match both our curated list and models available to your API key",
            } satisfies LLMActiveModelsItemDto;
          }

          return {
            connectionId: config.id,
            provider,
            ok: true,
            models: toLlmModelOptionDtos(provider, modelIds),
          } satisfies LLMActiveModelsItemDto;
        } catch (error) {
          return {
            connectionId: config.id,
            provider: config.provider as LLMProvider,
            ok: false,
            models: [],
            error: error instanceof Error ? error.message : "Unable to fetch models",
          } satisfies LLMActiveModelsItemDto;
        }
      }),
    );
  }

  async getConfig(userId: string, configId: string): Promise<LLMConfigResponseDto> {
    const config = await this.findOwnedConfigOrThrow(userId, configId);
    return this.toResponseDto(config);
  }

  async createConfig(userId: string, dto: CreateLLMConfigDto): Promise<LLMConfigResponseDto> {
    await this.testConnection(dto.provider, dto.apiKey);
    const encryptedApiKey = this.encryptApiKey(dto.apiKey);
    const now = new Date();
    const id = crypto.randomUUID();

    await this.db.insert(llmConfig).values({
      id,
      userId,
      provider: dto.provider,
      apiKey: encryptedApiKey,
      description: dto.description,
      isEnabled: dto.isEnabled ?? true,
      createdAt: now,
      updatedAt: now,
    });

    return this.toResponseDto({
      id,
      userId,
      provider: dto.provider,
      apiKey: encryptedApiKey,
      description: dto.description,
      isEnabled: dto.isEnabled ?? true,
      createdAt: now,
      updatedAt: now,
    });
  }

  async updateConfig(
    userId: string,
    configId: string,
    dto: UpdateLLMConfigDto,
  ): Promise<LLMConfigResponseDto> {
    const currentConfig = await this.findOwnedConfigOrThrow(userId, configId);

    const updateData: Partial<typeof llmConfig.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (dto.description !== undefined) {
      updateData.description = dto.description;
    }

    if (dto.isEnabled !== undefined) {
      updateData.isEnabled = dto.isEnabled;
    }

    await this.db
      .update(llmConfig)
      .set(updateData)
      .where(and(eq(llmConfig.userId, userId), eq(llmConfig.id, configId)));

    return this.toResponseDto({
      ...currentConfig,
      ...updateData,
      provider: currentConfig.provider as LLMProvider,
      apiKey: currentConfig.apiKey,
      description: updateData.description ?? currentConfig.description,
      isEnabled: updateData.isEnabled ?? currentConfig.isEnabled,
      updatedAt: updateData.updatedAt ?? currentConfig.updatedAt,
    } as typeof llmConfig.$inferSelect);
  }

  async deleteConfig(userId: string, configId: string): Promise<void> {
    await this.findOwnedConfigOrThrow(userId, configId);

    await this.db
      .delete(llmConfig)
      .where(and(eq(llmConfig.userId, userId), eq(llmConfig.id, configId)));
  }

  async getDecryptedApiKey(userId: string, configId: string): Promise<string | null> {
    const result = await this.db
      .select()
      .from(llmConfig)
      .where(and(eq(llmConfig.userId, userId), eq(llmConfig.id, configId)))
      .limit(1);

    if (result.length === 0 || !result[0].isEnabled) {
      return null;
    }

    return this.decryptApiKey(result[0].apiKey);
  }
}
