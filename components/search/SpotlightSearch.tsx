"use client";

import { Command, CommandInput, CommandList } from "cmdk";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { IconType } from "react-icons";
import { BiSearch } from "react-icons/bi";
import { IoArrowForward, IoSparkles, IoTimeOutline } from "react-icons/io5";
import { LuMapPin, LuShapes } from "react-icons/lu";

import { logSearchEventAction } from "@/app/actions/searchActions";
import ListingTypeBadge from "@/components/listing/ListingTypeBadge";
import AiSearchResults, { type ResultOption, resultOptions } from "@/components/search/AiSearchResults";
import RefineBar from "@/components/search/RefineBar";
import SearchGroup from "@/components/search/SearchGroup";
import SearchOption from "@/components/search/SearchOption";
import SearchRow from "@/components/search/SearchRow";
import StudioThumb from "@/components/search/StudioThumb";
import Button from "@/components/ui/Button";
import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import { INPUT_LEADING, INPUT_TRAILING, inputControl, inputVariants } from "@/components/ui/Input";
import Kbd from "@/components/ui/Kbd";
import Pill from "@/components/ui/Pill";
import Skeleton from "@/components/ui/Skeleton";
import Spinner from "@/components/ui/Spinner";
import { useAiSearch } from "@/hooks/useAiSearch";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { MD_BREAKPOINT, useMediaQuery } from "@/hooks/useMediaQuery";
import { useSearchStart } from "@/hooks/useSearchStart";
import useUIStore from "@/hooks/useUIStore";
import { trackSearch } from "@/lib/analytics/tracking";
import { SEARCH_CONFIG } from "@/lib/search/config";
import type { SearchStart, SearchStartItem, StudioSuggestion, SuggestResult } from "@/lib/search/types";
import { cn } from "@/lib/utils";

const RECENT_KEY = "contcave.recentSearches";
const EMPTY_RESULT: SuggestResult = { understood: [], studios: [] };
const KEY_HINTS = [
    { keys: ["↑", "↓"], label: "to move" },
    { keys: ["↵"], label: "to open" },
];

type SuggestOption =
    | { kind: "search"; id: string; query: string }
    | { kind: "recent"; id: string; query: string }
    | { kind: "place"; id: string; place: SearchStartItem; icon: IconType }
    | { kind: "studio"; id: string; studio: StudioSuggestion };

type Option = SuggestOption | ResultOption;

type OptionGroup = {
    key: string;
    label?: string;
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
    if (option.kind === "place") {
        const { place, icon: Icon } = option;
        return (
            <SearchRow
                media={<StudioThumb image={place.image} />}
                title={<span className="truncate">{place.title}</span>}
                detail={place.detail}
                trailing={<Icon size={16} className="shrink-0 text-foreground/70" aria-hidden />}
            />
        );
    }

    if (option.kind === "studio") {
        const { studio } = option;
        return (
            <SearchRow
                media={<StudioThumb image={studio.image} />}
                title={(
                    <>
                        <span className="truncate">{studio.title}</span>
                        <ListingTypeBadge listingType={studio.listingType} />
                    </>
                )}
                detail={studio.subtitle}
                trailing={studio.price && <span className="shrink-0 text-[13px] font-medium text-foreground">{studio.price}</span>}
            />
        );
    }

    if (option.kind === "search") {
        return (
            <SearchRow
                media={<StudioThumb icon={IoSparkles} />}
                title={<span className="truncate">Search “{option.query}” with AI</span>}
                detail={understood.length > 0 ? (
                    <span className="mt-1 flex flex-wrap gap-1">
                        {understood.map((value) => (
                            <Pill key={value} size="xs" variant="outline" label={value} className="rounded-full px-2 text-foreground/70 tracking-normal" />
                        ))}
                    </span>
                ) : "Matches your date, budget, crew and space needs"}
                trailing={<EnterHint />}
            />
        );
    }

    return (
        <SearchRow
            media={<StudioThumb icon={IoTimeOutline} />}
            title={<span className="truncate">{option.query}</span>}
            trailing={<EnterHint />}
        />
    );
}

function StartSkeleton() {
    return (
        <div className="rounded-xl bg-muted p-1" aria-hidden>
            <div className="px-2.5 pb-2 pt-3"><Skeleton className="h-4 w-32 rounded-md" /></div>
            {Array.from({ length: SEARCH_CONFIG.start.types }, (_, index) => (
                <div key={index} className="flex min-h-14 items-center gap-3 px-2.5">
                    <Skeleton className="h-9 w-12 rounded-lg" />
                    <div className="space-y-2">
                        <Skeleton className="h-3.5 w-40 rounded-md" />
                        <Skeleton className="h-3 w-28 rounded-md" />
                    </div>
                </div>
            ))}
        </div>
    );
}

function QuickSearches({ onSearch }: { onSearch: (query: string) => void }) {
    return (
        <div role="group" aria-label="Suggested searches" className="flex shrink-0 overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {SEARCH_CONFIG.quickSearches.map((item) => (
                <Button
                    key={item}
                    label={item}
                    variant="ghost"
                    fit
                    onClick={() => onSearch(item)}
                    className="h-12 shrink-0 whitespace-nowrap px-3 text-[13px] text-foreground/70 hover:bg-transparent hover:text-foreground"
                />
            ))}
        </div>
    );
}

type SpotlightPanelProps = { start: SearchStart | null; startLoading: boolean; close: () => void };

/** The palette's contents. Mounted on each open, so every search starts from a clean slate. */
function SpotlightPanel({ start, startLoading, close }: SpotlightPanelProps) {
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement>(null);
    const isWide = useMediaQuery(MD_BREAKPOINT);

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
        const placeOptions = (key: string, items: SearchStartItem[] | undefined, icon: IconType): SuggestOption[] =>
            (items ?? []).map((place) => ({ kind: "place", id: `${key}-${place.href}`, place, icon }));

        const visible: OptionGroup[] = hasQuery
            ? [
                { key: "ai", options: [{ kind: "search", id: "search", query: trimmed }] },
                {
                    key: "studios",
                    label: "Studios",
                    options: result.studios.map((studio) => ({ kind: "studio", id: `studio-${studio.id}`, studio })),
                },
            ]
            : [
                {
                    key: "recent",
                    label: "Recent",
                    options: recent.map((item, index) => ({ kind: "recent", id: `recent-${index}`, query: item })),
                    action: { label: "Clear", onClick: clearRecent },
                },
                { key: "types", label: "Popular searches", options: placeOptions("type", start?.types, LuShapes) },
                { key: "cities", label: "Cities", options: placeOptions("city", start?.cities, LuMapPin) },
            ];
        return visible.filter((group) => group.options.length > 0);
    }, [hasQuery, recent, clearRecent, start, result.studios, trimmed]);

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
        if (option.kind === "place") return navigateTo(option.place.href);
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
            className="flex h-full w-full flex-col overflow-hidden bg-background transition duration-200 ease-out starting:translate-y-2 starting:opacity-0 sm:mx-auto sm:mt-[10vh] sm:h-auto sm:max-h-[min(44rem,80dvh)] sm:max-w-170 sm:rounded-2xl sm:border sm:border-border"
        >
            <DialogTitle className="sr-only">Search studios</DialogTitle>

            <div className="shrink-0 border-b border-border">
                <div className={cn(inputVariants({ size: "lg" }), "h-13.5 rounded-none border-0 bg-transparent")}>
                    <div className={cn(INPUT_LEADING, "pl-4 text-foreground")}>
                        {inResults ? <IoSparkles size={18} aria-hidden /> : <BiSearch size={18} aria-hidden />}
                    </div>
                    <CommandInput
                        ref={inputRef}
                        enterKeyHint="search"
                        inputMode="search"
                        placeholder={`${isWide ? SEARCH_CONFIG.prompt : SEARCH_CONFIG.promptShort}…`}
                        value={query}
                        maxLength={SEARCH_CONFIG.maxQueryLength}
                        onValueChange={onQueryChange}
                        className={cn(inputControl("lg", true), "pl-3")}
                    />
                    <div className={cn(INPUT_TRAILING, "pr-4")}>
                        <span className="flex items-center gap-3">
                            {busy && <Spinner size="md" />}
                            <Button variant="ghost" fit onClick={close} aria-label="Close search" className="hidden h-auto px-0 pointer-fine:flex">
                                <Kbd>Esc</Kbd>
                            </Button>
                            <Button label="Cancel" variant="ghost" fit onClick={close} className="h-11 px-0 pointer-fine:hidden" />
                        </span>
                    </div>
                </div>
            </div>

            {!inResults && !hasQuery && <QuickSearches onSearch={runSearch} />}

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {aiState.status !== "idle" ? (
                    <AiSearchResults
                        state={aiState}
                        options={results}
                        onChoose={choose}
                        onApply={applyParams}
                        onRetry={() => void runAi(aiState.request)}
                    />
                ) : (
                    <CommandList
                        label="Search suggestions"
                        className={cn("px-1.5 pb-1.5 [&>div]:space-y-1.5", hasQuery && "pt-1.5")}
                    >
                        {groups.map((group) => (
                            <SearchGroup key={group.key} label={group.label} action={group.action}>
                                {group.options.map((option) => (
                                    <SearchOption key={option.id} value={option.id} onSelect={() => choose(option)}>
                                        <Suggestion option={option} understood={result.understood} />
                                    </SearchOption>
                                ))}
                            </SearchGroup>
                        ))}
                        {!hasQuery && startLoading && <StartSkeleton />}
                    </CommandList>
                )}
            </div>

            <p className="sr-only" aria-live="polite">{announcement}</p>

            <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-1.5">
                {resultsView && aiState.status === "done" ? (
                    <RefineBar key={aiState.sessionToken} parsed={resultsView.parsed} onRefine={applyParams} />
                ) : (
                    <>
                        <div className="hidden items-center gap-4 text-[13px] text-foreground/70 pointer-fine:flex">
                            {KEY_HINTS.map((hint) => (
                                <span key={hint.label} className="flex items-center gap-1.5">
                                    {hint.keys.map((key) => <Kbd key={key}>{key}</Kbd>)}
                                    {hint.label}
                                </span>
                            ))}
                        </div>
                        <Button variant="ghost" fit onClick={() => navigateTo("/studios")} className="ml-auto h-7 gap-1.5 px-0 text-[13px] text-foreground hover:bg-transparent hover:underline pointer-coarse:h-11">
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
    const start = useSearchStart(isOpen);

    useEffect(() => {
        if (pathRef.current === pathname) return;
        pathRef.current = pathname;
        close();
    }, [pathname, close]);

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(next) => !next && close()}
            onClick={(event) => {
                if (event.target === event.currentTarget) close();
            }}
            className="inset-x-0 top-(--vv-top,0px) bottom-(--vv-bottom,0px) w-full translate-x-0 translate-y-0 sm:p-6 data-[state=closed]:animate-none data-[state=open]:animate-none"
        >
            <SpotlightPanel start={start.data} startLoading={start.status === "loading"} close={close} />
        </Dialog>
    );
}
