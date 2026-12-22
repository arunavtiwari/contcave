import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeScript = { src: string; remove: () => void; onload?: () => void; onerror?: () => void };

const checkout = vi.fn();
let scripts: FakeScript[] = [];
let blocked = false;

beforeEach(() => {
  vi.resetModules();
  checkout.mockReset().mockResolvedValue({ redirect: true });
  scripts = [];
  blocked = false;
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", {
    createElement: (): FakeScript => ({ src: "", remove: () => undefined }),
    head: {
      appendChild: (script: FakeScript) => {
        scripts.push(script);
        queueMicrotask(() => {
          if (blocked) return script.onerror?.();
          Object.assign(window, { Cashfree: () => ({ checkout }) });
          script.onload?.();
        });
      },
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

const open = async () => {
  const { openCashfreeCheckout } = await import("@/components/payments/cashfreeCheckout");
  return openCashfreeCheckout;
};

describe("openCashfreeCheckout", () => {
  it("loads the payment page again after it failed to load", async () => {
    const openCheckout = await open();
    blocked = true;
    await expect(openCheckout({ paymentSessionId: "s1", mode: "sandbox" })).rejects.toThrow(/couldn't load/);
    blocked = false;
    await openCheckout({ paymentSessionId: "s1", mode: "sandbox" });
    expect(scripts).toHaveLength(2);
    expect(checkout).toHaveBeenCalledWith({ paymentSessionId: "s1", redirectTarget: "_self" });
  });

  it("reports what Cashfree says went wrong", async () => {
    const openCheckout = await open();
    checkout.mockResolvedValue({ error: { message: "Session expired" } });
    await expect(openCheckout({ paymentSessionId: "s1", mode: "sandbox" })).rejects.toThrow("Session expired");
  });
});
