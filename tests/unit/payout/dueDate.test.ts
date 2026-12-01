import { describe, expect, it } from "vitest";

import { payoutDueAfterCompletion } from "@/lib/payout/dueDate";

const ist = (local: string) => new Date(`${local}+05:30`);

describe("payoutDueAfterCompletion", () => {
    it("is the start of the second business day after completion, in IST", () => {
        expect(payoutDueAfterCompletion(ist("2026-12-07T15:00:00"))).toEqual(ist("2026-12-09T00:00:00"));
    });

    it("skips the weekend", () => {
        expect(payoutDueAfterCompletion(ist("2026-12-03T23:59:00"))).toEqual(ist("2026-12-07T00:00:00"));
        expect(payoutDueAfterCompletion(ist("2026-12-04T10:00:00"))).toEqual(ist("2026-12-08T00:00:00"));
        expect(payoutDueAfterCompletion(ist("2026-12-05T10:00:00"))).toEqual(ist("2026-12-08T00:00:00"));
        expect(payoutDueAfterCompletion(ist("2026-12-06T23:00:00"))).toEqual(ist("2026-12-08T00:00:00"));
    });

    it("uses the IST date, not the UTC date", () => {
        expect(payoutDueAfterCompletion(new Date("2026-12-04T19:00:00.000Z"))).toEqual(ist("2026-12-08T00:00:00"));
    });

    it("crosses months and years", () => {
        expect(payoutDueAfterCompletion(ist("2026-12-31T12:00:00"))).toEqual(ist("2027-01-04T00:00:00"));
    });
});
