import { describe, expect, it } from "vitest";

import { appendPage, appendUnique, hasMorePages, pageLoader, pageOf } from "@/lib/infiniteList";

describe("appendUnique", () => {
    it("adds the next page without repeating items already shown", () => {
        expect(appendUnique([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }])).toEqual([{ id: "a" }, { id: "b" }, { id: "c" }]);
    });
});

describe("appendPage", () => {
    const first = { items: [{ id: "a" }, { id: "b" }], page: 1, totalPages: 3 };

    it("appends the next page and moves to it", () => {
        expect(appendPage(first, { items: [{ id: "b" }, { id: "c" }], page: 2, totalPages: 3 })).toEqual({
            items: [{ id: "a" }, { id: "b" }, { id: "c" }],
            page: 2,
            totalPages: 3,
        });
    });

    it("stops when a page comes back empty", () => {
        const list = appendPage(first, { items: [], page: 2, totalPages: 3 });
        expect(list).toEqual({ ...first, totalPages: 1 });
        expect(hasMorePages(list)).toBe(false);
    });

    it("follows a shrinking total when items were removed meanwhile", () => {
        const list = appendPage(first, { items: [{ id: "b" }], page: 1, totalPages: 1 });
        expect(list.page).toBe(1);
        expect(hasMorePages(list)).toBe(false);
    });
});

describe("hasMorePages", () => {
    it("is true until the last page is loaded", () => {
        expect(hasMorePages({ items: [], page: 1, totalPages: 2 })).toBe(true);
        expect(hasMorePages({ items: [], page: 2, totalPages: 2 })).toBe(false);
    });
});

describe("pageOf", () => {
    const ids = ["a", "b", "c", "d", "e"];

    it("slices one page and counts the pages", () => {
        expect(pageOf(ids, 2, 2)).toEqual({ items: ["c", "d"], page: 2, totalPages: 3 });
        expect(pageOf(ids, 3, 2)).toEqual({ items: ["e"], page: 3, totalPages: 3 });
    });

    it("clamps out-of-range pages", () => {
        expect(pageOf(ids, 9, 2)).toEqual({ items: ["e"], page: 3, totalPages: 3 });
        expect(pageOf(ids, 0, 2).page).toBe(1);
    });

    it("has one empty page for an empty list", () => {
        expect(pageOf([], 1, 2)).toEqual({ items: [], page: 1, totalPages: 1 });
    });
});

describe("pageLoader", () => {
    it("asks the action for a page and returns its data", async () => {
        const page = { items: [{ id: "a" }], page: 2, totalPages: 2 };
        const load = pageLoader(async (input: { page: number }) => ({ success: true, data: { ...page, page: input.page } }));
        await expect(load(2)).resolves.toEqual(page);
    });

    it("throws the action's error so the list can offer a retry", async () => {
        const load = pageLoader(async () => ({ success: false, error: "Unauthorized" }));
        await expect(load(2)).rejects.toThrow("Unauthorized");
    });
});
