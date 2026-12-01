import "server-only";

import { createHash } from "node:crypto";

import { type DocumentSeriesKind, Prisma } from "@prisma/client";

import prisma from "@/lib/prismadb";

import { CONTCAVE_SELLER_CODE, documentSeries, formatDocumentNumber } from "./documentNumber";

const SELLER_CODE_LENGTH = 4;
const SELLER_CODE_ATTEMPTS = 20;
const LEGACY_OWNER_SERIES_PREFIXES = ["ST", "BOS"];

export type SellerSeries = { key: string; code: string };

export const CONTCAVE_SELLER_SERIES: SellerSeries = { key: "CONTCAVE", code: CONTCAVE_SELLER_CODE };

const gstinSellerKey = (gstin: string) => `GSTIN:${gstin}`;

/** Deterministic code candidates for a GSTIN, so concurrent first documents for one seller try the same codes in the same order. */
export function sellerCodeCandidates(gstin: string, count = SELLER_CODE_ATTEMPTS): string[] {
  return Array.from({ length: count }, (_, attempt) => {
    const digest = createHash("sha256").update(`${gstin}:${attempt}`).digest("hex");
    return BigInt(`0x${digest}`).toString(36).toUpperCase().slice(0, SELLER_CODE_LENGTH).padStart(SELLER_CODE_LENGTH, "0");
  }).filter((code) => code !== CONTCAVE_SELLER_CODE);
}

async function usedByLegacyOwnerSeries(code: string) {
  const [ownerCode, invoice] = await Promise.all([
    prisma.invoiceSeriesCode.findUnique({ where: { code }, select: { id: true } }),
    prisma.invoice.findFirst({
      where: { OR: LEGACY_OWNER_SERIES_PREFIXES.map((prefix) => ({ invoiceNumber: { startsWith: `${prefix}${code}-` } })) },
      select: { id: true },
    }),
  ]);
  return Boolean(ownerCode || invoice);
}

/** True when a legacy owner code would collide with a V2 seller code. */
export async function isSellerSeriesCode(code: string) {
  return Boolean(await prisma.sellerSeriesCode.findUnique({ where: { code }, select: { id: true } }));
}

/** The seller's series code: fixed for ContCave, one per studio GSTIN (not per owner), never shared with a legacy owner series. */
export async function sellerSeriesForGstin(gstin: string): Promise<SellerSeries> {
  const sellerKey = gstinSellerKey(gstin);
  const existing = await prisma.sellerSeriesCode.findUnique({ where: { sellerKey } });
  if (existing) return { key: sellerKey, code: existing.code };

  for (const code of sellerCodeCandidates(gstin)) {
    if (await usedByLegacyOwnerSeries(code)) continue;
    try {
      return { key: sellerKey, code: (await prisma.sellerSeriesCode.create({ data: { sellerKey, code } })).code };
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
      const claimed = await prisma.sellerSeriesCode.findUnique({ where: { sellerKey } });
      if (claimed) return { key: sellerKey, code: claimed.code };
    }
  }
  throw new Error("Could not allocate a unique document series for this seller");
}

/** ContCave's V2 tax invoices print the same `CC` series as legacy ones, so both counters skip past each other's numbers. */
function sharedLegacyScopeKey(kind: DocumentSeriesKind, seller: SellerSeries, financialYear: string) {
  return kind === "TAX_INVOICE" && seller.code === CONTCAVE_SELLER_CODE ? `${financialYear}:${CONTCAVE_SELLER_CODE}:GLOBAL` : null;
}

/** Allocates the next number on the seller's never-resetting counter, inside the caller's document-creating transaction. */
export async function allocateDocumentNumber(tx: Prisma.TransactionClient, params: {
  kind: DocumentSeriesKind;
  seller: SellerSeries;
  financialYear: string;
}) {
  const series = documentSeries(params.kind, params.seller.code);
  const counter = await tx.documentSequence.upsert({
    where: { series },
    create: { series, kind: params.kind, sellerKey: params.seller.key, nextNumber: 2 },
    update: { nextNumber: { increment: 1 } },
  });
  let sequence = counter.nextNumber - 1;

  const legacyScopeKey = sharedLegacyScopeKey(params.kind, params.seller, params.financialYear);
  if (legacyScopeKey) {
    const legacy = await tx.invoiceSequence.findUnique({ where: { scopeKey: legacyScopeKey } });
    sequence = Math.max(sequence, legacy?.nextNumber ?? 1);
    await tx.documentSequence.update({ where: { series }, data: { nextNumber: sequence + 1 } });
    await tx.invoiceSequence.upsert({
      where: { scopeKey: legacyScopeKey },
      create: { scopeKey: legacyScopeKey, financialYear: params.financialYear, series, ownerId: null, nextNumber: sequence + 1 },
      update: { nextNumber: sequence + 1 },
    });
  }

  return { sequence, documentNumber: formatDocumentNumber(series, params.financialYear, sequence) };
}
