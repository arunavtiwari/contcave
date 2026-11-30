"use client";

import { type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { FiAlertCircle } from "react-icons/fi";
import {
    LuArrowUp,
    LuCalendarDays,
    LuCamera,
    LuChevronRight,
    LuClock,
    LuMapPin,
    LuMic,
    LuShirt,
    LuSparkles,
    LuSquarePen,
    LuUsers,
    LuWallet,
    LuX,
} from "react-icons/lu";
import ReactMarkdown from "react-markdown";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import { floatingButton } from "@/components/ui/floatingButton";
import Pill from "@/components/ui/Pill";
import Sheet from "@/components/ui/Sheet";
import ShimmerText from "@/components/ui/ShimmerText";
import Textarea from "@/components/ui/Textarea";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import useSmoothText from "@/hooks/useSmoothText";
import useUIStore from "@/hooks/useUIStore";
import { isSiteUrl } from "@/lib/spot/guardrails";
import type { SpotBrief } from "@/lib/spot/types";
import { MAX_USER_MESSAGE_LENGTH,SPOT_NAME } from "@/lib/spot/types";
import { pluralize } from "@/lib/strings";
import { cn, formatINR } from "@/lib/utils";

import SpotCardView, { prettyDate } from "./SpotCards";
import { type PendingReply, useSpot } from "./useSpot";

const STARTERS = [
    { icon: LuCamera, title: "Product shoot", prompt: "I need a studio for a product shoot in Delhi this weekend" },
    { icon: LuShirt, title: "Fashion lookbook", prompt: "Looking for a fashion shoot studio in Mumbai with natural light" },
    { icon: LuMic, title: "Podcast recording", prompt: "I want to record a podcast for 2 hours in Delhi NCR" },
    { icon: LuWallet, title: "Plan within a budget", prompt: "Help me plan a half-day shoot within a ₹30,000 budget" },
];

const COMPOSER_MAX_HEIGHT = 140;
const DESKTOP_PANEL = "(min-width: 640px)";

const MARKDOWN_ELEMENTS = ["p", "strong", "em", "ul", "ol", "li", "a", "br"];

function RichText({ text }: { text: string }) {
    return (
        <div className="prose prose-sm max-w-none text-foreground prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5 prose-strong:text-foreground prose-a:text-foreground prose-a:underline-offset-4">
            <ReactMarkdown
                allowedElements={MARKDOWN_ELEMENTS}
                unwrapDisallowed
                skipHtml
                components={{
                    a: ({ href, children }) =>
                        href && isSiteUrl(href) ? (
                            <a href={href} target="_blank" rel="noopener">
                                {children}
                            </a>
                        ) : (
                            <>{children}</>
                        ),
                }}
            >
                {text}
            </ReactMarkdown>
        </div>
    );
}

function Mark({ size }: { size: number }) {
    return (
        <span className="flex shrink-0 items-center justify-center rounded-full bg-foreground text-background" style={{ width: size, height: size }} aria-hidden>
            <LuSparkles size={Math.round(size * 0.48)} />
        </span>
    );
}

function TypingDots() {
    return (
        <span className="inline-flex items-center gap-1" aria-hidden>
            {[0, 1, 2].map((dot) => (
                <span key={dot} className="size-1 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: `${dot * 120}ms`, animationDuration: "900ms" }} />
            ))}
        </span>
    );
}

function BriefStrip({ brief }: { brief: SpotBrief }) {
    const budget = brief.budgetPerHour ? `${formatINR(brief.budgetPerHour)}/hr` : brief.budgetTotal ? formatINR(brief.budgetTotal) : null;
    const facts = [
        brief.shootType && { icon: LuCamera, label: brief.shootType },
        brief.city && { icon: LuMapPin, label: brief.city },
        brief.date && { icon: LuCalendarDays, label: prettyDate(brief.date) },
        brief.hours && { icon: LuClock, label: pluralize(brief.hours, "hr") },
        brief.people && { icon: LuUsers, label: `${brief.people} people` },
        budget && { icon: LuWallet, label: budget },
    ].filter((fact): fact is { icon: typeof LuCamera; label: string } => Boolean(fact));

    if (facts.length === 0) return null;
    return (
        <ul className="flex gap-1.5 overflow-x-auto border-b border-border px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Your brief so far">
            {facts.map(({ icon, label }) => (
                <li key={label} className="shrink-0">
                    <Pill size="sm" variant="outline" icon={icon} label={label} className="rounded-full capitalize tracking-normal text-foreground" />
                </li>
            ))}
        </ul>
    );
}

function AssistantReply({ text, cards, status, streaming, onAsk, disabled }: PendingReply & { streaming: boolean; onAsk: (text: string) => void; disabled: boolean }) {
    const waiting = streaming && !text && cards.length === 0;
    const shownText = useSmoothText(text, streaming);
    return (
        <div className="space-y-3">
            {cards.map((card, index) => (
                <div key={`${card.type}-${index}`} className={cn(streaming && "animate-disclosure-in")}>
                    <SpotCardView card={card} onAsk={onAsk} disabled={disabled} />
                </div>
            ))}
            {shownText && <RichText text={shownText} />}
            {streaming && (status || waiting) && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <TypingDots />
                    <ShimmerText>{status ?? "Thinking"}</ShimmerText>
                </p>
            )}
        </div>
    );
}

function Starters({ onPick }: { onPick: (prompt: string) => void }) {
    return (
        <div className="flex min-h-full flex-col justify-end gap-6">
            <div className="space-y-2">
                <Mark size={28} />
                <h3 className="pt-1 text-base font-semibold tracking-tight text-foreground">What are you shooting?</h3>
                <p className="text-sm leading-6 text-muted-foreground">I&apos;ll find studios that fit your budget, date and look, check live availability and plan the day.</p>
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {STARTERS.map(({ icon: Icon, title, prompt }) => (
                    <li key={title}>
                        <Button variant="ghost" onClick={() => onPick(prompt)} className="h-auto min-h-12 justify-start gap-3 rounded-none px-3.5 py-2 text-left font-normal">
                            <Icon size={16} className="shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium text-foreground">{title}</span>
                                <span className="block truncate text-xs text-muted-foreground">{prompt}</span>
                            </span>
                            <LuChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
                        </Button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

type PanelProps = { open: boolean; onOpenChange: (open: boolean) => void; onOpened: () => void; children: ReactNode };

function Panel({ open, onOpenChange, onOpened, children }: PanelProps) {
    const desktop = useMediaQuery(DESKTOP_PANEL);
    const focusComposer = (event: Event) => {
        event.preventDefault();
        onOpened();
    };
    return desktop ? (
        <Dialog
            open={open}
            onOpenChange={onOpenChange}
            modal={false}
            modalOnly
            onOpenAutoFocus={focusComposer}
            className="bottom-5 left-auto right-5 top-auto flex h-[min(600px,calc(100dvh-2.5rem))] w-[400px] translate-x-0 translate-y-0 flex-col overflow-hidden rounded-2xl border border-border bg-background"
        >
            {children}
        </Dialog>
    ) : (
        <Sheet open={open} onOpenChange={onOpenChange} onOpenAutoFocus={focusComposer} className="top-0 rounded-none">
            {children}
        </Sheet>
    );
}

export default function SpotWidget({ compact = false }: { compact?: boolean }) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState("");
    const chat = useSpot();
    const uiStore = useUIStore();
    const { restore, send, restored } = chat;

    const inputId = useId();
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const logRef = useRef<HTMLDivElement>(null);
    const stickToBottom = useRef(true);

    useEffect(() => {
        if (open && !restored) void restore();
    }, [open, restored, restore]);

    useLayoutEffect(() => {
        const log = logRef.current;
        if (log && stickToBottom.current) log.scrollTop = log.scrollHeight;
    }, [chat.messages, chat.pending, chat.suggestions, chat.error, open]);

    const onScroll = () => {
        const log = logRef.current;
        if (log) stickToBottom.current = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    };

    const resize = useCallback(() => {
        const input = inputRef.current;
        if (!input) return;
        input.style.height = "auto";
        const height = input.scrollHeight + input.offsetHeight - input.clientHeight;
        input.style.height = `${Math.min(height, COMPOSER_MAX_HEIGHT)}px`;
        input.style.overflowY = height > COMPOSER_MAX_HEIGHT ? "auto" : "hidden";
    }, []);
    useLayoutEffect(resize, [draft, open, resize]);

    const submit = useCallback(
        (text: string) => {
            if (!text.trim() || chat.busy) return;
            stickToBottom.current = true;
            setDraft("");
            void send(text);
        },
        [chat.busy, send]
    );

    const empty = chat.messages.length === 0 && !chat.pending;
    const canSend = Boolean(draft.trim()) && !chat.busy;

    return (
        <>
            <Button
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-hidden={open || undefined}
                tabIndex={open ? -1 : undefined}
                aria-label={`Plan your shoot with ${SPOT_NAME}, ContCave's AI assistant`}
                fit
                className={cn(
                    floatingButton(),
                    "px-0 text-sm font-medium transition-[opacity,transform] duration-200",
                    !compact && "sm:px-4",
                    open && "pointer-events-none scale-90 opacity-0"
                )}
            >
                <LuSparkles aria-hidden="true" className="size-5" />
                <span className={cn("hidden", !compact && "sm:inline")}>Plan my shoot</span>
            </Button>

            <Panel open={open} onOpenChange={setOpen} onOpened={() => inputRef.current?.focus({ preventScroll: true })}>
                <header className="flex items-center gap-2.5 border-b border-border py-2 pl-4 pr-1.5 pt-[max(0.5rem,env(safe-area-inset-top))]">
                    <Mark size={28} />
                    <div className="min-w-0 flex-1">
                        <DialogTitle className="text-sm font-semibold leading-5 text-foreground">{SPOT_NAME}</DialogTitle>
                        <p className="truncate text-xs leading-4 text-muted-foreground">ContCave&apos;s AI booking assistant</p>
                    </div>
                    {!empty && (
                        <Button
                            variant="ghost"
                            size="md"
                            rounded
                            icon={LuSquarePen}
                            aria-label="Start a new chat"
                            onClick={() => {
                                chat.reset();
                                setDraft("");
                                inputRef.current?.focus();
                            }}
                        />
                    )}
                    <Button variant="ghost" size="md" rounded icon={LuX} aria-label="Close chat" onClick={() => setOpen(false)} />
                </header>

                <BriefStrip brief={chat.brief} />

                <div
                    ref={logRef}
                    onScroll={onScroll}
                    role="log"
                    aria-live="polite"
                    aria-relevant="additions"
                    className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-color:var(--color-border)_transparent] [scrollbar-width:thin]"
                >
                    {empty ? (
                        <Starters onPick={submit} />
                    ) : (
                        <ol className="space-y-5">
                            {chat.messages.map((message) => (
                                <li key={message.id}>
                                    {message.role === "user" ? (
                                        <p className="ml-auto w-fit max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-br-md bg-muted px-3.5 py-2 text-sm leading-6 text-foreground">
                                            {message.text}
                                        </p>
                                    ) : (
                                        <AssistantReply text={message.text} cards={message.cards} status={null} streaming={false} onAsk={submit} disabled={chat.busy} />
                                    )}
                                </li>
                            ))}
                            {chat.pending && (
                                <li>
                                    <AssistantReply {...chat.pending} streaming onAsk={submit} disabled />
                                </li>
                            )}
                            {chat.error && (
                                <li>
                                    <Alert variant="destructive">
                                        <FiAlertCircle />
                                        <AlertTitle>{chat.error}</AlertTitle>
                                        {chat.signInRequired && (
                                            <AlertDescription>
                                                <Button label="Sign in" fit size="sm" onClick={() => uiStore.onOpen("login")} className="mt-2" />
                                            </AlertDescription>
                                        )}
                                    </Alert>
                                </li>
                            )}
                        </ol>
                    )}
                </div>

                <div className="space-y-2 border-t border-border px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5">
                    {chat.suggestions.length > 0 && !chat.busy && (
                        <ul className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Suggested replies">
                            {chat.suggestions.map((suggestion) => (
                                <li key={suggestion} className="shrink-0">
                                    <Button outline rounded fit label={suggestion} onClick={() => submit(suggestion)} className="h-8 px-3 text-xs font-normal pointer-coarse:h-11" />
                                </li>
                            ))}
                        </ul>
                    )}
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            submit(draft);
                        }}
                        className="relative"
                    >
                        <label htmlFor={inputId} className="sr-only">
                            Message {SPOT_NAME}
                        </label>
                        <Textarea
                            id={inputId}
                            ref={inputRef}
                            rows={1}
                            value={draft}
                            maxLength={MAX_USER_MESSAGE_LENGTH}
                            enterKeyHint="send"
                            onChange={(event) => setDraft(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                                    event.preventDefault();
                                    submit(draft);
                                }
                            }}
                            placeholder={chat.handedOff ? "Add anything else for the team" : `Message ${SPOT_NAME}`}
                            size="compact"
                            className="block resize-none rounded-2xl pr-12"
                            style={{ maxHeight: COMPOSER_MAX_HEIGHT }}
                        />
                        <Button
                            type="submit"
                            rounded
                            size="sm"
                            isIconOnly
                            icon={LuArrowUp}
                            disabled={!canSend}
                            aria-label="Send message"
                            className={cn("absolute bottom-1 right-1", !canSend && "bg-muted border-muted text-muted-foreground opacity-100")}
                        />
                    </form>
                </div>
            </Panel>
        </>
    );
}
