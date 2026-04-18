import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { tag, todo, todoTag } from "../database/schema";
import * as schema from "../database/schema";
import {
  CreateTodoDto,
  TodoGenerationSource,
  TodoResponseDto,
  TodoTagResponseDto,
  UpdateTodoDto,
} from "./dto/todo.dto";

@Injectable()
export class TodosService {
  constructor(@Inject(DrizzleAsyncProvider) private db: LibSQLDatabase<typeof schema>) {}

  private normalizeTitle(title: string): string {
    const normalized = title.trim();
    if (!normalized) {
      throw new BadRequestException("Todo title cannot be empty");
    }
    return normalized;
  }

  private normalizeTagIds(tagIds: string[]): string[] {
    const normalized = tagIds.map((id) => id.trim());

    if (normalized.some((id) => id.length === 0)) {
      throw new BadRequestException("Tag IDs cannot be empty");
    }

    const unique = new Set(normalized);
    if (unique.size !== normalized.length) {
      throw new BadRequestException("Duplicate tag IDs are not allowed");
    }

    return normalized;
  }

  private async validateAndResolveTags(
    userId: string,
    tagIds: string[],
  ): Promise<TodoTagResponseDto[]> {
    if (tagIds.length === 0) {
      return [];
    }

    const found = await this.db
      .select({ id: tag.id, name: tag.name })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.id, tagIds)));

    if (found.length !== tagIds.length) {
      throw new BadRequestException("One or more tags are invalid or do not belong to this user");
    }

    const byId = new Map(found.map((row) => [row.id, row]));
    return tagIds.map((id) => {
      const row = byId.get(id);
      if (!row) {
        throw new BadRequestException("One or more tags are invalid or do not belong to this user");
      }
      return row;
    });
  }

  private async getTagsForTodoIds(todoIds: string[]): Promise<Map<string, TodoTagResponseDto[]>> {
    const tagsByTodo = new Map<string, TodoTagResponseDto[]>();

    if (todoIds.length === 0) {
      return tagsByTodo;
    }

    const rows = await this.db
      .select({
        todoId: todoTag.todoId,
        tagId: tag.id,
        tagName: tag.name,
      })
      .from(todoTag)
      .innerJoin(tag, eq(todoTag.tagId, tag.id))
      .where(inArray(todoTag.todoId, todoIds));

    for (const row of rows) {
      const current = tagsByTodo.get(row.todoId) ?? [];
      current.push({
        id: row.tagId,
        name: row.tagName,
      });
      tagsByTodo.set(row.todoId, current);
    }

    return tagsByTodo;
  }

  private toResponseDto(
    record: typeof todo.$inferSelect,
    tags: TodoTagResponseDto[],
  ): TodoResponseDto {
    return {
      id: record.id,
      title: record.title,
      isCompleted: record.isCompleted,
      generationSource: record.generationSource as TodoGenerationSource,
      tags,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  async findAll(userId: string): Promise<TodoResponseDto[]> {
    const records = await this.db
      .select()
      .from(todo)
      .where(eq(todo.userId, userId))
      .orderBy(desc(todo.createdAt));

    const tagsByTodo = await this.getTagsForTodoIds(records.map((record) => record.id));

    return records.map((record) => this.toResponseDto(record, tagsByTodo.get(record.id) ?? []));
  }

  async findOne(userId: string, id: string): Promise<TodoResponseDto> {
    const result = await this.db
      .select()
      .from(todo)
      .where(and(eq(todo.id, id), eq(todo.userId, userId)))
      .limit(1);

    if (result.length === 0) {
      throw new NotFoundException("Todo not found");
    }

    const tagsByTodo = await this.getTagsForTodoIds([id]);
    return this.toResponseDto(result[0], tagsByTodo.get(id) ?? []);
  }

  async create(userId: string, dto: CreateTodoDto): Promise<TodoResponseDto> {
    const title = this.normalizeTitle(dto.title);
    const generationSource = dto.generationSource ?? TodoGenerationSource.MANUAL;
    const tagIds = this.normalizeTagIds(dto.tagIds ?? []);
    const resolvedTags = await this.validateAndResolveTags(userId, tagIds);
    const id = crypto.randomUUID();
    const now = new Date();

    await this.db.transaction(async (tx) => {
      await tx.insert(todo).values({
        id,
        userId,
        title,
        isCompleted: false,
        generationSource,
        createdAt: now,
        updatedAt: now,
      });

      if (tagIds.length > 0) {
        await tx.insert(todoTag).values(
          tagIds.map((tagId) => ({
            id: crypto.randomUUID(),
            todoId: id,
            tagId,
            createdAt: now,
          })),
        );
      }
    });

    return {
      id,
      title,
      isCompleted: false,
      generationSource,
      tags: resolvedTags,
      createdAt: now,
      updatedAt: now,
    };
  }

  async update(userId: string, id: string, dto: UpdateTodoDto): Promise<TodoResponseDto> {
    const current = await this.db
      .select()
      .from(todo)
      .where(and(eq(todo.id, id), eq(todo.userId, userId)))
      .limit(1);

    if (current.length === 0) {
      throw new NotFoundException("Todo not found");
    }

    const updateData: Partial<typeof todo.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (dto.title !== undefined) {
      updateData.title = this.normalizeTitle(dto.title);
    }

    if (dto.isCompleted !== undefined) {
      updateData.isCompleted = dto.isCompleted;
    }

    if (dto.generationSource !== undefined) {
      updateData.generationSource = dto.generationSource;
    }

    const normalizedTagIds =
      dto.tagIds !== undefined ? this.normalizeTagIds(dto.tagIds) : undefined;
    const resolvedTags =
      normalizedTagIds !== undefined
        ? await this.validateAndResolveTags(userId, normalizedTagIds)
        : undefined;

    await this.db.transaction(async (tx) => {
      await tx
        .update(todo)
        .set(updateData)
        .where(and(eq(todo.id, id), eq(todo.userId, userId)));

      if (normalizedTagIds !== undefined) {
        await tx.delete(todoTag).where(eq(todoTag.todoId, id));

        if (normalizedTagIds.length > 0) {
          const now = new Date();
          await tx.insert(todoTag).values(
            normalizedTagIds.map((tagId) => ({
              id: crypto.randomUUID(),
              todoId: id,
              tagId,
              createdAt: now,
            })),
          );
        }
      }
    });

    const updatedRecord = {
      ...current[0],
      ...updateData,
      title: updateData.title ?? current[0].title,
      isCompleted: updateData.isCompleted ?? current[0].isCompleted,
      generationSource: updateData.generationSource ?? current[0].generationSource,
      updatedAt: updateData.updatedAt ?? current[0].updatedAt,
    } as typeof todo.$inferSelect;

    const tags = resolvedTags ?? (await this.getTagsForTodoIds([id])).get(id) ?? [];

    return this.toResponseDto(updatedRecord, tags);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.db
      .select({ id: todo.id })
      .from(todo)
      .where(and(eq(todo.id, id), eq(todo.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      throw new NotFoundException("Todo not found");
    }

    await this.db.delete(todo).where(and(eq(todo.id, id), eq(todo.userId, userId)));
  }
}
