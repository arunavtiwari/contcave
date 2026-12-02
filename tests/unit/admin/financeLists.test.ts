import { describe, expect, it } from "vitest";

import { uniqueEntryNames, ZIP_DOCUMENT_CAP, zipCapMessage, zipEntryName, zipFileName } from "@/lib/admin/documentZip";
import { activeFilterCount, financeQuery, parseFinanceFilters } from "@/lib/admin/financeFilters";
import { monthPeriod } from "@/lib/admin/financeMonth";
import { gstinStateMismatches, uncheckedOwnersNotice } from "@/lib/admin/gstinMismatch";
import { manualCreditNoteAmounts, manualCreditNoteSchema } from "@/lib/admin/manualCreditNoteForm";
import { cleanTcsGstins, readTcsGstins, tcsGstinErrors, tcsGstinStateRows } from "@/lib/admin/tcsGstins";
import { recordsToCsv } from "@/lib/csv";
import { gstinCheckCharacter } from "@/lib/invoice/gstin";

describe("gstinStateMismatches", () => {
    const owner = (gstinStateCode: string | null, codes: Array<string | null>) => ({
        ownerId: "o1",
        ownerName: "Owner",
        gstinStateCode,
        listings: codes.map((code, index) => ({ id: `l${index}`, title: `Studio ${index}`, propertyStateCode: code })),
    });

    it("flags studios in another state than the GSTIN's stored state code, and studios with no state", () => {
        const rows = gstinStateMismatches([owner("29", ["29", "07", null])]);
        expect(rows.map((row) => [row.studioName, row.gstinState, row.studioState])).toEqual([
            ["Studio 1", "Karnataka (29)", "Delhi (07)"],
            ["Studio 2", "Karnataka (29)", "Not set"],
        ]);
        expect(rows[0]).not.toHaveProperty("gstin");
    });

    it("ignores owners without a usable GSTIN state code", () => {
        expect(gstinStateMismatches([owner(null, ["07"]), owner("99", ["07"]), owner("", ["07"])])).toEqual([]);
    });

    it("says how many owners weren't checked, and nothing when all were", () => {
        expect(uncheckedOwnersNotice(0)).toBeNull();
        expect(uncheckedOwnersNotice(1)).toBe("1 owner not yet checked; run the GSTIN state code backfill");
        expect(uncheckedOwnersNotice(3)).toBe("3 owners not yet checked; run the GSTIN state code backfill");
    });
});

describe("recordsToCsv", () => {
    it("puts the notice above the table, and alone when there are no rows", () => {
        expect(recordsToCsv([{ owner: "A", state: "Delhi (07)" }], "2 owners not yet checked")).toBe('"2 owners not yet checked"\n\n"owner","state"\n"A","Delhi (07)"');
        expect(recordsToCsv([], "2 owners not yet checked")).toBe('"2 owners not yet checked"');
        expect(recordsToCsv([{ owner: "A" }])).toBe('"owner"\n"A"');
    });
});

describe("TCS GSTINs", () => {
    it("keeps only valid GSTINs registered in their own state", () => {
        expect(readTcsGstins({ "29": "29abcca1234f1z5", "07": "29ABCCA1234F1Z5", "99": "99ABCCA1234F1Z5", "27": 5 })).toEqual({ "29": "29ABCCA1234F1Z5" });
        expect(readTcsGstins(null)).toEqual({});
    });

    it("explains a malformed or other-state GSTIN and clears blanks", () => {
        const valid = `29ABCCA1234F1Z${gstinCheckCharacter("29ABCCA1234F1Z")}`;
        expect(tcsGstinErrors({ "29": valid, "07": valid, "09": "09ABC", "27": " " })).toEqual({ "07": "GSTIN is from another state", "09": "GSTIN is missing or malformed" });
        expect(cleanTcsGstins({ "29": ` ${valid.toLowerCase()} `, "27": "" })).toEqual({ "29": valid });
    });

    it("lists every saved, studio and GSTIN state once, sorted by name", () => {
        expect(tcsGstinStateRows({ "29": "29ABCCA1234F1Z5" }, ["07", null, "99", "27", "07", "29"])).toEqual([
            { stateCode: "07", state: "Delhi (07)", gstin: "" },
            { stateCode: "29", state: "Karnataka (29)", gstin: "29ABCCA1234F1Z5" },
            { stateCode: "27", state: "Maharashtra (27)", gstin: "" },
        ]);
    });
});

describe("ZIP naming", () => {
    it("names each PDF by its IST issue date and a file-safe document number", () => {
        expect(zipEntryName({ number: "ST01/2627/001", issuedAt: new Date("2026-11-30T20:00:00.000Z") })).toBe("2026-12-01_ST01-2627-001.pdf");
        expect(zipEntryName({ number: "RV-1", issuedAt: null })).toBe("undated_RV-1.pdf");
    });

    it("numbers repeated names and names the archive by list and month", () => {
        expect(uniqueEntryNames(["a.pdf", "a.pdf", "b.pdf", "a.pdf"])).toEqual(["a.pdf", "a-2.pdf", "b.pdf", "a-3.pdf"]);
        expect(zipFileName("owner", "2026-11")).toBe("contcave-owner-documents-2026-11.zip");
        expect(zipCapMessage(ZIP_DOCUMENT_CAP + 1)).toContain(`${ZIP_DOCUMENT_CAP} or fewer`);
    });
});

describe("finance filters", () => {
    it("keeps valid filters and drops invalid ones", () => {
        const filters = parseFinanceFilters(
            { tab: "documents", month: "2026-10", type: "creditNote", seller: "29abcca1234f1z5", owner: "nope", q: " BKG-1 ", page: "2", pageSize: "20" },
            "2026-12",
        );
        expect(filters).toMatchObject({ tab: "documents", month: "2026-10", type: "creditNote", seller: "29ABCCA1234F1Z5", owner: undefined, q: "BKG-1", page: 2, pageSize: 20 });
        expect(activeFilterCount(filters)).toBe(2);
    });

    it("falls back to the customer documents tab and the last completed month", () => {
        expect(parseFinanceFilters({ tab: "secret", month: "2030-01" }, "2026-12")).toMatchObject({ tab: "documents", month: "2026-11", page: 1, pageSize: 10 });
    });

    it("writes only the filters that are set", () => {
        expect(financeQuery({ tab: "settlements", month: "2026-11", owner: undefined, q: "" })).toBe("tab=settlements&month=2026-11");
    });

    it("covers an IST calendar month", () => {
        const { start, end } = monthPeriod("2026-11");
        expect(start.toISOString()).toBe("2026-10-31T18:30:00.000Z");
        expect(end.toISOString()).toBe("2026-11-30T18:29:59.999Z");
    });
});

describe("manualCreditNoteAmounts", () => {
    it("adds 18% GST and splits it like the stored credit note", () => {
        expect(manualCreditNoteAmounts(1000, { intraState: true, financial: false })).toMatchObject({ total: 1180, tax: { taxableValue: 1000, cgstAmount: 90, sgstAmount: 90, totalTax: 180 } });
        expect(manualCreditNoteAmounts(123.45, { intraState: false, financial: false })).toMatchObject({ total: 145.67, tax: { taxableValue: 123.45, igstAmount: 22.22 } });
    });

    it("carries no GST on a financial credit note", () => {
        expect(manualCreditNoteAmounts(1000, { intraState: true, financial: true })).toMatchObject({ total: 1000, tax: { totalTax: 0 } });
    });

    it("validates the manual refund fields like the admin refund forms", () => {
        const input = { invoiceId: "a".repeat(24), taxableAmount: 100, reason: "goodwill", details: "Late start", refund: true, sendEmail: false };
        expect(manualCreditNoteSchema.safeParse({ ...input, manualRefundMode: "UPI", manualRefundReference: " UTR1 " }).data).toMatchObject({ manualRefundMode: "UPI", manualRefundReference: "UTR1" });
        expect(manualCreditNoteSchema.safeParse({ ...input, manualRefundMode: "U" }).success).toBe(false);
    });
});
