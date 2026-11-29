import { beforeEach, describe, expect, it, vi } from "vitest";

import { draftPlan } from "@/lib/spot/planner";

const { generateClaudeObject } = vi.hoisted(() => ({ generateClaudeObject: vi.fn() }));
vi.mock("@/lib/ai/claude", () => ({ generateClaudeObject }));

const validPlan = {
    title: "Podcast shoot plan",
    schedule: [
        { time: "0:00–0:30", what: "Set up mics and lights" },
        { time: "0:30–1:30", what: "Record episode" },
        { time: "1:30–2:00", what: "Pack down" },
    ],
    shots: ["Wide two-shot", "Host close-up", "Guest close-up"],
    checklist: ["Spare batteries", "Headphones", "Water"],
    budget_split: [
        { label: "Studio", percent: 60 },
        { label: "Crew", percent: 40 },
    ],
};

describe("draftPlan", () => {
    beforeEach(() => generateClaudeObject.mockReset());

    it("turns Claude's plan into a card, with the rupee split worked out in code", async () => {
        generateClaudeObject.mockResolvedValue(validPlan);
        const card = await draftPlan({ shootType: "Podcast", hours: 2, budgetTotal: 10_000 }, "conv1");
        expect(card).toMatchObject({ type: "plan", title: "Podcast shoot plan", budgetTotal: 10_000 });
        expect(card.budget).toEqual([
            { label: "Studio", amount: 6_000 },
            { label: "Crew", amount: 4_000 },
        ]);
    });

    it("asks for a strictly validated reply, so a thin plan is rejected rather than shown", async () => {
        generateClaudeObject.mockResolvedValue(validPlan);
        await draftPlan({ hours: 2 }, "conv1");
        const { schema } = generateClaudeObject.mock.calls[0][0] as { schema: { safeParse: (value: unknown) => { success: boolean } } };
        expect(schema.safeParse(validPlan).success).toBe(true);
        expect(schema.safeParse({ ...validPlan, shots: [] }).success).toBe(false);
    });

    it("throws when Claude can't be reached", async () => {
        generateClaudeObject.mockRejectedValueOnce(new Error("overloaded"));
        await expect(draftPlan({ hours: 2 }, "conv1")).rejects.toThrow("overloaded");
    });
});
