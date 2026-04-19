import {
  clampGenerationLimit,
  extractJsonObjectFromModelText,
  isStructuredJsonSchemaUnsupportedError,
  sanitizeGenerationSearchQuery,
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
});
