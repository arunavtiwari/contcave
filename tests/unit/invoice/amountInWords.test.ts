import { describe, expect, it } from "vitest";

import { amountInWords } from "@/lib/invoice/amountInWords";

describe("amountInWords", () => {
    it("keeps the paise instead of rounding to the rupee", () => {
        expect(amountInWords(4955.52)).toBe("Rupees Four Thousand Nine Hundred Fifty Five and Fifty Two Paise Only");
        expect(amountInWords(1246.08)).toBe("Rupees One Thousand Two Hundred Forty Six and Eight Paise Only");
    });

    it("writes amounts under a rupee", () => {
        expect(amountInWords(0.01)).toBe("Rupees Zero and One Paisa Only");
        expect(amountInWords(0.99)).toBe("Rupees Zero and Ninety Nine Paise Only");
    });

    it("prints exact rupees and zero without paise", () => {
        expect(amountInWords(0)).toBe("Rupees Zero Only");
        expect(amountInWords(2832)).toBe("Rupees Two Thousand Eight Hundred Thirty Two Only");
        expect(amountInWords(100)).toBe("Rupees One Hundred Only");
        expect(amountInWords(19)).toBe("Rupees Nineteen Only");
    });

    it("uses lakh and crore", () => {
        expect(amountInWords(100000.5)).toBe("Rupees One Lakh and Fifty Paise Only");
        expect(amountInWords(12345678.9)).toBe("Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight and Ninety Paise Only");
        expect(amountInWords(1_500_000_000)).toBe("Rupees One Hundred Fifty Crore Only");
        expect(amountInWords(10_001_001)).toBe("Rupees One Crore One Thousand One Only");
    });

    it("works in whole paise despite binary fractions", () => {
        expect(amountInWords(0.1 + 0.2)).toBe("Rupees Zero and Thirty Paise Only");
        expect(amountInWords(1.15)).toBe("Rupees One and Fifteen Paise Only");
    });

    it("marks negative amounts, such as a net statement balance, with Minus", () => {
        expect(amountInWords(-169.92)).toBe("Minus Rupees One Hundred Sixty Nine and Ninety Two Paise Only");
        expect(amountInWords(-0.001)).toBe("Rupees Zero Only");
    });
});
