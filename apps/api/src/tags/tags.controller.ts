import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { CreateTagDto, TagResponseDto, UpdateTagDto } from "./dto/tag.dto";
import { TagsService } from "./tags.service";

@ApiTags("Tags")
@ApiBearerAuth()
@Controller({ path: "tags", version: "1" })
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @ApiOperation({ summary: "List user tags" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns all tags for the authenticated user",
    type: TagResponseDto,
    isArray: true,
  })
  async findAll(@Session() session: UserSession): Promise<TagResponseDto[]> {
    return this.tagsService.findAll(session.user.id);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a user tag" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns the requested tag",
    type: TagResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Tag not found",
  })
  async findOne(@Session() session: UserSession, @Param("id") id: string): Promise<TagResponseDto> {
    return this.tagsService.findOne(session.user.id, id);
  }

  @Post()
  @ApiOperation({ summary: "Create a tag" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Tag created successfully",
    type: TagResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "Tag with this name already exists",
  })
  async create(
    @Session() session: UserSession,
    @Body() dto: CreateTagDto,
  ): Promise<TagResponseDto> {
    return this.tagsService.create(session.user.id, dto);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update a tag" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Tag updated successfully",
    type: TagResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Tag not found",
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "Tag with this name already exists",
  })
  async update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body() dto: UpdateTagDto,
  ): Promise<TagResponseDto> {
    return this.tagsService.update(session.user.id, id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete a tag" })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: "Tag deleted successfully",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Tag not found",
  })
  async remove(@Session() session: UserSession, @Param("id") id: string): Promise<void> {
    return this.tagsService.remove(session.user.id, id);
  }
}
