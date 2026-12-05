"use client";

import { Command, CommandGroup, CommandInput, CommandList } from "cmdk";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BiSearch } from "react-icons/bi";
import { IoArrowForward, IoSparkles, IoTimeOutline } from "react-icons/io5";

import { logSearchEventAction } from "@/app/actions/searchActions";
import ListingTypeBadge from "@/components/listing/ListingTypeBadge";
import AiSearchResults, { type ResultOption, resultOptions } from "@/components/search/AiSearchResults";
import RefineBar from "@/components/search/RefineBar";
import SearchGroupHeading from "@/components/search/SearchGroupHeading";
import SearchOption from "@/components/search/SearchOption";
import StudioThumb from "@/components/search/StudioThumb";
import Button from "@/components/ui/Button";
import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import { INPUT_LEADING, INPUT_TRAILING, inputControl, inputVariants } from "@/components/ui/Input";
import Kbd from "@/components/ui/Kbd";
import Pill from "@/components/ui/Pill";
import Spinner from "@/components/ui/Spinner";
import { useAiSearch } from "@/hooks/useAiSearch";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import useUIStore from "@/hooks/useUIStore";
import { trackSearch } from "@/lib/analytics/tracking";
import { SEARCH_CONFIG } from "@/lib/search/config";
import type { StudioSuggestion, SuggestResult } from "@/lib/search/types";
import { cn } from "@/lib/utils";

const RECENT_KEY = "contcave.recentSearches";
const EMPTY_RESULT: SuggestResult = { understood: [], studios: [] };
const KEY_HINTS = [
    { keys: ["↑", "↓"], label: "Navigate" },
    { keys: ["↵"], label: "Select" },
];
const ICON_TILE = "flex size-10 shrink-0 items-center justify-center rounded-lg";

type SuggestOption =
    | { kind: "search"; id: string; query: string }
    | { kind: "query"; id: string; query: string; recent: boolean }
    | { kind: "studio"; id: string; studio: StudioSuggestion };

type Option = SuggestOption | ResultOption;

type OptionGroup = {
    key: string;
    label: string;
    showLabel: boolean;
    options: SuggestOption[];
    action?: { label: string; onClick: () => void };
};

function readRecent(): string[] {
    try {
        const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
        return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === "string") : [];
    } catch {
        return [];
    }
}

function writeRecent(items: string[]) {
    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(items));
    } catch {
        return;
    }
}

const isTypingTarget = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** Shown on the active row only, for keyboard users. */
const EnterHint = () => (
    <Kbd className="hidden opacity-0 transition-opacity group-data-[selected=true]:opacity-100 pointer-fine:inline-flex">↵</Kbd>
);

function Suggestion({ option, understood }: { option: SuggestOption; understood: string[] }) {
    if (option.kind === "studio") {
        const { studio } = option;
        return (
            <>
                <StudioThumb image={studio.image} />
                <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">{studio.title}</span>
                        <ListingTypeBadge listingType={studio.listingType} />
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{studio.subtitle}</span>
                </span>
                {studio.price && <span className="shrink-0 text-xs font-medium text-foreground">{studio.price}</span>}
            </>
        );
    }

    if (option.kind === "search") {
        return (
            <>
                <span className={cn(ICON_TILE, "border border-border bg-background text-foreground")}>
                    <IoSparkles size={16} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">
                        Search <span className="font-medium">“{option.query}”</span> with AI
                    </span>
                    {understood.length > 0 ? (
                        <span className="mt-1.5 flex flex-wrap gap-1">
                            {understood.map((value) => (
                                <Pill key={value} size="xs" variant="outline" label={value} className="rounded-full px-2 text-foreground/70 tracking-normal" />
                            ))}
                        </span>
                    ) : (
                        <span className="block truncate text-xs text-muted-foreground">Matches your date, budget, crew and space needs</span>
                    )}
                </span>
                <EnterHint />
            </>
        );
    }

    return (
        <>
            <span className={cn(ICON_TILE, "border border-border bg-background text-foreground")}>
                {option.recent ? <IoTimeOutline size={18} aria-hidden /> : <BiSearch size={18} aria-hidden />}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{option.query}</span>
            <EnterHint />
        </>
    );
}

/** The palette's contents. Mounted on each open, so every search starts from a clean slate. */
function SpotlightPanel({ close }: { close: () => void }) {
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement>(null);

    const [query, setQuery] = useState("");
    const [result, setResult] = useState<SuggestResult>(EMPTY_RESULT);
    const [loading, setLoading] = useState(false);
    const [recent, setRecent] = useState<string[]>(readRecent);
    const [activeId, setActiveId] = useState("");
    const { state: aiState, run: runAi, reset: resetAi } = useAiSearch();
    const inResults = aiState.status !== "idle";

    const trimmed = query.trim();
    const hasQuery = trimmed.length >= SEARCH_CONFIG.suggest.minChars;

    useEffect(() => {
        if (!hasQuery || inResults) return;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            setLoading(true);
            fetch(`/api/search/suggest?${new URLSearchParams({ q: trimmed })}`, { signal: controller.signal })
                .then((response) => (response.ok ? response.json() : null))
                .then((body: { data?: SuggestResult } | null) => {
                    if (body?.data) setResult(body.data);
                })
                .catch(() => undefined)
                .finally(() => {
                    if (!controller.signal.aborted) setLoading(false);
                });
        }, SEARCH_CONFIG.suggest.debounceMs);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [trimmed, hasQuery, inResults]);

    const clearRecent = useCallback(() => {
        writeRecent([]);
        setRecent([]);
        inputRef.current?.focus({ preventScroll: true });
    }, []);

    const groups = useMemo<OptionGroup[]>(() => {
        if (!hasQuery) {
            return [
                {
                    key: "recent",
                    label: "Recent",
                    showLabel: true,
                    options: recent.map((item, index) => ({ kind: "query" as const, id: `recent-${index}`, query: item, recent: true })),
                    action: { label: "Clear", onClick: clearRecent },
                },
                {
                    key: "examples",
                    label: "Try asking",
                    showLabel: true,
                    options: SEARCH_CONFIG.examples.map((item, index) => ({ kind: "query" as const, id: `example-${index}`, query: item, recent: false })),
                },
            ].filter((group) => group.options.length > 0);
        }
        return [
            { key: "ai", label: "AI search", showLabel: false, options: [{ kind: "search" as const, id: "search", query: trimmed }] },
            {
                key: "studios",
                label: "Studios",
                showLabel: true,
                options: result.studios.map((studio) => ({ kind: "studio" as const, id: `studio-${studio.id}`, studio })),
            },
        ].filter((group) => group.options.length > 0);
    }, [hasQuery, recent, clearRecent, result.studios, trimmed]);

    const results = useMemo(() => resultOptions(aiState), [aiState]);
    const options = useMemo<Option[]>(() => (inResults ? results : groups.flatMap((group) => group.options)), [inResults, results, groups]);
    // The first row stays active until the user moves, including after the list is replaced.
    const activeValue = options.some((option) => option.id === activeId) ? activeId : options[0]?.id ?? "";

    const navigateTo = (href: string) => {
        close();
        router.push(href);
    };

    const runSearch = (text: string) => {
        const value = text.trim();
        if (!value) return;
        writeRecent([value, ...readRecent().filter((item) => item !== value)].slice(0, SEARCH_CONFIG.suggest.recentLimit));
        setQuery(value);
        setActiveId("");
        trackSearch(value);
        void runAi({ query: value, params: {} });
    };

    const applyParams = (params: Record<string, string>) => {
        if (aiState.status === "idle") return;
        setActiveId("");
        void runAi({ query: aiState.request.query, params: { ...aiState.request.params, ...params } });
    };

    const choose = (option: Option) => {
        if (option.kind === "studio") return navigateTo(option.studio.href);
        if (option.kind === "result") {
            if (aiState.status === "done") void logSearchEventAction({ sessionToken: aiState.sessionToken, type: "click", listingId: option.view.id });
            return navigateTo(option.view.href);
        }
        runSearch(option.query);
    };

    const onQueryChange = (value: string) => {
        setQuery(value);
        setActiveId("");
        if (inResults) resetAi();
        if (value.trim().length < SEARCH_CONFIG.suggest.minChars) setResult(EMPTY_RESULT);
    };

    const busy = aiState.status === "loading" || (!inResults && loading && hasQuery);
    const resultsView = aiState.status === "done" && aiState.view.state === "results" ? aiState.view : null;
    const announcement = aiState.status === "loading"
        ? "Searching studios"
        : inResults ? `${results.length} studios found` : hasQuery ? `${result.studios.length} studios suggested` : "";

    return (
        <Command
            label={SEARCH_CONFIG.prompt}
            shouldFilter={false}
            loop
            value={activeValue}
            onValueChange={setActiveId}
            onKeyDown={(event) => {
                // With nothing to pick (an error, say), Enter searches the text as typed.
                if (event.key === "Enter" && !options.length) runSearch(trimmed);
            }}
            className="flex h-full w-full flex-col overflow-hidden bg-background transition duration-200 ease-out starting:translate-y-2 starting:opacity-0 sm:mx-auto sm:mt-[10vh] sm:h-auto sm:max-h-[min(44rem,80dvh)] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-border"
        >
            <DialogTitle className="sr-only">Search studios</DialogTitle>

            <div className="border-b border-border px-1.5">
                <div className={cn(inputVariants({ size: "lg" }), "h-16 rounded-none border-0 bg-transparent focus-within:ring-0")}>
                    <div className={INPUT_LEADING}>
                        <span className="flex size-10 items-center justify-center text-foreground">
                            {inResults ? <IoSparkles size={18} aria-hidden /> : <BiSearch size={20} aria-hidden />}
                        </span>
                    </div>
                    <CommandInput
                        ref={inputRef}
                        enterKeyHint="search"
                        inputMode="search"
                        placeholder={`${SEARCH_CONFIG.prompt}…`}
                        value={query}
                        maxLength={SEARCH_CONFIG.maxQueryLength}
                        onValueChange={onQueryChange}
                        className={inputControl("lg", true)}
                    />
                    <div className={INPUT_TRAILING}>
                        <span className="flex items-center gap-3">
                            {busy && <Spinner size="md" />}
                            <Button variant="ghost" fit onClick={close} aria-label="Close search" className="hidden h-auto px-0 pointer-fine:flex">
                                <Kbd>esc</Kbd>
                            </Button>
                            <Button label="Cancel" variant="ghost" fit onClick={close} className="h-auto px-0 pointer-fine:hidden" />
                        </span>
                    </div>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain">
                {aiState.status !== "idle" ? (
                    <AiSearchResults
                        state={aiState}
                        options={results}
                        onChoose={choose}
                        onApply={applyParams}
                        onRetry={() => void runAi(aiState.request)}
                    />
                ) : (
                    <CommandList label="Search suggestions" className="p-2">
                        {groups.map((group) => (
                            <CommandGroup
                                key={group.key}
                                heading={group.showLabel ? <SearchGroupHeading label={group.label} /> : undefined}
                                className="relative pb-1"
                            >
                                {group.action && (
                                    <span className="absolute right-3 top-3 flex h-4 items-center">
                                        <Button
                                            label={group.action.label}
                                            variant="ghost"
                                            fit
                                            onClick={group.action.onClick}
                                            className="h-auto px-0 text-xs text-muted-foreground hover:text-foreground"
                                        />
                                    </span>
                                )}
                                {group.options.map((option) => (
                                    <SearchOption key={option.id} value={option.id} onSelect={() => choose(option)}>
                                        <Suggestion option={option} understood={result.understood} />
                                    </SearchOption>
                                ))}
                            </CommandGroup>
                        ))}
                    </CommandList>
                )}
            </div>

            <p className="sr-only" aria-live="polite">{announcement}</p>

            <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                {resultsView && aiState.status === "done" ? (
                    <RefineBar key={aiState.sessionToken} parsed={resultsView.parsed} onRefine={applyParams} />
                ) : (
                    <>
                        <div className="hidden items-center gap-4 text-xs text-muted-foreground pointer-fine:flex">
                            {KEY_HINTS.map((hint) => (
                                <span key={hint.label} className="flex items-center gap-1.5">
                                    {hint.keys.map((key) => <Kbd key={key}>{key}</Kbd>)}
                                    {hint.label}
                                </span>
                            ))}
                        </div>
                        <Button variant="ghost" fit onClick={() => navigateTo("/studios")} className="ml-auto h-auto gap-1.5 px-0 text-xs text-foreground hover:underline">
                            Browse all studios
                            <IoArrowForward aria-hidden />
                        </Button>
                    </>
                )}
            </div>
        </Command>
    );
}

export default function SpotlightSearch() {
    const pathname = usePathname();
    const isOpen = useUIStore((state) => state.modals.spotlight);
    const onOpen = useUIStore((state) => state.onOpen);
    const onClose = useUIStore((state) => state.onClose);
    const pathRef = useRef(pathname);

    const open = useCallback(() => onOpen("spotlight"), [onOpen]);
    const close = useCallback(() => onClose("spotlight"), [onClose]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const isShortcut = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
            const isSlash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTypingTarget(event.target);
            if (!isShortcut && !isSlash) return;
            event.preventDefault();
            open();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open]);

    useKeyboardInset(isOpen);

    useEffect(() => {
        if (pathRef.current === pathname) return;
        pathRef.current = pathname;
        close();
    }, [pathname, close]);

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(next) => !next && close()}
            overlayClassName="bg-foreground/20"
            onClick={(event) => {
                if (event.target === event.currentTarget) close();
            }}
            className="inset-x-0 top-(--vv-top,0px) bottom-(--vv-bottom,0px) w-full translate-x-0 translate-y-0 sm:p-6 data-[state=closed]:animate-none data-[state=open]:animate-none"
        >
            <SpotlightPanel close={close} />
        </Dialog>
    );
}
