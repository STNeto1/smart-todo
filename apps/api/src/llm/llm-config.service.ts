import {
  Injectable,
  NotFoundException,
  ConflictException,
  Inject,
  BadRequestException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { eq } from "drizzle-orm";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { llmConfig } from "../database/schema";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "../database/schema";
import {
  CreateLLMConfigDto,
  UpdateLLMConfigDto,
  LLMConfigResponseDto,
  LLMProvider,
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

  async getConfig(userId: string): Promise<LLMConfigResponseDto | null> {
    const result = await this.db
      .select()
      .from(llmConfig)
      .where(eq(llmConfig.userId, userId))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    return this.toResponseDto(result[0]);
  }

  async createConfig(userId: string, dto: CreateLLMConfigDto): Promise<LLMConfigResponseDto> {
    // Test connection and encrypt API key outside of transaction
    await this.testConnection(dto.provider, dto.apiKey);
    const encryptedApiKey = this.encryptApiKey(dto.apiKey);

    // Database operations inside async transaction
    return await this.db.transaction(async (tx) => {
      // Check if user already has a config
      const existing = await tx
        .select()
        .from(llmConfig)
        .where(eq(llmConfig.userId, userId))
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException("User already has an LLM configuration");
      }

      const id = crypto.randomUUID();

      await tx.insert(llmConfig).values({
        id,
        userId,
        provider: dto.provider,
        apiKey: encryptedApiKey,
        description: dto.description ?? null,
        isEnabled: dto.isEnabled ?? true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      return this.toResponseDto({
        id,
        userId,
        provider: dto.provider,
        apiKey: encryptedApiKey,
        description: dto.description ?? null,
        isEnabled: dto.isEnabled ?? true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });
  }

  async updateConfig(userId: string, dto: UpdateLLMConfigDto): Promise<LLMConfigResponseDto> {
    // Fetch current config outside of transaction to check existence and get current values
    const existingResult = await this.db
      .select()
      .from(llmConfig)
      .where(eq(llmConfig.userId, userId))
      .limit(1);

    if (existingResult.length === 0) {
      throw new NotFoundException("LLM configuration not found");
    }

    const currentConfig = existingResult[0];
    const provider = dto.provider ?? (currentConfig.provider as LLMProvider);

    // Test connection and encrypt new API key outside of transaction
    let encryptedApiKey = currentConfig.apiKey;
    if (dto.apiKey) {
      await this.testConnection(provider, dto.apiKey);
      encryptedApiKey = this.encryptApiKey(dto.apiKey);
    }

    const updateData: Partial<typeof llmConfig.$inferInsert> = {
      provider,
      apiKey: encryptedApiKey,
      updatedAt: new Date(),
    };

    if (dto.description !== undefined) {
      updateData.description = dto.description ?? null;
    }

    if (dto.isEnabled !== undefined) {
      updateData.isEnabled = dto.isEnabled;
    }

    // Database operations inside async transaction
    return await this.db.transaction(async (tx) => {
      await tx.update(llmConfig).set(updateData).where(eq(llmConfig.userId, userId));

      return this.toResponseDto({
        ...currentConfig,
        ...updateData,
        description: updateData.description ?? currentConfig.description,
        isEnabled: updateData.isEnabled ?? currentConfig.isEnabled,
      } as typeof llmConfig.$inferSelect);
    });
  }

  async deleteConfig(userId: string): Promise<void> {
    // Check if config exists first
    const existingResult = await this.db
      .select()
      .from(llmConfig)
      .where(eq(llmConfig.userId, userId))
      .limit(1);

    if (existingResult.length === 0) {
      throw new NotFoundException("LLM configuration not found");
    }

    // Delete inside async transaction
    await this.db.transaction(async (tx) => {
      await tx.delete(llmConfig).where(eq(llmConfig.userId, userId));
    });
  }

  async getDecryptedApiKey(userId: string): Promise<string | null> {
    const result = await this.db
      .select()
      .from(llmConfig)
      .where(eq(llmConfig.userId, userId))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    const config = result[0];
    if (!config.isEnabled) {
      return null;
    }

    return this.decryptApiKey(config.apiKey);
  }
}
