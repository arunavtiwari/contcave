import { describe, expect, it } from "vitest";

import { csvCell, toCsv } from "@/lib/csv";

describe("csvCell", () => {
    it.each(["=1+1", "+91 98", "-5", "@SUM(A1)", "\tx", "\rx"])("neutralises formula trigger %j", (value) => {
        expect(csvCell(value)).toBe(`"'${value}"`);
    });

    it("leaves plain values and escapes quotes", () => {
        expect(csvCell('Studio "A"')).toBe('"Studio ""A"""');
        expect(csvCell(1200)).toBe('"1200"');
        expect(csvCell(null)).toBe('""');
    });
});

describe("toCsv", () => {
    it("escapes headers and rows", () => {
        expect(toCsv(["Name", "Total"], [["=HYPERLINK(1)", 5]])).toBe('"Name","Total"\n"\'=HYPERLINK(1)","5"');
    });
});
