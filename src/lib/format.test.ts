import { describe, expect, it } from "vitest";
import { formatBuild, shortId } from "./format";

describe("display helpers", () => {
  it("shortens long identifiers", () => {
    expect(shortId("1234567890abcdef", 8)).toBe("12345678…");
    expect(shortId("abc", 8)).toBe("abc");
    expect(shortId("", 8)).toBe("—");
  });

  it("maps build profiles", () => {
    expect(formatBuild("release")).toBe("release");
    expect(formatBuild("debug")).toBe("debug");
    expect(formatBuild("browser")).toBe("browser preview");
  });
});
