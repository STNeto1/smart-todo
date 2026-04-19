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
import {
  CreateTodoCommentDto,
  CreateTodoDto,
  GenerateTodosAsyncRequestDto,
  GenerateTodosAsyncResponseDto,
  GenerateTodosSyncRequestDto,
  GenerateTodosSyncResponseDto,
  TodoActivityItemDto,
  TodoGenerationJobStatusResponseDto,
  TodoCommentResponseDto,
  TodoResponseDto,
  UpdateTodoCommentDto,
  UpdateTodoDto,
} from "./dto/todo.dto";
import { TodoGenerationQueueService } from "./todo-generation.queue.service";
import { TodosService } from "./todos.service";

@ApiTags("Todos")
@ApiBearerAuth()
@Controller({ path: "todos", version: "1" })
export class TodosController {
  constructor(
    private readonly todosService: TodosService,
    private readonly todoGenerationQueueService: TodoGenerationQueueService,
  ) {}

  @Get()
  @ApiOperation({ summary: "List user todos" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns all todos for the authenticated user",
    type: TodoResponseDto,
    isArray: true,
  })
  async findAll(@Session() session: UserSession): Promise<TodoResponseDto[]> {
    return this.todosService.findAll(session.user.id);
  }

  @Get("activity")
  @ApiOperation({
    summary: "List todos and in-flight generation jobs (newest first)",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Merged activity feed",
    type: TodoActivityItemDto,
    isArray: true,
  })
  async findActivity(@Session() session: UserSession): Promise<TodoActivityItemDto[]> {
    return this.todosService.findActivityFeed(session.user.id);
  }

  @Get("generation-jobs/:jobId")
  @ApiOperation({
    summary: "Get todo generation job status",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns status of a queued generation job",
    type: TodoGenerationJobStatusResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Generation job not found",
  })
  async getGenerationJobStatus(
    @Session() session: UserSession,
    @Param("jobId") jobId: string,
  ): Promise<TodoGenerationJobStatusResponseDto> {
    return this.todoGenerationQueueService.getStatusForUser(session.user.id, jobId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a user todo" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns the requested todo",
    type: TodoResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Todo not found",
  })
  async findOne(
    @Session() session: UserSession,
    @Param("id") id: string,
  ): Promise<TodoResponseDto> {
    return this.todosService.findOne(session.user.id, id);
  }

  @Post()
  @ApiOperation({ summary: "Create a todo" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Todo created successfully",
    type: TodoResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid todo payload or tag IDs",
  })
  async create(
    @Session() session: UserSession,
    @Body() dto: CreateTodoDto,
  ): Promise<TodoResponseDto> {
    return this.todosService.create(session.user.id, dto);
  }

  @Post("generate-sync")
  @ApiOperation({
    summary: "Generate and persist todos synchronously",
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Todos generated and saved successfully",
    type: GenerateTodosSyncResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid payload or unavailable models for selected connection",
  })
  async generateSync(
    @Session() session: UserSession,
    @Body() dto: GenerateTodosSyncRequestDto,
  ): Promise<GenerateTodosSyncResponseDto> {
    return this.todosService.generateSync(session.user.id, dto);
  }

  @Post("generate")
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: "Queue todo generation",
  })
  @ApiResponse({
    status: HttpStatus.ACCEPTED,
    description: "Todo generation job accepted",
    type: GenerateTodosAsyncResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid payload or unavailable models for selected connection",
  })
  async generateAsync(
    @Session() session: UserSession,
    @Body() dto: GenerateTodosAsyncRequestDto,
  ): Promise<GenerateTodosAsyncResponseDto> {
    return this.todoGenerationQueueService.enqueue(session.user.id, dto);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update a todo" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Todo updated successfully",
    type: TodoResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Todo not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid todo payload or tag IDs",
  })
  async update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body() dto: UpdateTodoDto,
  ): Promise<TodoResponseDto> {
    return this.todosService.update(session.user.id, id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete a todo" })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: "Todo deleted successfully",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Todo not found",
  })
  async remove(@Session() session: UserSession, @Param("id") id: string): Promise<void> {
    return this.todosService.remove(session.user.id, id);
  }

  @Post(":id/comments")
  @ApiOperation({ summary: "Create a todo comment" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Comment created successfully",
    type: TodoCommentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Todo not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid comment payload",
  })
  async createComment(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body() dto: CreateTodoCommentDto,
  ): Promise<TodoCommentResponseDto> {
    return this.todosService.createComment(session.user.id, id, dto);
  }

  @Patch(":id/comments/:commentId")
  @ApiOperation({ summary: "Update a todo comment" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Comment updated successfully",
    type: TodoCommentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Comment not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid comment payload",
  })
  async updateComment(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
    @Body() dto: UpdateTodoCommentDto,
  ): Promise<TodoCommentResponseDto> {
    return this.todosService.updateComment(session.user.id, id, commentId, dto);
  }

  @Delete(":id/comments/:commentId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete a todo comment" })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: "Comment deleted successfully",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Comment not found",
  })
  async removeComment(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
  ): Promise<void> {
    return this.todosService.removeComment(session.user.id, id, commentId);
  }
}
