"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { readNdjson } from "@/lib/ai/ndjson";
import type { SearchStreamEvent, SearchView } from "@/lib/search/types";
import { SEARCH_PARAMS } from "@/schemas/search";

const SEARCH_FAILED = "Search failed. Please try again.";

export type AiSearchRequest = { query: string; params: Record<string, string> };

export type AiSearchState =
    | { status: "idle" }
    | { status: "loading"; request: AiSearchRequest }
    | { status: "error"; request: AiSearchRequest; message: string }
    | { status: "done"; request: AiSearchRequest; view: SearchView; sessionToken: string; reasons: Record<string, string[]> };

export function useAiSearch() {
    const [state, setState] = useState<AiSearchState>({ status: "idle" });
    const controllerRef = useRef<AbortController | null>(null);

    const reset = useCallback(() => {
        controllerRef.current?.abort();
        setState({ status: "idle" });
    }, []);

    const run = useCallback(async (request: AiSearchRequest) => {
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        setState({ status: "loading", request });

        const failUnlessShown = (message: string) => {
            if (controller.signal.aborted) return;
            setState((current) => (current.status === "done" ? current : { status: "error", request, message }));
        };

        try {
            const params = new URLSearchParams({ ...request.params, [SEARCH_PARAMS.query]: request.query });
            const response = await fetch(`/api/search?${params}`, { signal: controller.signal });
            if (!response.ok || !response.body) {
                const body: { error?: string } | null = await response.json().catch(() => null);
                failUnlessShown(body?.error ?? SEARCH_FAILED);
                return;
            }
            for await (const event of readNdjson<SearchStreamEvent>(response.body)) {
                if (controller.signal.aborted) return;
                if (event.type === "view") {
                    setState({ status: "done", request, view: event.view, sessionToken: event.sessionToken, reasons: {} });
                } else {
                    setState((current) => (current.status === "done" ? { ...current, reasons: event.reasons } : current));
                }
            }
            failUnlessShown(SEARCH_FAILED);
        } catch (error) {
            if (controller.signal.aborted) return;
            console.error("[ai-search] Search request failed", error);
            failUnlessShown(SEARCH_FAILED);
        }
    }, []);

    useEffect(() => () => controllerRef.current?.abort(), []);

    return { state, run, reset };
}
