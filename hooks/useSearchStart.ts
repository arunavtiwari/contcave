"use client";

import { useEffect, useState } from "react";

import type { SearchStart } from "@/lib/search/types";

type SearchStartState = { status: "loading" | "failed"; data: null } | { status: "ready"; data: SearchStart };

/** Loads the search window's starting suggestions on its first opening, then keeps them. A failed load is retried on the next opening. */
export function useSearchStart(isOpen: boolean): SearchStartState {
    const [state, setState] = useState<SearchStartState>({ status: "loading", data: null });
    const isReady = state.status === "ready";

    useEffect(() => {
        if (!isOpen || isReady) return;
        const controller = new AbortController();
        fetch("/api/search/start", { signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) throw new Error(`Search start responded ${response.status}`);
                const body: { data: SearchStart } = await response.json();
                setState({ status: "ready", data: body.data });
            })
            .catch((error: unknown) => {
                if (controller.signal.aborted) return;
                console.error("[ai-search] Starting suggestions failed", error);
                setState({ status: "failed", data: null });
            });
        return () => controller.abort();
    }, [isOpen, isReady]);

    return state;
}
