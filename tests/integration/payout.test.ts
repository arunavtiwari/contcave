import { randomInt } from "node:crypto";

import { describe, expect, it } from "vitest";

import { transactionPayoutFields } from "@/lib/payout/transactionPayout";

import { createActiveListingFixture, createUserFixture, prisma } from "../support/db";
import { trackCreated } from "../support/run-state";

const DAY_MS = 24 * 60 * 60 * 1000;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const randomLetters = (count: number) => Array.from({ length: count }, () => LETTERS[randomInt(LETTERS.length)]).join("");
const individualPan = () => `${randomLetters(3)}P${randomLetters(1)}${String(randomInt(10_000)).padStart(4, "0")}${randomLetters(1)}`;

async function paidTransaction(params: { customerId: string; listingId: string; amount: number; daysAgo: number; sellerPan?: string; status?: "SUCCESS" | "PENDING" }) {
  const txn = await prisma.transaction.create({
    data: {
      userId: params.customerId,
      listingId: params.listingId,
      amount: params.amount,
      status: params.status ?? "SUCCESS",
      purpose: "BASE_BOOKING",
      gstOwnedBy: "STUDIO",
      baseAmountBeforeGst: Math.round((params.amount / 1.18) * 100) / 100,
      sellerPan: params.sellerPan,
      metadata: { note: "qa payout" },
      createdAt: new Date(Date.now() - params.daysAgo * DAY_MS),
    },
  });
  trackCreated("transaction", txn.id);
  return txn;
}

describe("online payout calculation", () => {
  it("tracks the ₹5 lakh TDS limit per PAN across owners and pays a V2 GST studio net of deductions", async () => {
    const suffix = `payout-${Date.now()}`;
    const pan = individualPan();
    const [{ user: ownerA }, { user: ownerB }, { user: customer }] = await Promise.all([
      createUserFixture({ role: "OWNER", suffix: `${suffix}-a` }),
      createUserFixture({ role: "OWNER", suffix: `${suffix}-b` }),
      createUserFixture({ role: "CUSTOMER", suffix }),
    ]);
    const [listingA, listingB] = await Promise.all([
      createActiveListingFixture(ownerA.id, `${suffix}-a`),
      createActiveListingFixture(ownerB.id, `${suffix}-b`),
    ]);

    await paidTransaction({ customerId: customer.id, listingId: listingA.id, amount: 472_000, daysAgo: 2, sellerPan: pan });
    await paidTransaction({ customerId: customer.id, listingId: listingB.id, amount: 472_000, daysAgo: 2, sellerPan: individualPan() });
    const current = await paidTransaction({ customerId: customer.id, listingId: listingB.id, amount: 2832, daysAgo: 0, status: "PENDING" });

    const reservation = { invoiceFlow: "V2" as const, sellerType: "STUDIO" as const, sellerGstin: `29${pan}1Z5`, listing: { userId: ownerB.id, propertyStateCode: "29" } };
    const legacyGstOwner = () => "STUDIO" as const;

    const underLimit = await transactionPayoutFields(prisma, { reservation, transaction: current, legacyGstOwner });
    expect(underLimit).toMatchObject({ payoutAmountToOwner: 2480.16, gstOwnedBy: "STUDIO", baseAmountBeforeGst: 2400, sellerPan: pan });
    expect(underLimit.metadata).toMatchObject({ note: "qa payout", payoutBreakdown: { model: "A_AGENT", commission: 288, commissionGst: 51.84, tcs: 12, tds: 0 } });

    await paidTransaction({ customerId: customer.id, listingId: listingB.id, amount: 118_000, daysAgo: 1 });
    const overLimit = await transactionPayoutFields(prisma, { reservation, transaction: current, legacyGstOwner });
    expect(overLimit).toMatchObject({ payoutAmountToOwner: 1977.76, sellerPan: pan });
    expect(overLimit.metadata).toMatchObject({ payoutBreakdown: { tds: 502.4, tdsCatchUp: 500, tdsBase: 502_400, tdsRate: 0.001 } });

    await prisma.transaction.update({ where: { id: current.id }, data: { ...overLimit, status: "SUCCESS" } });
    const again = await transactionPayoutFields(prisma, { reservation, transaction: current, legacyGstOwner });
    expect(again.payoutAmountToOwner).toBe(1977.76);
    const next = await paidTransaction({ customerId: customer.id, listingId: listingB.id, amount: 2832, daysAgo: 0, status: "PENDING" });
    expect(await transactionPayoutFields(prisma, { reservation, transaction: next, legacyGstOwner })).toMatchObject({ payoutAmountToOwner: 2477.76 });

    expect(await transactionPayoutFields(prisma, { reservation: { ...reservation, invoiceFlow: "LEGACY" }, transaction: current, legacyGstOwner }))
      .toEqual({ payoutAmountToOwner: 2544, payoutPercentToOwner: 89.83, gstOwnedBy: "STUDIO", baseAmountBeforeGst: 2400 });
    expect(await transactionPayoutFields(prisma, { reservation: { ...reservation, sellerType: "ARKANET" }, transaction: current, legacyGstOwner }))
      .toMatchObject({ payoutAmountToOwner: 2006.4, gstOwnedBy: "ARKANET", metadata: { payoutBreakdown: { tds: 105.6, tdsRate: 0.05 } } });
  });
});
