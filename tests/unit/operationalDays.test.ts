import { describe, expect, it } from "vitest";

import { toHHMM } from "@/lib/scheduling";
import { openWeekdays } from "@/lib/utils/operationalDays";

describe("openWeekdays", () => {
    it("covers a range inside the week", () => {
        expect(openWeekdays("Mon", "Fri")).toEqual([1, 2, 3, 4, 5]);
    });

    it("wraps past Saturday", () => {
        expect(openWeekdays("Mon", "Sun")).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(openWeekdays("Fri", "Mon")).toEqual([0, 1, 5, 6]);
    });

    it("opens every day when the range is missing or unreadable", () => {
        expect(openWeekdays()).toHaveLength(7);
        expect(openWeekdays("", "Fri")).toHaveLength(7);
        expect(openWeekdays("nope", "Fri")).toHaveLength(7);
    });
});

describe("opening hours shown as day-status times", () => {
    it("keeps the minutes and the period of a stored label", () => {
        expect(toHHMM("9:30 AM")).toBe("09:30");
        expect(toHHMM("1:00 PM")).toBe("13:00");
        expect(toHHMM("12:00 AM")).toBe("00:00");
    });

    it("keeps a stored 24-hour value and rejects an empty one", () => {
        expect(toHHMM("21:30")).toBe("21:30");
        expect(toHHMM("")).toBeNull();
    });
});
