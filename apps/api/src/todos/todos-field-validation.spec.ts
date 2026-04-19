import { BadRequestException } from "@nestjs/common";
import {
  assertUniqueTrimmedTagIds,
  requireNonEmptyTrimmed,
  requireTagNameTrimmed,
} from "./todos-field-validation";

describe("todos-field-validation", () => {
  describe("requireNonEmptyTrimmed", () => {
    it("returns trimmed string", () => {
      expect(requireNonEmptyTrimmed("  hi  ", "empty")).toBe("hi");
    });

    it("throws on empty or whitespace", () => {
      expect(() => requireNonEmptyTrimmed("", "e")).toThrow(BadRequestException);
      expect(() => requireNonEmptyTrimmed("   ", "e")).toThrow(BadRequestException);
    });
  });

  describe("requireTagNameTrimmed", () => {
    it("accepts valid tag names", () => {
      expect(requireTagNameTrimmed(" work ")).toBe("work");
    });

    it("throws when empty", () => {
      expect(() => requireTagNameTrimmed("")).toThrow(BadRequestException);
    });

    it("throws when over 50 characters", () => {
      expect(() => requireTagNameTrimmed("a".repeat(51))).toThrow(BadRequestException);
    });
  });

  describe("assertUniqueTrimmedTagIds", () => {
    it("returns trimmed unique ids", () => {
      expect(assertUniqueTrimmedTagIds([" a ", " b "])).toEqual(["a", "b"]);
    });

    it("throws on empty id", () => {
      expect(() => assertUniqueTrimmedTagIds(["a", " "])).toThrow(BadRequestException);
    });

    it("throws on duplicates", () => {
      expect(() => assertUniqueTrimmedTagIds(["x", "x"])).toThrow(BadRequestException);
    });
  });
});
