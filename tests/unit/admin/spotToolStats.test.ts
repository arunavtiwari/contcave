import { describe, expect, it } from "vitest";

import { toolStats } from "@/lib/admin/spotToolStats";

describe("toolStats", () => {
    it("works out error rate and average speed, busiest tool first", () => {
        expect(toolStats([
            { tool: "check_availability", calls: 4, rejections: 2, failures: 1, totalMs: 1_000 },
            { tool: "search_studios", calls: 10, rejections: 0, failures: 0, totalMs: 4_005 },
        ])).toEqual([
            { tool: "search_studios", label: "Search studios", calls: 10, rejectedRate: 0, errorRate: 0, averageMs: 401 },
            { tool: "check_availability", label: "Check availability", calls: 4, rejectedRate: 0.5, errorRate: 0.25, averageMs: 250 },
        ]);
    });

    it("skips tools with no calls", () => {
        expect(toolStats([{ tool: "plan_shoot", calls: 0, rejections: 0, failures: 0, totalMs: 0 }])).toEqual([]);
    });
});
