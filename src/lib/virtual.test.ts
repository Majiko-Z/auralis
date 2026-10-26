import { describe, expect, it } from "vitest";
import { clampScrollTop, gridColumns, virtualRange } from "./virtual";

describe("virtualRange", () => {
  it("handles empty and invalid input", () => {
    expect(virtualRange(0, 50, 0, 500)).toEqual({
      start: 0,
      end: 0,
      totalHeight: 0,
    });
    expect(virtualRange(10, 0, 0, 500)).toEqual({
      start: 0,
      end: 0,
      totalHeight: 0,
    });
  });

  it("renders only the visible window with overscan", () => {
    const range = virtualRange(10_000, 50, 5_000, 500, 4);
    expect(range.start).toBe(96);
    expect(range.end).toBe(114);
    expect(range.totalHeight).toBe(500_000);
  });

  it("clamps the tail to the item count", () => {
    const range = virtualRange(100, 40, 3_900, 400, 5);
    expect(range.start).toBe(92);
    expect(range.end).toBe(100);
    expect(range.totalHeight).toBe(4_000);
  });

  it("computes responsive grid columns", () => {
    expect(gridColumns(0)).toBe(1);
    expect(gridColumns(360)).toBe(1);
    expect(gridColumns(720)).toBe(3);
    expect(gridColumns(1_200)).toBe(6);
  });

  it("clamps scroll position to the valid range", () => {
    expect(clampScrollTop(-10, 5_000, 500)).toBe(0);
    expect(clampScrollTop(9_999, 5_000, 500)).toBe(4_500);
    expect(clampScrollTop(120, 5_000, 500)).toBe(120);
  });
});
