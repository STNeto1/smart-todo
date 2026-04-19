import { z } from "zod";
import {
  requireNonEmptyTrimmed,
  requireTagNameTrimmed,
  TAG_NAME_MAX_LENGTH,
} from "./todos-field-validation";

export const generatedTodoSchema = z.object({
  title: z.string().min(1).max(200),
  tagNames: z.array(z.string().min(1).max(50)),
  comments: z.array(z.string().min(1).max(1000)),
});

export const generatedTodosSchema = z.object({
  tags: z.array(z.string().min(1).max(50)),
  todos: z.array(generatedTodoSchema),
});

export type GeneratedTodoPayload = z.infer<typeof generatedTodoSchema>;
export type GeneratedTodosPayload = z.infer<typeof generatedTodosSchema>;

export const TODO_GENERATION_AGENT_MAX_STEPS = 12;
export const TODO_GENERATION_TAG_LIST_DEFAULT = 150;
export const TODO_GENERATION_TAG_LIST_MAX = 200;
export const TODO_GENERATION_TODO_SEARCH_DEFAULT = 20;
export const TODO_GENERATION_TODO_SEARCH_MAX = 25;
export const TODO_GENERATION_COMMENT_SEARCH_DEFAULT = 25;
export const TODO_GENERATION_COMMENT_SEARCH_MAX = 30;
export const TODO_GENERATION_QUERY_MAX_LEN = 80;
export const TODO_GENERATION_COMMENT_SNIPPET_MAX = 400;

export function isStructuredJsonSchemaUnsupportedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("json_schema") ||
    message.includes("text.format") ||
    message.includes("response_format") ||
    (message.includes("not supported") && message.includes("model"))
  );
}

export function extractJsonObjectFromModelText(text: string): unknown {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenceMatch ? fenceMatch[1]!.trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in model response");
  }
  return JSON.parse(candidate.slice(start, end + 1)) as unknown;
}

export function sanitizeGenerationSearchQuery(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim().slice(0, TODO_GENERATION_QUERY_MAX_LEN);
  const stripped = trimmed.replace(/[%_\\]/g, "");
  return stripped.length > 0 ? stripped : undefined;
}

export function clampGenerationLimit(
  requested: number | undefined,
  fallback: number,
  max: number,
): number {
  if (requested === undefined || !Number.isFinite(requested)) {
    return Math.min(fallback, max);
  }
  const n = Math.floor(requested);
  if (n < 1) {
    return Math.min(fallback, max);
  }
  return Math.min(n, max);
}

export function toFallbackTitle(prompt: string, index: number, count: number): string {
  const compactPrompt = prompt.replace(/\s+/g, " ").trim();
  const suffix = count > 1 ? ` (${index + 1}/${count})` : "";
  const base = compactPrompt;
  const maxLength = 200;
  const allowedBaseLength = Math.max(1, maxLength - suffix.length);
  const trimmedBase = base.slice(0, allowedBaseLength).trimEnd();
  return `${trimmedBase}${suffix}`;
}

export function extractPromptTagNames(prompt: string): string[] {
  const hashtagPattern = new RegExp(`#([a-zA-Z0-9_-]{1,${TAG_NAME_MAX_LENGTH}})`, "g");
  const matches = [...prompt.matchAll(hashtagPattern)].map((match) => match[1]);
  const normalized = matches
    .map((name) => {
      try {
        return requireTagNameTrimmed(name);
      } catch {
        return null;
      }
    })
    .filter((name): name is string => name !== null);
  return [...new Set(normalized)].slice(0, 5);
}

export function buildGeneratedTagName(): string {
  return requireTagNameTrimmed(`ai-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`);
}

export function normalizeGeneratedTagNames(names: string[], limit: number): string[] {
  const uniqueNames = new Set<string>();

  for (const rawName of names) {
    if (uniqueNames.size >= limit) {
      break;
    }

    if (typeof rawName !== "string") {
      continue;
    }

    try {
      uniqueNames.add(requireTagNameTrimmed(rawName));
    } catch {
      continue;
    }
  }

  return [...uniqueNames];
}

export function normalizeGeneratedComments(comments: unknown[], limit: number): string[] {
  const normalizedComments: string[] = [];

  for (const rawComment of comments) {
    if (normalizedComments.length >= limit) {
      break;
    }

    if (typeof rawComment !== "string") {
      continue;
    }

    try {
      normalizedComments.push(
        requireNonEmptyTrimmed(rawComment, "Comment content cannot be empty"),
      );
    } catch {
      continue;
    }
  }

  return normalizedComments;
}

export function normalizeGeneratedTitle(
  title: unknown,
  prompt: string,
  index: number,
  count: number,
): string {
  if (typeof title === "string") {
    try {
      return requireNonEmptyTrimmed(title, "Todo title cannot be empty");
    } catch {
      // Falls through to fallback title
    }
  }

  return toFallbackTitle(prompt, index, count);
}

export function ensureTagPool(generatedTags: string[], prompt: string, count: number): string[] {
  const normalized = normalizeGeneratedTagNames(generatedTags, count);

  if (normalized.length < count) {
    const extractedPromptTags = extractPromptTagNames(prompt);
    const byName = new Set(normalized);

    for (const extractedTag of extractedPromptTags) {
      if (byName.size >= count) {
        break;
      }
      byName.add(extractedTag);
    }

    while (byName.size < count) {
      byName.add(buildGeneratedTagName());
    }

    return [...byName];
  }

  return normalized;
}

export function normalizeGeneratedTodos(
  payload: GeneratedTodosPayload,
  prompt: string,
  count: number,
  sharedTagNames: string[],
): GeneratedTodoPayload[] {
  const sharedTagNameSet = new Set(sharedTagNames);
  const normalizedTodos: GeneratedTodoPayload[] = [];

  for (let index = 0; index < count; index += 1) {
    const candidate = payload.todos[index];
    const title = normalizeGeneratedTitle(candidate?.title, prompt, index, count);

    const normalizedTagNames = normalizeGeneratedTagNames(candidate?.tagNames ?? [], count).filter(
      (name) => sharedTagNameSet.has(name),
    );

    const normalizedComments = normalizeGeneratedComments(candidate?.comments ?? [], count);

    normalizedTodos.push({
      title,
      tagNames: normalizedTagNames,
      comments: normalizedComments,
    });
  }

  return normalizedTodos;
}
