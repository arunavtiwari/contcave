import type { ActionResponse } from "@/lib/actions-utils";

export type ListPage<T> = { items: T[]; page: number; totalPages: number };

export function appendUnique<T extends { id: string }>(shown: T[], next: T[]): T[] {
    const seen = new Set(shown.map((item) => item.id));
    return [...shown, ...next.filter((item) => !seen.has(item.id))];
}

export function appendPage<T extends { id: string }>(list: ListPage<T>, next: ListPage<T>): ListPage<T> {
    if (next.items.length === 0) return { ...list, totalPages: list.page };
    return {
        items: appendUnique(list.items, next.items),
        page: Math.max(list.page, next.page),
        totalPages: next.totalPages,
    };
}

export const hasMorePages = (list: ListPage<unknown>) => list.page < list.totalPages;

export function pageOf<T>(items: T[], page: number, pageSize: number): ListPage<T> {
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    const current = Math.min(Math.max(1, page), totalPages);
    return { items: items.slice((current - 1) * pageSize, current * pageSize), page: current, totalPages };
}

export function pageLoader<T>(action: (input: { page: number }) => Promise<ActionResponse<ListPage<T>>>) {
    return async (page: number): Promise<ListPage<T>> => {
        const response = await action({ page });
        if (!response.success || !response.data) throw new Error(response.error ?? "Could not load the next page");
        return response.data;
    };
}
