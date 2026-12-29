import { describe, expect, it } from "vitest";

import { inclusiveTaxBreakup } from "@/lib/invoice/inclusiveTaxBreakup";
import { generateInvoicePDFBlob, partyLabel, pdfMoney } from "@/lib/invoice/pdfBlob";

describe("generateInvoicePDFBlob", () => {
    it("rejects forbidden TDS wording", async () => {
        await expect(generateInvoicePDFBlob({
            documentType: "OWNER_MONTHLY_BILL_OF_SUPPLY",
            invoiceNumber: "QA-TEST",
            invoiceDate: new Date(),
            billedBy: { name: "QA Studio" },
            billedTo: { name: "ContCave" },
            lineItems: [{ description: "Studio service", taxableValue: 100 }],
            amount: 100,
            gstAmount: 0,
            totalAmount: 100,
            notes: ["This note mentions TDS and must fail."],
            sac: { code: "998599" },
        })).rejects.toThrow(/TDS/i);
    });

    it("renders a V2 receipt voucher in a GST studio's name with the supplier statement", { timeout: 30_000 }, async () => {
        const tax = inclusiveTaxBreakup(1180, true);
        const blob = await generateInvoicePDFBlob({
            documentType: "RECEIPT_VOUCHER",
            invoiceNumber: "RVAB12-2627-001",
            invoiceDate: new Date(),
            billedBy: { name: "QA Studio LLP", gstin: "07AAACB1234C1ZH" },
            billedTo: { name: "QA Customer" },
            lineItems: [{ description: "Advance for studio booking", sac: "997212", taxableValue: tax.taxableValue }],
            amount: tax.taxableValue,
            gstAmount: tax.totalTax,
            taxBreakup: tax,
            totalAmount: 1180,
            notes: ["This service is supplied by QA Studio LLP, GSTIN 07AAACB1234C1ZH. Input tax credit on this invoice is available only through the supplier's GST returns; ContCave is not the supplier."],
            sac: { code: "997212", description: "Renting of non-residential property" },
            gst: { taxHead: "CGST_SGST", placeOfSupply: "Delhi (07)", reverseCharge: false, issuedOnBehalfOf: "QA Studio LLP" },
            referenceLine: null,
        });
        expect(blob.size).toBeGreaterThan(0);
    });
});

describe("partyLabel", () => {
    it("drops a label that only repeats the printed name", () => {
        expect(partyLabel({ name: "ContCave", label: "By Arkanet Ventures LLP" }, "Arkanet Ventures LLP")).toBeNull();
    });

    it("keeps a label that adds something", () => {
        expect(partyLabel({ name: "QA Studio", label: "Non-GST studio partner" }, "QA Studio")).toBe("Non-GST studio partner");
        expect(partyLabel({ name: "ContCave", label: "By Arkanet Ventures LLP" }, "ContCave")).toBe("By Arkanet Ventures LLP");
    });
});

describe("pdfMoney", () => {
    it("prints rupees with Indian grouping and two decimals", () => {
        expect(pdfMoney(1234567.5)).toBe("Rs. 12,34,567.50");
        expect(pdfMoney(0.005)).toBe("Rs. 0.01");
    });

    it("prints missing amounts as zero", () => {
        expect(pdfMoney(null)).toBe("Rs. 0.00");
        expect(pdfMoney(undefined)).toBe("Rs. 0.00");
    });
});
