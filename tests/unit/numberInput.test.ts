import { describe, expect, it } from "vitest";

import { cleanNumberInput, parseNumberInput } from "@/lib/utils/numberInput";

describe("cleanNumberInput", () => {
    it("keeps digits only for whole numbers", () => {
        expect(cleanNumberInput("1,500", false)).toBe("1500");
        expect(cleanNumberInput("-12a", false)).toBe("12");
    });

    it("keeps one decimal point for decimals", () => {
        expect(cleanNumberInput("500.50", true)).toBe("500.50");
        expect(cleanNumberInput("₹1,500.5.0", true)).toBe("1500.50");
        expect(cleanNumberInput("500.", true)).toBe("500.");
        expect(cleanNumberInput("", true)).toBe("");
    });
});

describe("parseNumberInput", () => {
    it("reads paise only when decimals are allowed", () => {
        expect(parseNumberInput("500.50", true)).toBe(500.5);
        expect(parseNumberInput("500", false)).toBe(500);
    });

    it("reads an empty or dot-only field as zero", () => {
        expect(parseNumberInput("", false)).toBe(0);
        expect(parseNumberInput(".", true)).toBe(0);
    });
});
