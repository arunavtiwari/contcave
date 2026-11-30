import { describe, expect, it } from "vitest";

import { nextRevealLength } from "@/hooks/useSmoothText";

describe("nextRevealLength", () => {
  it("reveals a steady trickle when close to the end", () => {
    expect(nextRevealLength(10, 15)).toBe(13);
  });

  it("speeds up when far behind so the reveal catches up", () => {
    expect(nextRevealLength(0, 600)).toBe(50);
  });

  it("never shows more than the text", () => {
    expect(nextRevealLength(14, 15)).toBe(15);
    expect(nextRevealLength(20, 15)).toBe(15);
  });

  it("finishes a long reply within a second at 60 frames per second", () => {
    let shown = 0;
    let frames = 0;
    while (shown < 2000) {
      shown = nextRevealLength(shown, 2000);
      frames++;
    }
    expect(frames).toBeLessThanOrEqual(60);
  });
});
