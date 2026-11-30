import { describe, expect, it } from "vitest";

import { ALL_SETS, blockSetsSummary, toggleBlockSet } from "@/lib/listing/blockSets";

const ALL = ["a", "b", "c"];

describe("toggleBlockSet", () => {
  it("unticking one set while all are selected keeps the others", () => {
    expect(toggleBlockSet([], ALL, "b")).toEqual(["a", "c"]);
  });

  it("ticking the last missing set becomes all sets", () => {
    expect(toggleBlockSet(["a", "c"], ALL, "b")).toEqual([]);
  });

  it("picking All sets selects every set", () => {
    expect(toggleBlockSet(["a"], ALL, ALL_SETS)).toEqual([]);
  });

  it("never leaves a block with no sets", () => {
    expect(toggleBlockSet(["a"], ALL, "a")).toEqual(["a"]);
  });

  it("adds and removes single sets", () => {
    expect(toggleBlockSet(["a"], ALL, "b")).toEqual(["a", "b"]);
    expect(toggleBlockSet(["a", "b"], ALL, "a")).toEqual(["b"]);
  });
});

describe("blockSetsSummary", () => {
  const names = new Map([["a", "Indoor cyclorama"]]);

  it("names the selection in one line", () => {
    expect(blockSetsSummary([], names)).toBe("All sets");
    expect(blockSetsSummary(["a"], names)).toBe("Indoor cyclorama");
    expect(blockSetsSummary(["a", "b"], names)).toBe("2 sets");
  });
});
