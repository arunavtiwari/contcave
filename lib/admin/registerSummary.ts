import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";
import { exclusiveTaxBreakup } from "@/lib/invoice/exclusiveTaxBreakup";
import { taxHeadFor } from "@/lib/invoice/taxHead";
import { roundMoney } from "@/lib/money";

export type RegisterRow = {
    documentNumber: string;
    date: string;
    type: string;
    sellerGstin: string;
    seller: string;
    bookingId: string;
    party: string;
    partyGstin: string;
    placeOfSupply: string;
    taxableValue: number | "";
    cgst: number | "";
    sgst: number | "";
    utgst: number | "";
    igst: number | "";
    total: number;
    reversalPending: "Yes" | "";
    reversalRecordedOn: string;
    customerReversedOn: string;
};

/** How GSTR-1 reads a document: a tax invoice, a credit note that reduces tax, or anything outside its supply tables (vouchers, bills of supply, financial credit notes). */
export type Gstr1Kind = "invoice" | "creditNote" | "other";

/** A document as the register reads it: V2 documents carry their stored seller, place of supply and tax; legacy ones a derived seller. */
export type RegisterDocument = {
    number: string;
    date: string;
    type: string;
    gstr1: Gstr1Kind;
    seller: { name: string; gstin: string; stateCode: string | null };
    placeOfSupplyStateCode: string | null;
    bookingId: string;
    party: { name: string; gstin: string };
    /** Issued by the party, ContCave, because the seller has no GST: outside GSTR-1. */
    reverseCharge: boolean;
    tax: { taxable: number; cgst: number; sgst: number; igst: number } | null;
    total: number;
    /** Money returned to the customer (credit notes, refund vouchers): shown negative. */
    negative: boolean;
    reversalPending: boolean;
    /** Credit notes to a business customer: when Finance recorded its input-credit reversal (the GSTR-1 month), and the date the customer gave. */
    reversalRecordedOn: string;
    customerReversedOn: string;
};

type StoredTaxFields = { taxableValue: number | null; amount: number; cgstAmount: number | null; sgstAmount: number | null; igstAmount: number | null };

export const storedTax = (document: StoredTaxFields) => ({
    taxable: document.taxableValue ?? document.amount,
    cgst: document.cgstAmount ?? 0,
    sgst: document.sgstAmount ?? 0,
    igst: document.igstAmount ?? 0,
});

/** An invoice's tax as stored on it: V2 documents (stored seller) always have it; a legacy one only when it kept its CGST, SGST or IGST. */
export function invoiceStoredTax(invoice: StoredTaxFields & { sellerGstin: string | null; sellerLegalName: string | null }) {
    const stored = Boolean(invoice.sellerGstin && invoice.sellerLegalName) || [invoice.cgstAmount, invoice.sgstAmount, invoice.igstAmount].some((amount) => amount != null);
    return stored ? storedTax(invoice) : null;
}

const stateLabel = (code: string | null) => (code && isValidGstStateCode(code) ? gstStateLabel(code) : code ?? "");

const signed = (value: number, negative: boolean) => roundMoney(negative ? -Math.abs(value) : value);

/** SGST is reported as UTGST when the supply is intra-state in a Union Territory without a legislature. */
function stateTaxColumn(document: RegisterDocument): "sgst" | "utgst" {
    const { stateCode } = document.seller;
    const pos = document.placeOfSupplyStateCode;
    return stateCode && pos && taxHeadFor(stateCode, pos) === "CGST_UTGST" ? "utgst" : "sgst";
}

export function registerRow(document: RegisterDocument): RegisterRow {
    const { tax, negative } = document;
    const stateColumn = stateTaxColumn(document);
    const stateTax = tax ? signed(tax.sgst, negative) : "";
    return {
        documentNumber: document.number,
        date: document.date,
        type: document.type,
        sellerGstin: document.seller.gstin,
        seller: document.seller.name,
        bookingId: document.bookingId,
        party: document.party.name,
        partyGstin: document.party.gstin,
        placeOfSupply: stateLabel(document.placeOfSupplyStateCode),
        taxableValue: tax ? signed(tax.taxable, negative) : "",
        cgst: tax ? signed(tax.cgst, negative) : "",
        sgst: stateColumn === "sgst" ? stateTax : tax ? 0 : "",
        utgst: stateColumn === "utgst" ? stateTax : tax ? 0 : "",
        igst: tax ? signed(tax.igst, negative) : "",
        total: signed(document.total, negative),
        reversalPending: document.reversalPending ? "Yes" : "",
        reversalRecordedOn: document.reversalRecordedOn,
        customerReversedOn: document.customerReversedOn,
    };
}

export const REGISTER_HEADERS: Array<[keyof RegisterRow, string]> = [
    ["documentNumber", "Document number"],
    ["date", "Date"],
    ["type", "Type"],
    ["sellerGstin", "Seller GSTIN"],
    ["seller", "Seller"],
    ["bookingId", "Booking"],
    ["party", "Customer or owner"],
    ["partyGstin", "Customer GSTIN"],
    ["placeOfSupply", "Place of supply"],
    ["taxableValue", "Taxable value"],
    ["cgst", "CGST"],
    ["sgst", "SGST"],
    ["utgst", "UTGST"],
    ["igst", "IGST"],
    ["total", "Total"],
    ["reversalPending", "Recipient reversal pending"],
    ["reversalRecordedOn", "Reversal recorded on"],
    ["customerReversedOn", "Customer reversed on"],
];

export type AdvanceDocument = {
    transactionId: string;
    issuedAt: Date;
    sellerGstin: string;
    placeOfSupplyStateCode: string;
    taxable: number;
    tax: number;
};

export type AdvanceRow = { table: "11A" | "11A refund" | "11B"; sellerGstin: string; placeOfSupply: string; taxable: number; tax: number };

const remainder = (receipt: AdvanceDocument, refunds: AdvanceDocument[]): AdvanceDocument => ({
    ...receipt,
    taxable: Math.max(0, roundMoney(receipt.taxable - refunds.reduce((total, refund) => total + refund.taxable, 0))),
    tax: Math.max(0, roundMoney(receipt.tax - refunds.reduce((total, refund) => total + refund.tax, 0))),
});

/**
 * GSTR-1 table 11, each advance net of its own refunds. 11A: advances received in the month and not
 * invoiced by its end, less their refunds. 11A refund: refunds in the month of advances reported in an earlier month,
 * reducing that 11A. 11B: advances received in earlier months and invoiced in this month, less every refund of them.
 * Advances received and invoiced in the same month are reported on the invoice only. `refunds` holds every refund of
 * these advances up to the month's end.
 */
export function advanceSummary(params: {
    period: { start: Date; end: Date };
    receipts: AdvanceDocument[];
    refunds: AdvanceDocument[];
    invoicedAt: Map<string, Date>;
}): AdvanceRow[] {
    const { start, end } = params.period;
    const within = (date: Date) => date.getTime() >= start.getTime() && date.getTime() <= end.getTime();
    const refundsOf = new Map<string, AdvanceDocument[]>();
    for (const refund of params.refunds) {
        if (refund.issuedAt.getTime() > end.getTime()) continue;
        refundsOf.set(refund.transactionId, [...(refundsOf.get(refund.transactionId) ?? []), refund]);
    }
    const rows = new Map<string, AdvanceRow>();
    const add = (table: AdvanceRow["table"], document: AdvanceDocument, sign: 1 | -1) => {
        if (document.taxable === 0 && document.tax === 0) return;
        const key = `${table}|${document.sellerGstin}|${document.placeOfSupplyStateCode}`;
        const row = rows.get(key) ?? { table, sellerGstin: document.sellerGstin, placeOfSupply: stateLabel(document.placeOfSupplyStateCode), taxable: 0, tax: 0 };
        row.taxable = roundMoney(row.taxable + sign * document.taxable);
        row.tax = roundMoney(row.tax + sign * document.tax);
        rows.set(key, row);
    };

    for (const receipt of params.receipts) {
        if (receipt.issuedAt.getTime() > end.getTime()) continue;
        const refunds = refundsOf.get(receipt.transactionId) ?? [];
        const invoiced = params.invoicedAt.get(receipt.transactionId);
        if (within(receipt.issuedAt)) {
            if (!invoiced || invoiced.getTime() > end.getTime()) add("11A", remainder(receipt, refunds), 1);
            continue;
        }
        if (invoiced && invoiced.getTime() < start.getTime()) continue;
        for (const refund of refunds) if (within(refund.issuedAt)) add("11A refund", refund, -1);
        if (invoiced && within(invoiced)) add("11B", remainder(receipt, refunds), 1);
    }
    return [...rows.values()].sort((a, b) => a.table.localeCompare(b.table) || a.sellerGstin.localeCompare(b.sellerGstin) || a.placeOfSupply.localeCompare(b.placeOfSupply));
}

/** What a studio without GST was paid or invoiced for one payment on a date; a credit takes a self-invoice down. */
export type ReverseChargeEntry = { transactionId: string; stateCode: string; kind: "payout" | "selfInvoice" | "credit"; at: Date; amount: number };

/** A payment's share due under reverse charge by a date: the larger of what was paid and what was self-invoiced, since whichever came first set the tax date, less credits. */
function reverseChargeShare(entries: ReverseChargeEntry[], by: (at: Date) => boolean) {
    const sum = (kind: ReverseChargeEntry["kind"]) => entries.filter((entry) => entry.kind === kind && by(entry.at)).reduce((total, entry) => total + entry.amount, 0);
    return Math.max(sum("payout"), sum("selfInvoice")) - sum("credit");
}

/** GSTR-3B table 3.1(d): the shares whose reverse charge falls due in the month, per studio state, with the GSTIN it is paid under (blank when ContCave has none there). `entries` holds everything on the month's payments up to its end. */
export function reverseChargeDue(entries: ReverseChargeEntry[], period: { start: Date; end: Date }, gstinIn: (stateCode: string) => string | null) {
    const byPayment = Map.groupBy(entries, (entry) => entry.transactionId);
    const taxable = new Map<string, number>();
    for (const own of byPayment.values()) {
        const due = reverseChargeShare(own, (at) => at <= period.end) - reverseChargeShare(own, (at) => at < period.start);
        taxable.set(own[0].stateCode, roundMoney((taxable.get(own[0].stateCode) ?? 0) + due));
    }
    return [...taxable]
        .filter(([, amount]) => amount !== 0)
        .map(([stateCode, amount]) => {
            const tax = exclusiveTaxBreakup(amount, true);
            return { state: stateLabel(stateCode), contcaveGstin: gstinIn(stateCode) ?? "", taxable: amount, cgst: tax.cgstAmount, sgstUtgst: tax.sgstAmount };
        })
        .sort((a, b) => a.state.localeCompare(b.state));
}

/** A supplier's TCS and TDS line: `taxable` is its net taxable supplies for GSTR-8, `gross` what its TDS is worked out on (booking value, or a non-GST studio's share), `catchUp` the earlier bookings of the year its TDS also covers. */
export type SupplierDeduction = { supplierGstin: string; supplierStateCode: string; pan: string; supplierName: string; taxable: number; tcs: number; gross: number; catchUp: number; tds: number };

type SupplierRef = Pick<SupplierDeduction, "supplierGstin" | "supplierStateCode" | "pan" | "supplierName">;

/** The TCS rate a payout breakdown applied (TCS over its taxable value). */
const tcsRate = (breakdown: { baseValue: number; tcs: number }) => (breakdown.baseValue > 0 ? breakdown.tcs / breakdown.baseValue : 0);

/**
 * A V2 GST-studio payment in its supply month. Refunds before the payout are already in its breakdown (or leave nothing
 * kept), so TCS and TDS follow what is kept now; credit notes issued after the supply month are added back here because
 * GSTR-8 nets them in the month they are issued (`supplierReturn`).
 */
export function supplierSupply(payment: SupplierRef & {
    breakdown: { baseValue: number; studioAmount: number | null; tcs: number; tds: number; tdsBase: number };
    kept: boolean;
    laterReturns: number;
}): SupplierDeduction {
    const { breakdown, kept, laterReturns, ...supplier } = payment;
    const taxable = roundMoney((kept ? breakdown.baseValue : 0) + laterReturns);
    const gross = breakdown.studioAmount ?? breakdown.baseValue;
    return { ...supplier, taxable, tcs: roundMoney(taxable * tcsRate(breakdown)), gross: kept ? gross : 0, catchUp: kept ? Math.max(0, roundMoney(breakdown.tdsBase - gross)) : 0, tds: kept ? breakdown.tds : 0 };
}

/** A credit note issued after its supply month: negative taxable value and TCS in the month it is issued; TDS stays as deducted. */
export function supplierReturn(supplier: SupplierRef, creditNoteTaxable: number, breakdown: { baseValue: number; tcs: number }): SupplierDeduction {
    const taxable = roundMoney(-Math.abs(creditNoteTaxable));
    return { ...supplier, taxable, tcs: roundMoney(taxable * tcsRate(breakdown)), gross: 0, catchUp: 0, tds: 0 };
}

/** GSTR-8: TCS collected per state of the supplier's GSTIN, with each supplier's net taxable supplies and ContCave's TCS GSTIN for that state. */
export function tcsByState(rows: SupplierDeduction[], tcsGstins: Record<string, string> = {}) {
    const grouped = new Map<string, { state: string; tcsGstin: string; supplierGstin: string; supplier: string; taxable: number; tcs: number }>();
    for (const row of rows) {
        if (row.taxable === 0 && row.tcs === 0) continue;
        const key = `${row.supplierStateCode}|${row.supplierGstin}`;
        const entry = grouped.get(key) ?? { state: stateLabel(row.supplierStateCode), tcsGstin: tcsGstins[row.supplierStateCode] ?? "", supplierGstin: row.supplierGstin, supplier: row.supplierName, taxable: 0, tcs: 0 };
        entry.taxable = roundMoney(entry.taxable + row.taxable);
        entry.tcs = roundMoney(entry.tcs + row.tcs);
        grouped.set(key, entry);
    }
    return [...grouped.values()].sort((a, b) => a.state.localeCompare(b.state) || a.supplierGstin.localeCompare(b.supplierGstin));
}

/** Income-tax TDS deducted per owner PAN; `owed` is what each PAN still owes for the year once it is past the ₹5 lakh limit. */
export function tdsByPan(rows: SupplierDeduction[], owed: Map<string, number> = new Map()) {
    const grouped = new Map<string, { pan: string; owner: string; gross: number; catchUp: number; tds: number; owed: number }>();
    for (const row of rows) {
        if (row.gross === 0 && row.tds === 0) continue;
        const key = row.pan || `No PAN|${row.supplierName}`;
        const entry = grouped.get(key) ?? { pan: row.pan || "No PAN", owner: row.supplierName, gross: 0, catchUp: 0, tds: 0, owed: owed.get(key) ?? 0 };
        entry.gross = roundMoney(entry.gross + row.gross);
        entry.catchUp = roundMoney(entry.catchUp + row.catchUp);
        entry.tds = roundMoney(entry.tds + row.tds);
        grouped.set(key, entry);
    }
    return [...grouped.values()].sort((a, b) => a.pan.localeCompare(b.pan) || a.owner.localeCompare(b.owner));
}

const taxOf = (tax: NonNullable<RegisterDocument["tax"]>) => roundMoney(tax.cgst + tax.sgst + tax.igst);

const rateOf = (tax: NonNullable<RegisterDocument["tax"]>) => (tax.taxable ? Math.round((taxOf(tax) / tax.taxable) * 100) : 0);

/** Documents a seller reports in GSTR-1's supply tables: tax invoices and credit notes with a seller GSTIN and stored tax. */
function gstr1Documents(documents: RegisterDocument[]) {
    return documents.flatMap((document) =>
        document.gstr1 !== "other" && document.seller.gstin && document.tax ? [{ ...document, tax: document.tax, sign: document.gstr1 === "creditNote" ? -1 : 1 }] : []
    );
}

type TaxColumns = { taxable: number; igst: number; cgst: number; sgstUtgst: number };

const signedTax = (tax: NonNullable<RegisterDocument["tax"]>, sign: number): TaxColumns => ({
    taxable: roundMoney(sign * tax.taxable),
    igst: roundMoney(sign * tax.igst),
    cgst: roundMoney(sign * tax.cgst),
    sgstUtgst: roundMoney(sign * tax.sgst),
});

function addTax<T extends TaxColumns>(row: T, tax: TaxColumns): T {
    row.taxable = roundMoney(row.taxable + tax.taxable);
    row.igst = roundMoney(row.igst + tax.igst);
    row.cgst = roundMoney(row.cgst + tax.cgst);
    row.sgstUtgst = roundMoney(row.sgstUtgst + tax.sgstUtgst);
    return row;
}

const bySellerThenNumber = (a: { sellerGstin: string; number: string }, b: { sellerGstin: string; number: string }) =>
    a.sellerGstin.localeCompare(b.sellerGstin) || a.number.localeCompare(b.number);

/** GSTR-1 table 4 (B2B) and table 9B (credit notes to registered customers): one row per document with the customer's GSTIN. */
export function gstr1B2b(documents: RegisterDocument[]) {
    return gstr1Documents(documents)
        .filter((document) => document.party.gstin)
        .map((document) => ({
            table: document.gstr1 === "creditNote" ? "9B" : "4",
            sellerGstin: document.seller.gstin,
            customerGstin: document.party.gstin,
            customer: document.party.name,
            number: document.number,
            date: document.date,
            placeOfSupply: stateLabel(document.placeOfSupplyStateCode),
            rate: rateOf(document.tax),
            ...signedTax(document.tax, document.sign),
            reversalRecordedOn: document.reversalRecordedOn,
            customerReversedOn: document.customerReversedOn,
        }))
        .sort((a, b) => a.table.localeCompare(b.table) || bySellerThenNumber(a, b));
}

/**
 * Invoices and credit notes GSTR-1 would report but the register can't place: legacy documents with no stored CGST, SGST
 * or IGST, or no seller GSTIN. They are listed for a manual review instead of being reported at 0%.
 */
export function gstr1ManualReview(documents: RegisterDocument[]) {
    return documents
        .filter((document) => document.gstr1 !== "other" && (!document.tax || !document.seller.gstin))
        .map((document) => ({
            number: document.number,
            date: document.date,
            type: document.type,
            sellerGstin: document.seller.gstin,
            seller: document.seller.name,
            bookingId: document.bookingId,
            customer: document.party.name,
            customerGstin: document.party.gstin,
            total: signed(document.total, document.negative),
            reason: document.tax ? "No seller GSTIN" : "No tax stored on the document",
        }))
        .sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
}

/** GSTR-1 table 7 (B2C): supplies to unregistered customers net of their credit notes, per seller, place of supply and rate. */
export function gstr1B2c(documents: RegisterDocument[]) {
    const grouped = new Map<string, TaxColumns & { sellerGstin: string; placeOfSupply: string; rate: number }>();
    for (const document of gstr1Documents(documents)) {
        if (document.party.gstin) continue;
        const rate = rateOf(document.tax);
        const key = `${document.seller.gstin}|${document.placeOfSupplyStateCode}|${rate}`;
        const row = grouped.get(key) ?? { sellerGstin: document.seller.gstin, placeOfSupply: stateLabel(document.placeOfSupplyStateCode), rate, taxable: 0, igst: 0, cgst: 0, sgstUtgst: 0 };
        grouped.set(key, addTax(row, signedTax(document.tax, document.sign)));
    }
    return [...grouped.values()].sort((a, b) => a.sellerGstin.localeCompare(b.sellerGstin) || a.placeOfSupply.localeCompare(b.placeOfSupply) || a.rate - b.rate);
}

/**
 * GSTR-1 table 14: a studio's supplies through ContCave as the e-commerce operator collecting TCS, net of credit notes,
 * against ContCave's TCS GSTIN for the studio's state (blank until it is set in Finance).
 */
export function gstr1EcoSupplies(documents: RegisterDocument[], operatorGstin: string, tcsGstins: Record<string, string>) {
    const grouped = new Map<string, TaxColumns & { ecoGstin: string; sellerGstin: string; seller: string }>();
    for (const document of gstr1Documents(documents)) {
        if (document.seller.gstin === operatorGstin) continue;
        const stateCode = document.seller.stateCode ?? document.seller.gstin.slice(0, 2);
        const row = grouped.get(document.seller.gstin) ?? { ecoGstin: tcsGstins[stateCode] ?? "", sellerGstin: document.seller.gstin, seller: document.seller.name, taxable: 0, igst: 0, cgst: 0, sgstUtgst: 0 };
        grouped.set(document.seller.gstin, addTax(row, signedTax(document.tax, document.sign)));
    }
    return [...grouped.values()].sort((a, b) => a.sellerGstin.localeCompare(b.sellerGstin));
}
