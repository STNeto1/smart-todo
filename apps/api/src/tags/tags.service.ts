import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { DrizzleAsyncProvider } from "../database/drizzle.provider";
import { tag } from "../database/schema";
import * as schema from "../database/schema";
import { CreateTagDto, TagResponseDto, UpdateTagDto } from "./dto/tag.dto";

@Injectable()
export class TagsService {
  constructor(@Inject(DrizzleAsyncProvider) private db: LibSQLDatabase<typeof schema>) {}

  private static isUniqueTagNameConstraintError(error: unknown): boolean {
    if (error === null || typeof error !== "object") {
      return false;
    }
    const code = "code" in error ? String((error as { code?: unknown }).code) : "";
    if (code.includes("SQLITE_CONSTRAINT") || code === "SQLITE_CONSTRAINT_UNIQUE") {
      return true;
    }
    return error instanceof Error && error.message.includes("UNIQUE constraint failed");
  }

  private toResponseDto(record: typeof tag.$inferSelect): TagResponseDto {
    return {
      id: record.id,
      name: record.name,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private normalizeName(name: string): string {
    const normalized = name.trim();
    if (!normalized) {
      throw new BadRequestException("Tag name cannot be empty");
    }
    return normalized;
  }

  async findAll(userId: string): Promise<TagResponseDto[]> {
    const records = await this.db.select().from(tag).where(eq(tag.userId, userId));
    return records.map((record) => this.toResponseDto(record));
  }

  async findOne(userId: string, id: string): Promise<TagResponseDto> {
    const result = await this.db
      .select()
      .from(tag)
      .where(and(eq(tag.id, id), eq(tag.userId, userId)))
      .limit(1);

    if (result.length === 0) {
      throw new NotFoundException("Tag not found");
    }

    return this.toResponseDto(result[0]);
  }

  async create(userId: string, dto: CreateTagDto): Promise<TagResponseDto> {
    const name = this.normalizeName(dto.name);

    const existing = await this.db
      .select({ id: tag.id })
      .from(tag)
      .where(and(eq(tag.userId, userId), eq(tag.name, name)))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException("Tag with this name already exists");
    }

    const id = crypto.randomUUID();
    const now = new Date();

    try {
      await this.db.insert(tag).values({
        id,
        userId,
        name,
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      if (TagsService.isUniqueTagNameConstraintError(error)) {
        throw new ConflictException("Tag with this name already exists");
      }
      throw error;
    }

    return {
      id,
      name,
      createdAt: now,
      updatedAt: now,
    };
  }

  async update(userId: string, id: string, dto: UpdateTagDto): Promise<TagResponseDto> {
    const current = await this.db
      .select()
      .from(tag)
      .where(and(eq(tag.id, id), eq(tag.userId, userId)))
      .limit(1);

    if (current.length === 0) {
      throw new NotFoundException("Tag not found");
    }

    const updateData: Partial<typeof tag.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (dto.name !== undefined) {
      const nextName = this.normalizeName(dto.name);

      const duplicate = await this.db
        .select({ id: tag.id })
        .from(tag)
        .where(and(eq(tag.userId, userId), eq(tag.name, nextName)))
        .limit(1);

      if (duplicate.length > 0 && duplicate[0].id !== id) {
        throw new ConflictException("Tag with this name already exists");
      }

      updateData.name = nextName;
    }

    await this.db
      .update(tag)
      .set(updateData)
      .where(and(eq(tag.id, id), eq(tag.userId, userId)));

    const updated = {
      ...current[0],
      ...updateData,
      name: updateData.name ?? current[0].name,
      updatedAt: updateData.updatedAt ?? current[0].updatedAt,
    } as typeof tag.$inferSelect;

    return this.toResponseDto(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.db
      .select({ id: tag.id })
      .from(tag)
      .where(and(eq(tag.id, id), eq(tag.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      throw new NotFoundException("Tag not found");
    }

    await this.db.delete(tag).where(and(eq(tag.id, id), eq(tag.userId, userId)));
  }
}
