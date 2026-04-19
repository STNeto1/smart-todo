import { BadRequestException } from "@nestjs/common";

export const TAG_NAME_MAX_LENGTH = 50;

export function requireNonEmptyTrimmed(value: string, emptyMessage: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException(emptyMessage);
  }
  return trimmed;
}

export function requireTagNameTrimmed(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException("Tag name cannot be empty");
  }
  if (trimmed.length > TAG_NAME_MAX_LENGTH) {
    throw new BadRequestException("Tag name cannot exceed 50 characters");
  }
  return trimmed;
}

export function assertUniqueTrimmedTagIds(tagIds: string[]): string[] {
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
