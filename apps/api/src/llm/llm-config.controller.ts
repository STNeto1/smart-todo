import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  HttpCode,
  HttpStatus,
  Res,
} from "@nestjs/common";
import { Response } from "express";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { LLMConfigService } from "./llm-config.service";
import {
  CreateLLMConfigDto,
  UpdateLLMConfigDto,
  LLMConfigResponseDto,
  LLMProvider,
  OPENAI_MODELS,
  ANTHROPIC_MODELS,
  DEFAULT_MODELS,
} from "./dto/llm-config.dto";

@ApiTags("LLM Config")
@ApiBearerAuth()
@Controller({ path: "llm/config", version: "1" })
export class LLMConfigController {
  constructor(private readonly llmConfigService: LLMConfigService) {}

  @Get()
  @ApiOperation({ summary: "Get user's LLM configuration" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns the user's LLM configuration or null if not set",
    type: LLMConfigResponseDto,
  })
  async getConfig(
    @Session() session: UserSession,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LLMConfigResponseDto | null> {
    const config = await this.llmConfigService.getConfig(session.user.id);
    if (config === null) {
      res.json(null);
    }
    return config;
  }

  @Post()
  @ApiOperation({ summary: "Create LLM configuration" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "LLM configuration created successfully",
    type: LLMConfigResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "User already has an LLM configuration",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid API key or model for provider",
  })
  async createConfig(
    @Session() session: UserSession,
    @Body() dto: CreateLLMConfigDto,
  ): Promise<LLMConfigResponseDto> {
    return this.llmConfigService.createConfig(session.user.id, dto);
  }

  @Put()
  @ApiOperation({ summary: "Update LLM configuration" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "LLM configuration updated successfully",
    type: LLMConfigResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "LLM configuration not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid API key or model for provider",
  })
  async updateConfig(
    @Session() session: UserSession,
    @Body() dto: UpdateLLMConfigDto,
  ): Promise<LLMConfigResponseDto> {
    return this.llmConfigService.updateConfig(session.user.id, dto);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete LLM configuration" })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: "LLM configuration deleted successfully",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "LLM configuration not found",
  })
  async deleteConfig(@Session() session: UserSession): Promise<void> {
    return this.llmConfigService.deleteConfig(session.user.id);
  }

  @Get("models")
  @ApiOperation({ summary: "Get available models for each provider" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns available models",
  })
  getAvailableModels(): Record<LLMProvider, { models: readonly string[]; default: string }> {
    return {
      [LLMProvider.OPENAI]: {
        models: OPENAI_MODELS,
        default: DEFAULT_MODELS[LLMProvider.OPENAI],
      },
      [LLMProvider.ANTHROPIC]: {
        models: ANTHROPIC_MODELS,
        default: DEFAULT_MODELS[LLMProvider.ANTHROPIC],
      },
    };
  }
}
