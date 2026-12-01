import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const codes = new Map<string, string>();
  const legacyCodes = new Set<string>();
  return {
    codes,
    legacyCodes,
    sellerSeriesCode: {
      findUnique: vi.fn(async ({ where }: { where: { sellerKey?: string; code?: string } }) => {
        if (where.sellerKey) return codes.has(where.sellerKey) ? { code: codes.get(where.sellerKey) } : null;
        return [...codes.values()].includes(where.code ?? "") ? { id: "row" } : null;
      }),
      create: vi.fn(async ({ data }: { data: { sellerKey: string; code: string } }) => {
        codes.set(data.sellerKey, data.code);
        return data;
      }),
    },
    invoiceSeriesCode: { findUnique: vi.fn(async ({ where }: { where: { code: string } }) => (legacyCodes.has(where.code) ? { id: "owner" } : null)) },
    invoice: { findFirst: vi.fn(async () => null) },
  };
});

vi.mock("@/lib/prismadb", () => ({ default: db }));

import { CONTCAVE_SELLER_SERIES, sellerCodeCandidates, sellerSeriesForGstin } from "@/lib/invoice/sellerSeries";

const DELHI_GSTIN = "07AAACB1234C1Z5";
const HARYANA_GSTIN = "06AAACB1234C1Z7";

describe("seller series codes", () => {
  beforeEach(() => {
    db.codes.clear();
    db.legacyCodes.clear();
  });

  it("fixes ContCave's code", () => {
    expect(CONTCAVE_SELLER_SERIES).toEqual({ key: "CONTCAVE", code: "CC" });
  });

  it("derives short, stable candidates from the GSTIN", () => {
    const candidates = sellerCodeCandidates(DELHI_GSTIN);
    expect(candidates).toEqual(sellerCodeCandidates(DELHI_GSTIN));
    expect(candidates.every((code) => /^[0-9A-Z]{4}$/.test(code))).toBe(true);
    expect(candidates).not.toContain("CC");
  });

  it("gives each GSTIN its own code, even for one owner, and reuses it on later documents", async () => {
    const delhi = await sellerSeriesForGstin(DELHI_GSTIN);
    const haryana = await sellerSeriesForGstin(HARYANA_GSTIN);
    expect(delhi).toEqual({ key: `GSTIN:${DELHI_GSTIN}`, code: sellerCodeCandidates(DELHI_GSTIN)[0] });
    expect(haryana.code).not.toBe(delhi.code);
    expect(await sellerSeriesForGstin(DELHI_GSTIN)).toEqual(delhi);
    expect(db.sellerSeriesCode.create).toHaveBeenCalledTimes(2);
  });

  it("skips codes already used by a legacy owner series", async () => {
    const [first, second] = sellerCodeCandidates(DELHI_GSTIN);
    db.legacyCodes.add(first);
    expect((await sellerSeriesForGstin(DELHI_GSTIN)).code).toBe(second);
  });
});
