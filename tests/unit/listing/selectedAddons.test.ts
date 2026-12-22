import { describe, expect, it } from "vitest";

import { dateFromYmd, toCalendarYmd } from "@/lib/listing/calendarDate";
import { keepUnchangedAddons, normalizeAddons } from "@/lib/listing/selectedAddons";

describe("normalizeAddons", () => {
    it("reads prices with symbols and drops add-ons that were not picked", () => {
        expect(normalizeAddons([{ name: "Light", price: "₹1,500", qty: 2 }, { name: "Fan", price: 200, qty: 0 }])).toEqual([
            { name: "Light", price: 1500, qty: 2 },
        ]);
    });

    it("treats a missing selection as no add-ons", () => {
        expect(normalizeAddons(null)).toEqual([]);
    });
});

describe("keepUnchangedAddons", () => {
    const current = [{ name: "Light", price: 1500, qty: 1 }];

    it("keeps the same array when nothing changed, so the page does not re-render", () => {
        expect(keepUnchangedAddons(current, [{ name: "Light", price: 1500, qty: 1 }])).toBe(current);
    });

    it("takes the new selection when a quantity changed", () => {
        const next = [{ name: "Light", price: 1500, qty: 2 }];
        expect(keepUnchangedAddons(current, next)).toBe(next);
    });
});

describe("calendar dates", () => {
    it("round-trips a calendar day without shifting it", () => {
        expect(toCalendarYmd(dateFromYmd("2027-01-05"))).toBe("2027-01-05");
    });
});
