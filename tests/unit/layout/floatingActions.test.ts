import { describe, expect, it } from "vitest";

import { floatingActionsMode } from "@/lib/layout/floatingActions";

const WIDTHS = { full: 154, compact: 44 };
const stackAt = (viewportWidth: number, viewportHeight: number) => ({
    top: viewportHeight - 20 - 156,
    bottom: viewportHeight - 20,
    right: viewportWidth - 20,
    left: viewportWidth - 20 - WIDTHS.full,
});
const card = (left: number, right: number, top: number, bottom: number) => ({ left, right, top, bottom });

class RectLike {
    constructor(private readonly edges: { top: number; right: number; bottom: number; left: number }) {}
    get top() { return this.edges.top; }
    get right() { return this.edges.right; }
    get bottom() { return this.edges.bottom; }
    get left() { return this.edges.left; }
}

describe("floating actions mode", () => {
    it("reads edges defined as getters, like a browser DOMRect", () => {
        expect(floatingActionsMode(new RectLike(stackAt(1024, 768)), WIDTHS, [new RectLike(card(613, 960, -300, 744))])).toBe("hidden");
    });

    it("stays full with nothing to avoid", () => {
        expect(floatingActionsMode(stackAt(1280, 800), WIDTHS, [])).toBe("full");
    });

    it("stays full when the card ends above the stack", () => {
        expect(floatingActionsMode(stackAt(1440, 1000), WIDTHS, [card(946, 1320, 96, 700)])).toBe("full");
    });

    it("drops the label when only the icons clear the card", () => {
        expect(floatingActionsMode(stackAt(1440, 900), WIDTHS, [card(946, 1320, -200, 876)])).toBe("compact");
        expect(floatingActionsMode(stackAt(1280, 800), WIDTHS, [card(844, 1200, -300, 776)])).toBe("compact");
    });

    it("hides when even the icons would touch the card", () => {
        expect(floatingActionsMode(stackAt(1024, 768), WIDTHS, [card(613, 960, -300, 744)])).toBe("hidden");
        expect(floatingActionsMode(stackAt(768, 1024), WIDTHS, [card(460, 728, -100, 1000)])).toBe("hidden");
        expect(floatingActionsMode(stackAt(375, 812), WIDTHS, [card(24, 351, 400, 1200)])).toBe("hidden");
    });

    it("comes back once the card scrolls clear", () => {
        expect(floatingActionsMode(stackAt(375, 812), WIDTHS, [card(24, 351, -900, 300)])).toBe("full");
    });
});
