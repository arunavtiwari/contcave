/**
 * Per-booking payout breakdown: what the customer pays, what is deducted (commission, GST on
 * commission, TCS, TDS) and what the studio receives. Pure and client-safe, so the admin form
 * can show it live and the server can store the same result with the booking.
 *
 * Models:
 * - A_AGENT        GST studio, the seller to the customer: commission, GST on it, TCS and
 *                  TDS are deducted. Every V2 GST-studio payment, online or offline.
 * - B_PRINCIPAL    non-GST studio; ContCave is the seller and buys the studio's share. V2 bookings use
 *                  `principalBreakdown` (88%, 30% or 80% share, less e-commerce TDS on that share);
 *                  the admin commission, 194C contract TDS and custom studio price here are legacy offline bookings only.
 * - C_PASSTHROUGH  legacy offline what-if only: the studio would bill the customer on a bill of supply, which
 *                  isn't built, so it is never recorded.
 */

import { PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import { roundMoney as round2, toPaise } from "@/lib/money";

const CONTCAVE_STATE_CODE = "09"; // UP
const DEFAULT_COMMISSION_PCT = PLATFORM_COMMISSION_PERCENT / 100;

const GST = 0.18;
const ECOM_TCS_RATE = 0.005; // GST e-commerce TCS
const ECOM_TDS_RATE = 0.001; // e-commerce TDS (§393(1), erstwhile 194-O)
const ECOM_TDS_NO_PAN_RATE = 0.05; // §397(2) higher rate when the payee has given no PAN
const ECOM_TDS_SECTION = "E-commerce TDS §393(1) (erstwhile 194-O)";
const ECOM_TDS_INDIVIDUAL_THRESHOLD = 500_000;
const CONTRACT_TDS_SINGLE_THRESHOLD = 30_000; // 194C single payment
const CONTRACT_TDS_ANNUAL_THRESHOLD = 100_000; // 194C aggregate in the FY
const NO_PAN_TDS_RATE = 0.2;

export type PayoutModel = "A_AGENT" | "B_PRINCIPAL" | "C_PASSTHROUGH";
type NonGstModel = "principal" | "passthrough";
type GstTaxKind = "CGST_SGST" | "IGST" | "NONE";

export type PayoutBreakdownInput = {
    baseValue: number; // ex-GST booking value
    studioGstin?: string | null;
    propertyStateCode?: string | null;
    nonGstModel?: NonGstModel;
    /** PAN for non-GST studios; for GST studios it is read from the GSTIN. */
    studioPan?: string | null;
    /** The studio has told us it has no PAN (statutory higher TDS applies). */
    studioHasNoPan?: boolean;
    /** Ex-GST value booked through us for this studio owner earlier in the FY. */
    fyGrossSoFar?: number;
    /** Part of `fyGrossSoFar` that has borne no TDS yet; an individual or HUF past the yearly limit pays it from this payout. */
    fyUntaxedSoFar?: number;
    commissionPct?: number;
    /** Value the commission is taken on, when it differs from the base value (a cancellation fee keeps 20% of the whole booking). */
    commissionBase?: number;
    /** What the customer actually paid (GST-inclusive); the GST line is the remainder over the base value. */
    collected?: number;
    /** Model B only: overrides the base value used for the studio's cut. */
    customStudioPrice?: number | null;
    /**
     * V2 payments: the GST-studio deductions never exceed what was collected. When they would, commission (and its GST) is
     * reduced first, so the lines add up exactly to the collected amount and the payout is 0. Legacy offline bookings leave
     * it unset and keep their original, unfloored result.
     */
    capAtCollected?: boolean;
};

export type PayoutBreakdown = {
    model: PayoutModel;
    taxKind: GstTaxKind;
    supplierStateCode: string | null;
    placeOfSupplyStateCode: string | null;
    baseValue: number;
    commissionPct: number;
    commissionBase: number;
    collected: number;
    customerGst: number;
    commission: number;
    commissionGst: number;
    tcs: number;
    tds: number;
    tdsRate: number;
    tdsSection: string;
    /** Booking value this payment's TDS covers: its own, plus earlier bookings of the year once an individual passes the limit. */
    tdsBase: number;
    /** The part of `tds` that is for earlier bookings of the year. */
    tdsCatchUp: number;
    /** Model B: what we owe the studio before TDS. */
    studioAmount: number | null;
    payout: number;
    contcaveKeeps: number;
    /** GST we remit: commission GST (A, C) or the customer GST (B). */
    gstWeRemit: number;
    panEntityType: string | null;
    notes: string[];
    /** Set when this model can't be used for a live booking yet. */
    blockedReason: string | null;
};

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function normalizePan(pan: string | null | undefined): string | null {
    const value = pan?.trim().toUpperCase();
    return value && PAN_REGEX.test(value) ? value : null;
}

/** The PAN inside a GSTIN: characters 3–12, i.e. indexes 2–11. */
export function panFromGstin(gstin: string | null | undefined): string | null {
    const value = gstin?.trim().toUpperCase();
    return value && value.length === 15 ? normalizePan(value.slice(2, 12)) : null;
}

/** The PAN's 4th letter: P individual, H HUF, F firm/LLP, C company, A AOP, T trust, … */
function panEntityType(pan: string | null | undefined): string | null {
    return normalizePan(pan)?.charAt(3) ?? null;
}

export const TDS_CATCH_UP_LABEL = "TDS on earlier bookings this year";

/** Individuals and HUFs have the ₹5 lakh yearly TDS limit; no other kind of owner does. */
export const isIndividualPan = (pan: string | null | undefined) => ["P", "H"].includes(panEntityType(pan) ?? "");

const ENTITY_LABELS: Record<string, string> = {
    P: "Individual",
    H: "HUF",
    F: "Firm / LLP",
    C: "Company",
    A: "AOP",
    T: "Trust",
    B: "BOI",
    G: "Government",
    L: "Local authority",
    J: "Artificial juridical person",
};

export const panEntityLabel = (type: string | null) => (type ? ENTITY_LABELS[type] ?? type : "Unknown");

function payoutModelFor(studioGstin: string | null | undefined, nonGstModel: NonGstModel = "principal"): PayoutModel {
    if (studioGstin?.trim()) return "A_AGENT";
    return nonGstModel === "passthrough" ? "C_PASSTHROUGH" : "B_PRINCIPAL";
}

export const PAYOUT_MODEL_LABELS: Record<PayoutModel, string> = {
    A_AGENT: "A · GST studio (agent)",
    B_PRINCIPAL: "B · Non-GST studio (principal)",
    C_PASSTHROUGH: "C · Non-GST studio (pass-through)",
};

const PASSTHROUGH_BLOCKED_REASON =
    "Pass-through bookings need a bill of supply, which isn't built yet. Use this to check the numbers only; record the booking as principal (B) for now.";

/**
 * Booking value an individual or HUF studio bears e-commerce TDS on, given its financial-year total
 * before this booking. Nothing is due while the year stays within ₹5,00,000. Past it the exemption fails
 * for the whole year, so `fyUntaxed`, the earlier value that bore no TDS, is due too.
 */
export function individualTdsBase(fyGrossBefore: number, bookingValue: number, fyUntaxed = 0): number {
    if (fyGrossBefore + bookingValue <= ECOM_TDS_INDIVIDUAL_THRESHOLD) return 0;
    return round2(Math.max(0, bookingValue + fyUntaxed));
}

/** What an individual or HUF past the yearly limit still owes in TDS on booking value that has borne none. */
export const individualTdsOwed = (fyGross: number, fyUntaxed: number) => round2(individualTdsBase(fyGross, 0, fyUntaxed) * ECOM_TDS_RATE);

type EcomTdsInput = {
    /** What the TDS is worked out on: a GST studio's booking value, or a non-GST studio's share of it. */
    value: number;
    pan: string | null;
    /** The rate for a seller whose PAN isn't known, who gets no yearly limit. */
    noPanRate: number;
    fyGross: number;
    fyUntaxed?: number;
};

type EcomTds = { rate: number; dueBase: number; base: number; tds: number; notes: string[] };

/** E-commerce TDS on one payment, before any catch-up: `dueBase` also holds the earlier value of the year an individual past the limit owes it on. */
function ecommerceTds({ value, pan, noPanRate, fyGross, fyUntaxed }: EcomTdsInput): EcomTds {
    const individual = isIndividualPan(pan);
    if (individual && fyGross + value <= ECOM_TDS_INDIVIDUAL_THRESHOLD) {
        const year = Math.round(fyGross + value).toLocaleString("en-IN");
        return { rate: 0, dueBase: 0, base: 0, tds: 0, notes: [`No e-commerce TDS: ${panEntityLabel(panEntityType(pan))} below ₹5,00,000 for the FY (₹${year} incl. this booking).`] };
    }
    const rate = pan ? ECOM_TDS_RATE : noPanRate;
    const dueBase = individual ? individualTdsBase(fyGross, value, fyUntaxed) : value;
    const base = Math.min(value, dueBase);
    return { rate, dueBase, base, tds: round2(base * rate), notes: [] };
}

/** Takes TDS still due on earlier bookings of the year out of this payout, never more than it holds; the rest waits for the next one. */
function withTdsCatchUp(payout: number, { rate, dueBase, base }: EcomTds, tds: number) {
    const due = round2(round2(dueBase * rate) - tds);
    if (due <= 0) return { payout, tds, tdsBase: base, tdsCatchUp: 0, notes: [] };
    const tdsCatchUp = Math.min(due, Math.max(0, payout));
    const total = round2(tds + tdsCatchUp);
    const left = round2(due - tdsCatchUp);
    return {
        payout: round2(payout - tdsCatchUp),
        tds: total,
        tdsBase: left > 0 ? round2(total / rate) : dueBase,
        tdsCatchUp,
        notes: [
            `The year passed ₹5,00,000, so TDS on earlier bookings is taken here: ₹${tdsCatchUp.toFixed(2)}.`,
            ...(left > 0 ? [`₹${left.toFixed(2)} of TDS is left for the studio's next payout.`] : []),
        ],
    };
}

function customerAmounts(baseValue: number, paid: number | undefined) {
    if (paid !== undefined) return { collected: round2(paid), customerGst: round2(paid - baseValue) };
    const customerGst = round2(baseValue * GST);
    return { collected: round2(baseValue + customerGst), customerGst };
}

type AgentDeductions = { commission: number; commissionGst: number; tcs: number; tds: number };

/**
 * Fits a GST studio's deductions into what was collected: TDS and TCS stay (each capped at what is left), and the rest
 * is split into commission and 18% GST on it, to the paisa, so the deductions add up exactly to `collected`.
 */
function capAgentDeductions(collected: number, deductions: AgentDeductions): AgentDeductions {
    const collectedPaise = toPaise(collected);
    const totalPaise = toPaise(deductions.commission) + toPaise(deductions.commissionGst) + toPaise(deductions.tcs) + toPaise(deductions.tds);
    if (totalPaise <= collectedPaise) return deductions;
    const tdsPaise = Math.min(toPaise(deductions.tds), collectedPaise);
    const tcsPaise = Math.min(toPaise(deductions.tcs), collectedPaise - tdsPaise);
    const forCommission = collectedPaise - tdsPaise - tcsPaise;
    const gstPaise = Math.round((forCommission * GST) / (1 + GST));
    return { commission: (forCommission - gstPaise) / 100, commissionGst: gstPaise / 100, tcs: tcsPaise / 100, tds: tdsPaise / 100 };
}

export function computePayoutBreakdown(input: PayoutBreakdownInput): PayoutBreakdown {
    const notes: string[] = [];
    const BV = round2(Math.max(0, input.baseValue || 0));
    const commissionPct = input.commissionPct ?? DEFAULT_COMMISSION_PCT;
    const fyGross = Math.max(0, input.fyGrossSoFar || 0);
    const gstin = input.studioGstin?.trim().toUpperCase() || null;
    const model = payoutModelFor(gstin, input.nonGstModel);
    const placeOfSupply = input.propertyStateCode?.trim() || null;

    // GST type. Place of supply is always the property's state, never the customer's.
    const supplierState = model === "A_AGENT" ? gstin!.slice(0, 2) : CONTCAVE_STATE_CODE;
    const taxKind: GstTaxKind = model === "C_PASSTHROUGH"
        ? "NONE"
        : supplierState === placeOfSupply ? "CGST_SGST" : "IGST";
    if (!placeOfSupply) notes.push("Property state code is missing, so the GST type assumes inter-state (IGST).");

    let commissionBase = round2(input.commissionBase ?? BV);
    let commission = round2(commissionBase * commissionPct);
    let commissionGst = round2(commission * GST);

    const pan = model === "A_AGENT" ? panFromGstin(gstin) : normalizePan(input.studioPan);
    const entityType = panEntityType(pan);

    let tcs = 0;
    let tds = 0;
    let tdsRate = 0;
    let tdsSection = "";
    let tdsBase = 0;
    let tdsCatchUp = 0;
    let studioAmount: number | null = null;
    let collected: number;
    let customerGst: number;
    let payout: number;
    let contcaveKeeps: number;
    let gstWeRemit: number;
    let blockedReason: string | null = null;

    if (model === "A_AGENT") {
        tcs = round2(BV * ECOM_TCS_RATE);
        tdsSection = ECOM_TDS_SECTION;
        const ecomTds = ecommerceTds({ value: BV, pan, noPanRate: ECOM_TDS_RATE, fyGross, fyUntaxed: input.fyUntaxedSoFar });
        tdsRate = ecomTds.rate;
        tds = ecomTds.tds;
        notes.push(...ecomTds.notes);
        if (!entityType) notes.push("Couldn't read the PAN from the GSTIN; TDS applied at 0.1% without the individual threshold.");

        ({ collected, customerGst } = customerAmounts(BV, input.collected));
        if (input.capAtCollected) {
            const uncapped = commission;
            ({ commission, commissionGst, tcs, tds } = capAgentDeductions(collected, { commission, commissionGst, tcs, tds }));
            if (commission !== uncapped && commissionPct > 0) commissionBase = round2(commission / commissionPct);
        }
        const settled = withTdsCatchUp(round2(collected - commission - commissionGst - tcs - tds), ecomTds, tds);
        ({ payout, tds, tdsBase, tdsCatchUp } = settled);
        notes.push(...settled.notes);
        contcaveKeeps = commission;
        gstWeRemit = commissionGst;
        notes.push("Commission GST, TCS and TDS are passed through to the government, not kept.");
    } else if (model === "B_PRINCIPAL") {
        ({ collected, customerGst } = customerAmounts(BV, input.collected));
        const studioBase = input.customStudioPrice && input.customStudioPrice > 0 ? input.customStudioPrice : BV;
        studioAmount = round2(studioBase * (1 - commissionPct));

        tdsSection = "194C (contract)";
        const overThreshold = fyGross + BV > CONTRACT_TDS_ANNUAL_THRESHOLD || studioAmount > CONTRACT_TDS_SINGLE_THRESHOLD;
        if (!overThreshold) {
            notes.push("No 194C TDS: below ₹30,000 for this payment and ₹1,00,000 for the FY.");
        } else if (input.studioHasNoPan) {
            tdsRate = NO_PAN_TDS_RATE;
            notes.push("Studio has no PAN: TDS at the statutory 20%.");
        } else if (entityType) {
            tdsRate = entityType === "P" || entityType === "H" ? 0.01 : 0.02;
        } else {
            tdsRate = 0.02;
            notes.push("PAN not on file: TDS assumed at 2%. Add the studio's PAN to get the right rate (1% for individuals/HUF).");
        }
        tds = round2(studioAmount * tdsRate);
        tdsBase = tds > 0 ? studioAmount : 0;

        payout = round2(studioAmount - tds);
        contcaveKeeps = round2(BV - studioAmount);
        gstWeRemit = customerGst;
        notes.push("We supply the customer and remit the 18% GST; the studio's share is our purchase cost.");
    } else {
        customerGst = 0;
        collected = BV;
        // The studio bills the full booking value; our commission is a separate supply to the
        // studio. This what-if deducts no TDS and shows what each section would take.
        tdsSection = "Not applied";
        const as194c = round2(BV * (entityType === "P" || entityType === "H" ? 0.01 : 0.02));
        const asEcom = round2(BV * ECOM_TDS_RATE);
        notes.push(`No TDS applied. On ₹${BV.toLocaleString("en-IN")}: 194C would be ₹${as194c.toLocaleString("en-IN")}, e-commerce TDS 0.1% would be ₹${asEcom.toLocaleString("en-IN")}.`);
        payout = round2(BV - commission - commissionGst);
        contcaveKeeps = commission;
        gstWeRemit = commissionGst;
        blockedReason = PASSTHROUGH_BLOCKED_REASON;
    }

    return {
        model,
        taxKind,
        supplierStateCode: supplierState,
        placeOfSupplyStateCode: placeOfSupply,
        baseValue: BV,
        commissionPct,
        commissionBase,
        collected,
        customerGst,
        commission,
        commissionGst,
        tcs,
        tds,
        tdsRate,
        tdsSection,
        tdsBase,
        tdsCatchUp,
        studioAmount,
        payout,
        contcaveKeeps,
        gstWeRemit,
        panEntityType: entityType,
        notes,
        blockedReason,
    };
}

/**
 * V2 non-GST studio: ContCave is the seller and buys the studio's share, the kept value less commission on
 * `commissionBase`. E-commerce TDS is taken on that share, at 5% when the studio has given no PAN.
 */
export function principalBreakdown(input: {
    baseValue: number;
    collected: number;
    commissionBase: number;
    commissionPct: number;
    propertyStateCode: string | null;
    pan: string | null;
    /** The studio's shares earlier in the FY, and the part of them that has borne no TDS. */
    fyGrossSoFar?: number;
    fyUntaxedSoFar?: number;
}): PayoutBreakdown {
    const baseValue = round2(input.baseValue);
    const commissionBase = round2(input.commissionBase);
    const placeOfSupply = input.propertyStateCode?.trim() || null;
    const { collected, customerGst } = customerAmounts(baseValue, input.collected);
    const studioAmount = Math.max(0, round2(baseValue - commissionBase * input.commissionPct));
    const pan = normalizePan(input.pan);
    const ecomTds = ecommerceTds({ value: studioAmount, pan, noPanRate: ECOM_TDS_NO_PAN_RATE, fyGross: Math.max(0, input.fyGrossSoFar ?? 0), fyUntaxed: input.fyUntaxedSoFar });
    const settled = withTdsCatchUp(round2(studioAmount - ecomTds.tds), ecomTds, ecomTds.tds);
    return {
        model: "B_PRINCIPAL",
        taxKind: CONTCAVE_STATE_CODE === placeOfSupply ? "CGST_SGST" : "IGST",
        supplierStateCode: CONTCAVE_STATE_CODE,
        placeOfSupplyStateCode: placeOfSupply,
        baseValue,
        commissionPct: input.commissionPct,
        commissionBase,
        collected,
        customerGst,
        commission: round2(baseValue - studioAmount),
        commissionGst: 0,
        tcs: 0,
        tds: settled.tds,
        tdsRate: ecomTds.rate,
        tdsSection: ECOM_TDS_SECTION,
        tdsBase: settled.tdsBase,
        tdsCatchUp: settled.tdsCatchUp,
        studioAmount,
        payout: settled.payout,
        contcaveKeeps: round2(baseValue - studioAmount),
        gstWeRemit: customerGst,
        panEntityType: panEntityType(pan),
        notes: [
            "ContCave supplies the customer and remits the 18% GST; the studio's share is its purchase cost.",
            ...(pan ? [] : ["The studio has given no PAN: TDS at 5%."]),
            ...ecomTds.notes,
            ...settled.notes,
        ],
        blockedReason: null,
    };
}

/** A V2 non-GST payout that took the higher TDS because no PAN was on file; one given before the payout goes out lowers it. */
export const tookNoPanTds = (b: PayoutBreakdown | null) => b?.model === "B_PRINCIPAL" && b.tdsRate === ECOM_TDS_NO_PAN_RATE;

const PAYOUT_MODELS = new Set<string>(Object.keys(PAYOUT_MODEL_LABELS));
const BREAKDOWN_AMOUNTS = ["baseValue", "commissionPct", "collected", "customerGst", "commission", "commissionGst", "tcs", "tds", "tdsRate", "payout"] as const;

/** A breakdown stored as JSON (transaction metadata or pricing snapshot), or null when it isn't one. */
export function readPayoutBreakdown(value: unknown): PayoutBreakdown | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (typeof record.model !== "string" || !PAYOUT_MODELS.has(record.model)) return null;
    if (!BREAKDOWN_AMOUNTS.every((key) => typeof record[key] === "number")) return null;
    return {
        ...record,
        tdsBase: record.tdsBase ?? (Number(record.tds) > 0 ? record.studioAmount ?? record.baseValue : 0),
        tdsCatchUp: record.tdsCatchUp ?? 0,
        notes: Array.isArray(record.notes) ? record.notes : [],
    } as PayoutBreakdown;
}

/** The breakdown stored on a transaction's metadata, if any. */
export function transactionPayoutBreakdown(metadata: unknown): PayoutBreakdown | null {
    return metadata && typeof metadata === "object" && !Array.isArray(metadata)
        ? readPayoutBreakdown((metadata as { payoutBreakdown?: unknown }).payoutBreakdown)
        : null;
}

function commissionLabel(b: PayoutBreakdown) {
    const label = `Commission ${Number((b.commissionPct * 100).toFixed(2))}%`;
    return b.commissionBase && b.commissionBase !== b.baseValue ? `${label} of Rs. ${b.commissionBase.toFixed(2)}` : label;
}

type StatementLine = { label: string; amount: number };

const tdsLines = (b: PayoutBreakdown): StatementLine[] => [
    { label: b.tds > 0 ? `TDS ${Number((b.tdsRate * 100).toFixed(2))}%` : "TDS", amount: -round2(b.tds - b.tdsCatchUp) },
    ...(b.tdsCatchUp > 0 ? [{ label: TDS_CATCH_UP_LABEL, amount: -b.tdsCatchUp }] : []),
];

/**
 * The lines an owner sees for a payout, signed as they affect it. A GST studio is paid the collected amount less
 * commission, GST on it, TCS and TDS; a non-GST studio (model B) its share of the booking value less TDS, since
 * ContCave is the seller and pays the customer's GST.
 */
export function payoutStatementLines(b: PayoutBreakdown): StatementLine[] {
    const bookingValue = { label: "Booking value", amount: b.baseValue };
    if (b.model === "B_PRINCIPAL") {
        return [bookingValue, { label: "ContCave share", amount: round2((b.studioAmount ?? b.payout + b.tds) - b.baseValue) }, ...tdsLines(b)];
    }
    return [
        bookingValue,
        { label: "GST 18%", amount: b.customerGst },
        { label: commissionLabel(b), amount: -b.commission },
        { label: "GST on commission", amount: -b.commissionGst },
        { label: "TCS 0.5%", amount: -b.tcs },
        ...tdsLines(b),
    ];
}

/** One line for messages that can't hold a table (WhatsApp template parameters allow no line breaks). */
export function payoutSummaryText(b: PayoutBreakdown): string {
    const rs = (amount: number) => `Rs. ${Math.abs(amount).toFixed(2)}`;
    const lines = payoutStatementLines(b);
    const paidIn = b.model === "B_PRINCIPAL" ? 1 : 2;
    const [booking, ...gst] = lines.slice(0, paidIn);
    const less = lines.slice(paidIn).map((line) => `${line.label} ${rs(line.amount)}`).join(", ");
    return `${rs(b.payout)} (${booking.label.toLowerCase()} ${rs(booking.amount)}${gst.map((line) => ` + ${line.label} ${rs(line.amount)}`).join("")}, less ${less})`;
}
