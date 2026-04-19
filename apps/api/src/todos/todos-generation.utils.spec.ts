import {
  buildGeneratedTagName,
  clampGenerationLimit,
  ensureTagPool,
  extractJsonObjectFromModelText,
  extractPromptTagNames,
  generatedTodosSchema,
  isStructuredJsonSchemaUnsupportedError,
  normalizeGeneratedComments,
  normalizeGeneratedTagNames,
  normalizeGeneratedTitle,
  normalizeGeneratedTodos,
  sanitizeGenerationSearchQuery,
  toFallbackTitle,
  TODO_GENERATION_QUERY_MAX_LEN,
} from "./todos-generation.utils";

describe("todos-generation.utils", () => {
  describe("isStructuredJsonSchemaUnsupportedError", () => {
    it("detects json_schema-related failures", () => {
      expect(isStructuredJsonSchemaUnsupportedError(new Error("json_schema not supported"))).toBe(
        true,
      );
      expect(isStructuredJsonSchemaUnsupportedError(new Error("text.format issue"))).toBe(true);
      expect(isStructuredJsonSchemaUnsupportedError(new Error("response_format"))).toBe(true);
    });

    it("detects not supported + model", () => {
      expect(
        isStructuredJsonSchemaUnsupportedError(new Error("feature not supported for this model")),
      ).toBe(true);
    });

    it("returns false for unrelated errors", () => {
      expect(isStructuredJsonSchemaUnsupportedError(new Error("rate limit"))).toBe(false);
    });
  });

  describe("extractJsonObjectFromModelText", () => {
    it("parses raw JSON object", () => {
      expect(extractJsonObjectFromModelText('  {"a":1}  ')).toEqual({ a: 1 });
    });

    it("extracts from fenced markdown", () => {
      const text = 'Here:\n```json\n{"tags":[],"todos":[]}\n```';
      expect(extractJsonObjectFromModelText(text)).toEqual({ tags: [], todos: [] });
    });

    it("throws when no object braces", () => {
      expect(() => extractJsonObjectFromModelText("no json")).toThrow();
    });
  });

  describe("sanitizeGenerationSearchQuery", () => {
    it("returns undefined for undefined or empty", () => {
      expect(sanitizeGenerationSearchQuery(undefined)).toBeUndefined();
      expect(sanitizeGenerationSearchQuery("   ")).toBeUndefined();
    });

    it("strips LIKE wildcards", () => {
      expect(sanitizeGenerationSearchQuery("a%b_c\\d")).toBe("abcd");
    });

    it("caps length", () => {
      const long = "x".repeat(TODO_GENERATION_QUERY_MAX_LEN + 10);
      expect(sanitizeGenerationSearchQuery(long)!.length).toBe(TODO_GENERATION_QUERY_MAX_LEN);
    });
  });

  describe("clampGenerationLimit", () => {
    it("uses fallback when undefined or invalid", () => {
      expect(clampGenerationLimit(undefined, 20, 25)).toBe(20);
      expect(clampGenerationLimit(Number.NaN, 20, 25)).toBe(20);
      expect(clampGenerationLimit(0, 20, 25)).toBe(20);
    });

    it("clamps to max", () => {
      expect(clampGenerationLimit(100, 20, 25)).toBe(25);
    });

    it("floors positive integers", () => {
      expect(clampGenerationLimit(3.9, 20, 25)).toBe(3);
    });
  });

  describe("toFallbackTitle", () => {
    it("uses suffix when count > 1", () => {
      expect(toFallbackTitle("hello   world", 0, 3)).toMatch(/hello world/);
      expect(toFallbackTitle("hello   world", 0, 3)).toContain("(1/3)");
    });

    it("omits suffix when count is 1", () => {
      expect(toFallbackTitle("only one", 0, 1)).toBe("only one");
    });

    it("truncates long prompts to fit max length with suffix", () => {
      const long = "x".repeat(300);
      const title = toFallbackTitle(long, 1, 4);
      expect(title.length).toBeLessThanOrEqual(200);
      expect(title).toContain("(2/4)");
    });
  });

  describe("extractPromptTagNames", () => {
    it("collects unique hashtags up to 5", () => {
      const names = extractPromptTagNames("Do #work and #home #work again");
      expect(names).toEqual(["work", "home"]);
    });

    it("returns empty when no hashtags", () => {
      expect(extractPromptTagNames("no tags here")).toEqual([]);
    });
  });

  describe("buildGeneratedTagName", () => {
    it("returns a valid trimmed tag name", () => {
      const name = buildGeneratedTagName();
      expect(name.startsWith("ai-")).toBe(true);
      expect(name.length).toBeGreaterThan(3);
      expect(name.length).toBeLessThanOrEqual(50);
    });
  });

  describe("normalizeGeneratedTagNames", () => {
    it("dedupes and respects limit", () => {
      expect(normalizeGeneratedTagNames(["a", "a", "b"], 2)).toEqual(["a", "b"]);
    });

    it("skips non-strings and invalid names", () => {
      expect(
        normalizeGeneratedTagNames(["ok", "", "   ", 123 as unknown as string, "also"], 10),
      ).toEqual(["ok", "also"]);
    });
  });

  describe("normalizeGeneratedComments", () => {
    it("keeps valid comments up to limit", () => {
      expect(normalizeGeneratedComments([" a ", " b "], 5)).toEqual(["a", "b"]);
    });

    it("skips empty and non-strings", () => {
      expect(normalizeGeneratedComments(["x", "", "  ", null as unknown as string], 5)).toEqual([
        "x",
      ]);
    });
  });

  describe("normalizeGeneratedTitle", () => {
    it("uses trimmed title when valid", () => {
      expect(normalizeGeneratedTitle("  hi  ", "p", 0, 1)).toBe("hi");
    });

    it("falls back when title empty", () => {
      expect(normalizeGeneratedTitle("", "my prompt", 0, 1)).toBe("my prompt");
    });

    it("falls back when title not a string", () => {
      expect(normalizeGeneratedTitle(undefined, "p", 0, 2)).toContain("p");
      expect(normalizeGeneratedTitle(undefined, "p", 0, 2)).toContain("(1/2)");
    });
  });

  describe("ensureTagPool", () => {
    it("returns first count unique tags when enough provided", () => {
      const pool = ensureTagPool(["a", "b", "c"], "ignored", 2);
      expect(pool).toHaveLength(2);
      expect(new Set(pool).size).toBe(2);
    });

    it("fills from hashtags then synthetic names when short", () => {
      const pool = ensureTagPool([], "please #use #hashes", 3);
      expect(pool).toHaveLength(3);
      expect(pool).toContain("use");
      expect(pool).toContain("hashes");
    });
  });

  describe("normalizeGeneratedTodos", () => {
    it("filters tag names to shared pool and aligns rows to count", () => {
      const payload = generatedTodosSchema.parse({
        tags: ["t1", "t2"],
        todos: [
          { title: "A", tagNames: ["t1"], comments: [] },
          { title: "B", tagNames: ["t2", "nope"], comments: ["c1"] },
        ],
      });
      const out = normalizeGeneratedTodos(payload, "prompt", 2, ["t1", "t2"]);
      expect(out).toHaveLength(2);
      expect(out[0].tagNames).toEqual(["t1"]);
      expect(out[1].tagNames).toEqual(["t2"]);
      expect(out[1].comments).toEqual(["c1"]);
    });
  });
});
