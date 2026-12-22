import { describe, expect, it, vi } from "vitest";

import { runEveryStep } from "@/lib/cron/steps";

describe("runEveryStep", () => {
  it("runs the steps after a failed one, then fails naming it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const last = vi.fn(async () => 2);
    await expect(runEveryStep([["first", async () => { throw new Error("bank down"); }], ["last", last]])).rejects.toThrow("1 of 2 steps failed. first: bank down");
    expect(last).toHaveBeenCalledOnce();
  });

  it("returns each step's result by name", async () => {
    expect(await runEveryStep([["a", async () => 1], ["b", async () => 2]])).toEqual({ a: 1, b: 2 });
  });
});
