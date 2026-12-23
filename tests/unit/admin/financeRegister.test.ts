import { describe, expect, it } from "vitest";

import {
    advanceSummary,
    gstr1B2b,
    gstr1B2c,
    gstr1EcoSupplies,
    gstr1ManualReview,
    invoiceStoredTax,
    type RegisterDocument,
    registerRow,
    reverseChargeDue,
    type ReverseChargeEntry,
    supplierReturn,
    supplierSupply,
    tcsByState,
    tdsByPan,
} from "@/lib/admin/registerSummary";

const document = (overrides: Partial<RegisterDocument> = {}): RegisterDocument => ({
    number: "ST01-2627-001",
    date: "2026-11-30",
    type: "Studio tax invoice",
    gstr1: "invoice",
    seller: { name: "QA Studio Pvt Ltd", gstin: "29ABCCA1234F1Z5", stateCode: "29" },
    placeOfSupplyStateCode: "29",
    bookingId: "BKG-1",
    party: { name: "Asha", gstin: "" },
    reverseCharge: false,
    tax: { taxable: 1000, cgst: 90, sgst: 90, igst: 0 },
    total: 1180,
    negative: false,
    reversalPending: false,
    reversalRecordedOn: "",
    customerReversedOn: "",
    ...overrides,
});

describe("reverseChargeDue", () => {
    const november = { start: new Date("2026-10-31T18:30:00.000Z"), end: new Date("2026-11-30T18:29:59.999Z") };
    const entry = (kind: ReverseChargeEntry["kind"], day: string, amount: number, stateCode = "09"): ReverseChargeEntry => ({ transactionId: "p1", stateCode, kind, at: new Date(`${day}T06:00:00.000Z`), amount });
    const due = (entries: ReverseChargeEntry[]) => reverseChargeDue(entries, november, (stateCode) => (stateCode === "09" ? "09GSTIN" : null));

    it("counts a payment once, at the earlier of its payout and its self-invoice", () => {
        expect(due([entry("payout", "2026-11-03", 2112), entry("selfInvoice", "2026-11-30", 2112)])).toEqual([{ state: "Uttar Pradesh (09)", contcaveGstin: "09GSTIN", taxable: 2112, cgst: 190.08, sgstUtgst: 190.08 }]);
        expect(due([entry("selfInvoice", "2026-10-31", 2112), entry("payout", "2026-11-03", 2112)])).toEqual([]);
    });

    it("takes a self-invoice's credit off in the month it is issued", () => {
        expect(due([entry("selfInvoice", "2026-10-31", 2112), entry("credit", "2026-11-30", 1056), entry("payout", "2026-11-20", 1056)])).toMatchObject([{ taxable: -1056, cgst: -95.04 }]);
    });

    it("shows a state without a ContCave GSTIN with a blank one", () => {
        expect(due([entry("payout", "2026-11-03", 2112, "07")])).toMatchObject([{ state: "Delhi (07)", contcaveGstin: "", taxable: 2112 }]);
    });
});

describe("registerRow", () => {
    it("reports a V2 document from its stored seller, place of supply and tax", () => {
        expect(registerRow(document())).toMatchObject({
            sellerGstin: "29ABCCA1234F1Z5",
            seller: "QA Studio Pvt Ltd",
            placeOfSupply: "Karnataka (29)",
            taxableValue: 1000,
            cgst: 90,
            sgst: 90,
            utgst: 0,
            igst: 0,
            total: 1180,
            reversalPending: "",
        });
    });

    it("moves the state tax to UTGST for an intra-state supply in a Union Territory without a legislature", () => {
        const row = registerRow(document({ seller: { name: "Chandigarh Studio", gstin: "04ABCCA1234F1Z5", stateCode: "04" }, placeOfSupplyStateCode: "04" }));
        expect(row).toMatchObject({ sgst: 0, utgst: 90, cgst: 90 });
    });

    it("shows credit notes and refund vouchers negative, with the pending reversal flag", () => {
        const row = registerRow(document({ type: "Credit note", negative: true, reversalPending: true, tax: { taxable: 100, cgst: 0, sgst: 0, igst: 18 }, total: 118 }));
        expect(row).toMatchObject({ taxableValue: -100, igst: -18, cgst: 0, total: -118, reversalPending: "Yes" });
    });

    it("shows both the date a reversal was recorded and the date the customer gave", () => {
        const row = registerRow(document({ type: "Credit note", negative: true, reversalRecordedOn: "2026-12-02", customerReversedOn: "2026-10-15" }));
        expect(row).toMatchObject({ reversalRecordedOn: "2026-12-02", customerReversedOn: "2026-10-15" });
    });

    it("leaves the tax columns empty for a legacy voucher", () => {
        const row = registerRow(document({ type: "Receipt voucher", tax: null, total: 500 }));
        expect(row).toMatchObject({ taxableValue: "", cgst: "", sgst: "", utgst: "", igst: "", total: 500 });
    });
});

describe("invoiceStoredTax", () => {
    const legacy = { taxableValue: null, amount: 1000, cgstAmount: null, sgstAmount: null, igstAmount: null, sellerGstin: null, sellerLegalName: null };

    it("reads the tax a V2 invoice or a legacy invoice with its CGST, SGST or IGST stored", () => {
        expect(invoiceStoredTax({ ...legacy, sellerGstin: "29ABCCA1234F1Z5", sellerLegalName: "QA Studio" })).toEqual({ taxable: 1000, cgst: 0, sgst: 0, igst: 0 });
        expect(invoiceStoredTax({ ...legacy, taxableValue: 1000, igstAmount: 180 })).toEqual({ taxable: 1000, cgst: 0, sgst: 0, igst: 180 });
    });

    it("has no tax for a legacy invoice that stored none, instead of a 0% one", () => {
        expect(invoiceStoredTax(legacy)).toBeNull();
    });
});

describe("advanceSummary", () => {
    const period = { start: new Date("2026-10-31T18:30:00.000Z"), end: new Date("2026-11-30T18:29:59.999Z") };
    const advance = (transactionId: string, issuedAt: string, taxable = 1000) => ({
        transactionId,
        issuedAt: new Date(issuedAt),
        sellerGstin: "29ABCCA1234F1Z5",
        placeOfSupplyStateCode: "29",
        taxable,
        tax: taxable * 0.18,
    });

    it("reports this month's uninvoiced advances in 11A and earlier advances invoiced now in 11B", () => {
        const rows = advanceSummary({
            period,
            receipts: [
                advance("open", "2026-11-10T05:00:00.000Z"),
                advance("invoicedSameMonth", "2026-11-05T05:00:00.000Z"),
                advance("earlier", "2026-10-20T05:00:00.000Z", 500),
            ],
            refunds: [],
            invoicedAt: new Map([
                ["invoicedSameMonth", new Date("2026-11-20T05:00:00.000Z")],
                ["earlier", new Date("2026-11-02T05:00:00.000Z")],
            ]),
        });
        expect(rows).toEqual([
            { table: "11A", sellerGstin: "29ABCCA1234F1Z5", placeOfSupply: "Karnataka (29)", taxable: 1000, tax: 180 },
            { table: "11B", sellerGstin: "29ABCCA1234F1Z5", placeOfSupply: "Karnataka (29)", taxable: 500, tax: 90 },
        ]);
    });

    it("nets a same-month refund out of 11A and reduces an earlier month's 11A by its refund", () => {
        const rows = advanceSummary({
            period,
            receipts: [advance("open", "2026-11-10T05:00:00.000Z"), advance("old", "2026-10-10T05:00:00.000Z")],
            refunds: [advance("open", "2026-11-12T05:00:00.000Z", 400), advance("old", "2026-11-12T05:00:00.000Z", 1000)],
            invoicedAt: new Map(),
        });
        expect(rows.map((row) => [row.table, row.taxable])).toEqual([["11A", 600], ["11A refund", -1000]]);
    });

    it("reports nothing for an advance received, partly refunded and invoiced in the same month", () => {
        const rows = advanceSummary({
            period,
            receipts: [advance("same", "2026-11-03T05:00:00.000Z", 2400)],
            refunds: [advance("same", "2026-11-05T05:00:00.000Z", 1200)],
            invoicedAt: new Map([["same", new Date("2026-11-05T06:00:00.000Z")]]),
        });
        expect(rows).toEqual([]);
    });

    it("adjusts only the unrefunded part of an earlier advance in 11B and reduces its 11A by the refund", () => {
        const rows = advanceSummary({
            period,
            receipts: [advance("late", "2026-10-28T05:00:00.000Z", 2400)],
            refunds: [advance("late", "2026-11-05T05:00:00.000Z", 1200)],
            invoicedAt: new Map([["late", new Date("2026-11-05T06:00:00.000Z")]]),
        });
        expect(rows.map((row) => [row.table, row.taxable, row.tax])).toEqual([["11A refund", -1200, -216], ["11B", 1200, 216]]);
    });

    it("nets refunds from earlier months out of 11B and ignores advances invoiced before the month", () => {
        const rows = advanceSummary({
            period,
            receipts: [advance("twice", "2026-09-28T05:00:00.000Z", 2000), advance("done", "2026-09-01T05:00:00.000Z", 500)],
            refunds: [advance("twice", "2026-10-02T05:00:00.000Z", 500), advance("done", "2026-11-02T05:00:00.000Z", 100)],
            invoicedAt: new Map([["twice", new Date("2026-11-20T05:00:00.000Z")], ["done", new Date("2026-10-15T05:00:00.000Z")]]),
        });
        expect(rows.map((row) => [row.table, row.taxable])).toEqual([["11B", 1500]]);
    });
});

describe("supplier TCS and TDS lines", () => {
    const supplier = { supplierGstin: "29ABCCA1234F1Z5", supplierStateCode: "29", pan: "ABCCA1234F", supplierName: "Studio" };
    const breakdown = { baseValue: 2400, studioAmount: null, tcs: 12, tds: 2.4, tdsBase: 2400 };

    it("carries no TCS or TDS on a payment refunded in full", () => {
        expect(supplierSupply({ ...supplier, breakdown, kept: false, laterReturns: 0 })).toMatchObject({ taxable: 0, tcs: 0, gross: 0, tds: 0 });
    });

    it("works out a non-GST studio's TDS on its share of the booking", () => {
        const share = { baseValue: 2400, studioAmount: 2112, tcs: 0, tds: 100, tdsBase: 100_000 };
        expect(supplierSupply({ ...supplier, supplierGstin: "", breakdown: share, kept: true, laterReturns: 0 })).toMatchObject({ gross: 2112, catchUp: 97_888, tds: 100, tcs: 0 });
    });

    it("adds back credit notes issued after the supply month, which net in their own month", () => {
        expect(supplierSupply({ ...supplier, breakdown: { baseValue: 1200, studioAmount: null, tcs: 6, tds: 1.2, tdsBase: 1200 }, kept: true, laterReturns: 1200 })).toMatchObject({ taxable: 2400, tcs: 12, gross: 1200, tds: 1.2 });
        expect(supplierReturn(supplier, 1200, breakdown)).toMatchObject({ taxable: -1200, tcs: -6, gross: 0, tds: 0 });
    });
});

describe("TCS and TDS summaries", () => {
    const deduction = (gstin: string, taxable: number) => ({ supplierGstin: gstin, supplierStateCode: gstin.slice(0, 2), pan: gstin.slice(2, 12), supplierName: `Studio ${gstin}`, taxable, tcs: taxable * 0.005, gross: taxable, catchUp: 0, tds: taxable * 0.001 });

    it("adds up TCS per state and supplier GSTIN, and TDS per PAN", () => {
        const rows = [deduction("29ABCCA1234F1Z5", 1000), deduction("29ABCCA1234F1Z5", 2000), deduction("07ABCCB1234F1Z5", 500)];
        expect(tcsByState(rows, { "29": "29AAACC1234T1Z5" })).toEqual([
            { state: "Delhi (07)", tcsGstin: "", supplierGstin: "07ABCCB1234F1Z5", supplier: "Studio 07ABCCB1234F1Z5", taxable: 500, tcs: 2.5 },
            { state: "Karnataka (29)", tcsGstin: "29AAACC1234T1Z5", supplierGstin: "29ABCCA1234F1Z5", supplier: "Studio 29ABCCA1234F1Z5", taxable: 3000, tcs: 15 },
        ]);
        expect(tdsByPan(rows)).toEqual([
            { pan: "ABCCA1234F", owner: "Studio 29ABCCA1234F1Z5", gross: 3000, catchUp: 0, tds: 3, owed: 0 },
            { pan: "ABCCB1234F", owner: "Studio 07ABCCB1234F1Z5", gross: 500, catchUp: 0, tds: 0.5, owed: 0 },
        ]);
    });

    it("keeps owners without a PAN apart", () => {
        const withoutPan = (supplierName: string) => ({ ...deduction("29ABCCA1234F1Z5", 1000), pan: "", supplierName });
        expect(tdsByPan([withoutPan("B"), withoutPan("A"), withoutPan("A")]).map((row) => [row.pan, row.owner, row.gross])).toEqual([["No PAN", "A", 2000], ["No PAN", "B", 1000]]);
    });

    it("leaves fully refunded payments and returns out of TDS, and returns negative in TCS", () => {
        const supplier = { supplierGstin: "29ABCCA1234F1Z5", supplierStateCode: "29", pan: "ABCCA1234F", supplierName: "Studio" };
        const rows = [
            supplierSupply({ ...supplier, breakdown: { baseValue: 2400, studioAmount: null, tcs: 12, tds: 2.4, tdsBase: 2400 }, kept: false, laterReturns: 0 }),
            supplierReturn(supplier, 1000, { baseValue: 2000, tcs: 10 }),
        ];
        expect(tcsByState(rows)).toEqual([{ state: "Karnataka (29)", tcsGstin: "", supplierGstin: "29ABCCA1234F1Z5", supplier: "Studio", taxable: -1000, tcs: -5 }]);
        expect(tdsByPan(rows)).toEqual([]);
    });

    it("shows the earlier bookings a payment's TDS also covers, and what the owner still owes", () => {
        const supplier = { supplierGstin: "29ABCPA1234F1ZB", supplierStateCode: "29", pan: "ABCPA1234F", supplierName: "Studio" };
        const rows = [supplierSupply({ ...supplier, breakdown: { baseValue: 2000, studioAmount: null, tcs: 10, tds: 300, tdsBase: 300_000 }, kept: true, laterReturns: 0 })];
        expect(tdsByPan(rows, new Map([["ABCPA1234F", 200]]))).toEqual([{ pan: "ABCPA1234F", owner: "Studio", gross: 2000, catchUp: 298_000, tds: 300, owed: 200 }]);
    });
});

describe("GSTR-1 layout", () => {
    const b2b = document({ number: "ST01-2627-002", party: { name: "Acme", gstin: "07AAACA1234A1Z5" }, placeOfSupplyStateCode: "07", tax: { taxable: 1000, cgst: 0, sgst: 0, igst: 180 }, total: 1180 });
    const b2c = document();
    const creditNote = document({ number: "CN-1", type: "Credit note", gstr1: "creditNote", negative: true, tax: { taxable: 100, cgst: 9, sgst: 9, igst: 0 }, total: 118 });
    const voucher = document({ number: "RV-1", type: "Receipt voucher", gstr1: "other" });
    const contcave = document({ number: "AV-1", seller: { name: "ContCave", gstin: "09ACGFA5238G1ZE", stateCode: "09" }, placeOfSupplyStateCode: "29", tax: { taxable: 500, cgst: 0, sgst: 0, igst: 90 }, total: 590 });
    const documents = [b2b, b2c, creditNote, voucher, contcave];

    it("lists registered customers' invoices in table 4 and their credit notes in 9B", () => {
        const b2bCreditNote = document({ ...creditNote, party: { name: "Acme", gstin: "07AAACA1234A1Z5" } });
        expect(gstr1B2b([...documents, b2bCreditNote]).map((row) => [row.table, row.number, row.customerGstin, row.rate, row.taxable, row.igst, row.cgst])).toEqual([
            ["4", "ST01-2627-002", "07AAACA1234A1Z5", 18, 1000, 180, 0],
            ["9B", "CN-1", "07AAACA1234A1Z5", 18, -100, 0, -9],
        ]);
    });

    it("carries a credit note's recorded and customer reversal dates into table 9B", () => {
        const released = document({ ...creditNote, party: { name: "Acme", gstin: "07AAACA1234A1Z5" }, reversalRecordedOn: "2026-11-20", customerReversedOn: "2026-09-30" });
        expect(gstr1B2b([released])[0]).toMatchObject({ table: "9B", date: "2026-11-30", reversalRecordedOn: "2026-11-20", customerReversedOn: "2026-09-30" });
    });

    it("keeps legacy invoices without stored tax out of the GSTR-1 tables and lists them for review", () => {
        const legacy = document({ number: "INV-OLD", tax: null, total: 1180 });
        const noSeller = document({ number: "INV-NOGSTIN", seller: { name: "Studio", gstin: "", stateCode: null } });
        const legacyNote = document({ number: "CN-OLD", gstr1: "creditNote", negative: true, tax: null, total: 118 });
        const all = [...documents, legacy, noSeller, legacyNote];
        expect(gstr1B2c(all)).toEqual(gstr1B2c(documents));
        expect(gstr1B2b(all)).toEqual(gstr1B2b(documents));
        expect(gstr1ManualReview(all).map((row) => [row.number, row.total, row.reason])).toEqual([
            ["CN-OLD", -118, "No tax stored on the document"],
            ["INV-NOGSTIN", 1180, "No seller GSTIN"],
            ["INV-OLD", 1180, "No tax stored on the document"],
        ]);
    });

    it("adds up B2C supplies net of credit notes per seller, place of supply and rate", () => {
        expect(gstr1B2c(documents)).toEqual([
            { sellerGstin: "09ACGFA5238G1ZE", placeOfSupply: "Karnataka (29)", rate: 18, taxable: 500, igst: 90, cgst: 0, sgstUtgst: 0 },
            { sellerGstin: "29ABCCA1234F1Z5", placeOfSupply: "Karnataka (29)", rate: 18, taxable: 900, igst: 0, cgst: 81, sgstUtgst: 81 },
        ]);
    });

    it("reports a studio's supplies through ContCave in table 14 against ContCave's TCS GSTIN for the studio's state", () => {
        expect(gstr1EcoSupplies(documents, "09ACGFA5238G1ZE", { "29": "29AAACC1234T1Z5" })).toEqual([
            { ecoGstin: "29AAACC1234T1Z5", sellerGstin: "29ABCCA1234F1Z5", seller: "QA Studio Pvt Ltd", taxable: 1900, igst: 180, cgst: 81, sgstUtgst: 81 },
        ]);
        expect(gstr1EcoSupplies(documents, "09ACGFA5238G1ZE", {})[0].ecoGstin).toBe("");
    });
});
