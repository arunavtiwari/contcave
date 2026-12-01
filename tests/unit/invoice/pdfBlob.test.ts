import { describe, expect, it } from "vitest";

import { inclusiveTaxBreakup } from "@/lib/invoice/inclusiveTaxBreakup";
import { generateInvoicePDFBlob } from "@/lib/invoice/pdfBlob";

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

    it("renders a V2 receipt voucher in a GST studio's name with the supplier statement", async () => {
        const tax = inclusiveTaxBreakup(1180, true);
        const blob = await generateInvoicePDFBlob({
            documentType: "RECEIPT_VOUCHER",
            invoiceNumber: "RVAB12-2627-001",
            invoiceDate: new Date(),
            billedBy: { name: "QA Studio LLP", gstin: "07AAACB1234C1Z5" },
            billedTo: { name: "QA Customer" },
            lineItems: [{ description: "Advance for studio booking", sac: "997212", taxableValue: tax.taxableValue }],
            amount: tax.taxableValue,
            gstAmount: tax.totalTax,
            taxBreakup: tax,
            totalAmount: 1180,
            notes: ["This service is supplied by QA Studio LLP, GSTIN 07AAACB1234C1Z5. Input tax credit on this invoice is available only through the supplier's GST returns; ContCave is not the supplier."],
            sac: { code: "997212", description: "Renting of non-residential property" },
            gst: { taxHead: "CGST_SGST", placeOfSupply: "Delhi (07)", reverseCharge: false, issuedOnBehalfOf: "QA Studio LLP" },
            referenceLine: null,
        });
        expect(blob.size).toBeGreaterThan(0);
    });
});
