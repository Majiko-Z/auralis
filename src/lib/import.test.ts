import { describe, expect, it } from "vitest";
import { chunkPaths } from "./import";

describe("chunkPaths", () => {
  it("splits paths into fixed batches", () => {
    expect(chunkPaths(["a", "b", "c"], 2)).toEqual([["a", "b"], ["c"]]);
  });

  it("handles empty input and defensive sizes", () => {
    expect(chunkPaths([], 8)).toEqual([]);
    expect(chunkPaths(["a", "b"], 0)).toEqual([["a"], ["b"]]);
  });
});
