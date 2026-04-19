import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  HttpCode,
  HttpStatus,
  Param,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { LLMConfigService } from "./llm-config.service";
import {
  CreateLLMConfigDto,
  UpdateLLMConfigDto,
  LLMConfigResponseDto,
  LLMActiveModelsItemDto,
  LLMConfigParamsDto,
  LLMModelOptionDto,
  LLMProvider,
  OPENAI_MODELS,
  ANTHROPIC_MODELS,
  DEFAULT_MODELS,
  ProviderModelsCatalogBlockDto,
  toLlmModelOptionDtos,
} from "./dto/llm-config.dto";

@ApiTags("LLM Config")
@ApiBearerAuth()
@Controller({ path: "llm/configs", version: "1" })
export class LLMConfigController {
  constructor(private readonly llmConfigService: LLMConfigService) {}

  @Get()
  @ApiOperation({ summary: "Get user's LLM configurations" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns the user's LLM configurations",
    type: [LLMConfigResponseDto],
  })
  async listConfigs(@Session() session: UserSession): Promise<LLMConfigResponseDto[]> {
    return this.llmConfigService.listConfigs(session.user.id);
  }

  @Get("models")
  @ApiOperation({ summary: "Get available models for each provider" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns available models",
  })
  getAvailableModels(): Record<LLMProvider, ProviderModelsCatalogBlockDto> {
    return {
      [LLMProvider.OPENAI]: {
        models: toLlmModelOptionDtos(LLMProvider.OPENAI, Object.keys(OPENAI_MODELS)),
        default: DEFAULT_MODELS[LLMProvider.OPENAI],
      },
      [LLMProvider.ANTHROPIC]: {
        models: toLlmModelOptionDtos(LLMProvider.ANTHROPIC, Object.keys(ANTHROPIC_MODELS)),
        default: DEFAULT_MODELS[LLMProvider.ANTHROPIC],
      },
    };
  }

  @Get("active-models")
  @ApiOperation({
    summary:
      "Get supported models for all enabled connections (curated allowlist intersected with models for the API key)",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns model availability for each enabled connection",
    type: LLMActiveModelsItemDto,
    isArray: true,
  })
  async listActiveModels(@Session() session: UserSession): Promise<LLMActiveModelsItemDto[]> {
    return this.llmConfigService.listActiveConfigsWithModels(session.user.id);
  }

  @Get(":id/models")
  @ApiOperation({
    summary:
      "Get supported models for one connection (curated allowlist intersected with models for the API key)",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns supported models for the selected connection",
    type: LLMModelOptionDto,
    isArray: true,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Connection is disabled or no supported models are available",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "LLM configuration not found",
  })
  async getConnectionModels(
    @Session() session: UserSession,
    @Param() params: LLMConfigParamsDto,
  ): Promise<LLMModelOptionDto[]> {
    return this.llmConfigService.listModelsForConnection(session.user.id, params.id);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get LLM configuration by ID" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns the LLM configuration",
    type: LLMConfigResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "LLM configuration not found",
  })
  async getConfig(
    @Session() session: UserSession,
    @Param() params: LLMConfigParamsDto,
  ): Promise<LLMConfigResponseDto> {
    return this.llmConfigService.getConfig(session.user.id, params.id);
  }

  @Post()
  @ApiOperation({ summary: "Create LLM configuration" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "LLM configuration created successfully",
    type: LLMConfigResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid update data",
  })
  async createConfig(
    @Session() session: UserSession,
    @Body() dto: CreateLLMConfigDto,
  ): Promise<LLMConfigResponseDto> {
    return this.llmConfigService.createConfig(session.user.id, dto);
  }

  @Patch(":id")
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
    description: "Invalid API key or provider settings",
  })
  async updateConfig(
    @Session() session: UserSession,
    @Param() params: LLMConfigParamsDto,
    @Body() dto: UpdateLLMConfigDto,
  ): Promise<LLMConfigResponseDto> {
    return this.llmConfigService.updateConfig(session.user.id, params.id, dto);
  }

  @Delete(":id")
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
  async deleteConfig(
    @Session() session: UserSession,
    @Param() params: LLMConfigParamsDto,
  ): Promise<void> {
    return this.llmConfigService.deleteConfig(session.user.id, params.id);
  }
}
