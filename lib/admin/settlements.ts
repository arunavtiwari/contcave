import { metadataObject } from "@/lib/db/json";
import { roundMoney } from "@/lib/money";
import { type PayoutBreakdown, payoutStatementLines, transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { ownerShareOf } from "@/lib/payout/commission";
import { amountBeforeGst } from "@/lib/pricing";

type StatementLine = { label: string; amount: number };

export type PayoutSource = {
    id: string;
    amount: number;
    baseAmountBeforeGst: number | null;
    payoutAmountToOwner: number | null;
    payoutPercentToOwner: number | null;
    payoutDoneAt: Date | null;
    payoutDueAt: Date | null;
    cfOrderId: string | null;
    metadata: unknown;
    bookingId: string;
    bookingDate: Date | null;
    studioName: string;
    ownerId: string;
    ownerName: string;
};

export type PayoutStatement = {
    transactionId: string;
    bookingId: string;
    bookingDate: string | null;
    studioName: string;
    ownerId: string;
    ownerName: string;
    paidAt: string | null;
    dueAt: string | null;
    reference: string;
    /** A legacy offline booking: the studio was paid outside ContCave, so the lines are its recorded breakdown, not a ContCave payout. */
    settledOutside: boolean;
    bookingValue: number;
    gst: number;
    commission: number;
    commissionGst: number;
    tcs: number;
    tds: number;
    recovery: number;
    /** Booking value and GST, then every deduction, each signed as it moves the payout. */
    lines: StatementLine[];
    netPaid: number;
};

export const SETTLED_OUTSIDE_LABEL = "Settled outside ContCave";

/** The commission credit added to a payout (a credit note lowered commission already deducted), as the payout recorded it. */
function commissionCredit(metadata: unknown) {
    const line = metadataObject(metadataObject(metadata).commissionCreditLine);
    return typeof line.amount === "number" ? roundMoney(line.amount) : 0;
}

function recoveredAmount(metadata: unknown) {
    const deductions = metadataObject(metadata).recoveryDeductions;
    if (!Array.isArray(deductions)) return 0;
    return roundMoney(deductions.reduce((sum: number, deduction) => sum + (Number(metadataObject(deduction).amount) || 0), 0));
}

/**
 * Legacy offline bookings record the payout as 0 and done at creation so the automatic split never pays them; the studio
 * is paid outside ContCave and the stored breakdown is the record of what it was owed.
 */
const settledOutsideContCave = (source: Pick<PayoutSource, "metadata" | "payoutAmountToOwner">) =>
    metadataObject(source.metadata).offline === true && source.payoutAmountToOwner === 0;

/** The bank reference of a payout: the one recorded when it was marked paid by hand, else the Cashfree split's order. */
export function payoutReference(source: Pick<PayoutSource, "metadata" | "cfOrderId" | "payoutAmountToOwner">) {
    if (settledOutsideContCave(source)) return SETTLED_OUTSIDE_LABEL;
    const manual = metadataObject(metadataObject(source.metadata).manualPayout);
    if (typeof manual.reference === "string" && manual.reference.trim()) return manual.reference.trim();
    if (source.cfOrderId) return `Cashfree split, order ${source.cfOrderId}`;
    return typeof manual.paidAt === "string" ? "Paid manually" : "";
}

/**
 * A breakdown's statement lines. A GST studio (models A and C) is paid the collected amount less commission, GST on it,
 * TCS and TDS; a non-GST studio (model B) is paid its share of the booking value less TDS, since ContCave is the seller
 * and keeps the customer's GST.
 */
function breakdownLines(breakdown: PayoutBreakdown): StatementLine[] {
    if (breakdown.model !== "B_PRINCIPAL") return payoutStatementLines(breakdown);
    const studioAmount = breakdown.studioAmount ?? breakdown.payout + breakdown.tds;
    return [
        { label: "Booking value", amount: breakdown.baseValue },
        { label: "ContCave share", amount: roundMoney(studioAmount - breakdown.baseValue) },
        { label: breakdown.tds > 0 ? `TDS ${Number((breakdown.tdsRate * 100).toFixed(2))}%` : "TDS", amount: -breakdown.tds },
    ];
}

const isPrincipal = (breakdown: PayoutBreakdown | null) => breakdown?.model === "B_PRINCIPAL";

/**
 * One payout's settlement statement (plan 11.1): booking value and GST, every deduction (commission, GST on commission,
 * TCS, TDS from the stored breakdown; ContCave's share for payouts without one), any commission credit and any rebooking-cost recovery.
 * A legacy offline booking shows its breakdown as settled outside ContCave, with no balancing line.
 */
export function payoutStatement(source: PayoutSource): PayoutStatement {
    const breakdown = transactionPayoutBreakdown(source.metadata);
    const settledOutside = Boolean(breakdown) && settledOutsideContCave(source);
    const recovery = recoveredAmount(source.metadata);
    const credit = commissionCredit(source.metadata);
    const payout = settledOutside ? breakdown!.payout : source.payoutAmountToOwner ?? breakdown?.payout ?? ownerShareOf(source);

    const base = breakdown
        ? breakdownLines(breakdown)
        : (() => {
              const bookingValue = roundMoney(source.baseAmountBeforeGst ?? amountBeforeGst(source.amount));
              const gst = roundMoney(source.amount - bookingValue);
              return [
                  { label: "Booking value", amount: bookingValue },
                  { label: "GST 18%", amount: gst },
                  { label: "ContCave share", amount: roundMoney(payout - bookingValue - gst) },
              ];
          })();
    const adjustment = breakdown && !settledOutside ? roundMoney(payout - breakdown.payout) : 0;
    const lines = [
        ...base,
        ...(adjustment !== 0 ? [{ label: "Adjustment to the recorded payout", amount: adjustment }] : []),
        ...(credit > 0 ? [{ label: "Commission credit", amount: credit }] : []),
        ...(recovery > 0 ? [{ label: "Recovery", amount: -recovery }] : []),
    ];
    const principal = isPrincipal(breakdown);

    return {
        transactionId: source.id,
        bookingId: source.bookingId,
        bookingDate: source.bookingDate?.toISOString() ?? null,
        studioName: source.studioName,
        ownerId: source.ownerId,
        ownerName: source.ownerName,
        paidAt: source.payoutDoneAt?.toISOString() ?? null,
        dueAt: source.payoutDueAt?.toISOString() ?? null,
        reference: payoutReference(source),
        settledOutside,
        bookingValue: base[0].amount,
        gst: principal ? 0 : base[1].amount,
        commission: principal ? -base[1].amount : breakdown?.commission ?? 0,
        commissionGst: principal ? 0 : breakdown?.commissionGst ?? 0,
        tcs: breakdown?.tcs ?? 0,
        tds: breakdown?.tds ?? 0,
        recovery,
        lines,
        netPaid: roundMoney(payout + credit - recovery),
    };
}

export type CommissionInvoiceRef = { id: string; number: string; taxableValue: number; gstAmount: number; total: number };

export type MonthlyStatement = {
    ownerId: string;
    ownerName: string;
    payouts: PayoutStatement[];
    bookingValue: number;
    gst: number;
    commission: number;
    commissionGst: number;
    tcs: number;
    tds: number;
    recovery: number;
    netPaid: number;
    /** Every commission invoice (and commission credit note, negative) issued to the owner in the month. */
    commissionInvoices: CommissionInvoiceRef[];
    /** Net commission (before GST) on those documents less the commission deducted from this month's payouts. */
    commissionDifference: number | null;
};

const sum = <T>(items: T[], value: (item: T) => number) => roundMoney(items.reduce((total, item) => total + value(item), 0));

/** An owner's month: every ContCave payout made in it added up, tied to that month's commission invoices when there are any. */
export function monthlyStatement(owner: { ownerId: string; ownerName: string }, payouts: PayoutStatement[], commissionInvoices: CommissionInvoiceRef[]): MonthlyStatement {
    const paid = payouts.filter((payout) => !payout.settledOutside);
    const commission = sum(paid, (payout) => payout.commission);
    return {
        ...owner,
        payouts: paid,
        bookingValue: sum(paid, (payout) => payout.bookingValue),
        gst: sum(paid, (payout) => payout.gst),
        commission,
        commissionGst: sum(paid, (payout) => payout.commissionGst),
        tcs: sum(paid, (payout) => payout.tcs),
        tds: sum(paid, (payout) => payout.tds),
        recovery: sum(paid, (payout) => payout.recovery),
        netPaid: sum(paid, (payout) => payout.netPaid),
        commissionInvoices,
        commissionDifference: commissionInvoices.length ? roundMoney(sum(commissionInvoices, (invoice) => invoice.taxableValue) - commission) : null,
    };
}
