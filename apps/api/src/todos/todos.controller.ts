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
import { CreateTodoDto, TodoResponseDto, UpdateTodoDto } from "./dto/todo.dto";
import { TodosService } from "./todos.service";

@ApiTags("Todos")
@ApiBearerAuth()
@Controller({ path: "todos", version: "1" })
export class TodosController {
  constructor(private readonly todosService: TodosService) {}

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
}
