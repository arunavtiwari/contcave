"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { FiAlertCircle } from "react-icons/fi";
import { toast } from "sonner";

import { setSpotEnabledAction } from "@/app/actions/adminSpotActions";
import Modal from "@/components/modals/Modal";
import Callout from "@/components/ui/Callout";
import { NavTabs } from "@/components/ui/NavTabs";
import StatCard, { StatGrid } from "@/components/ui/StatCard";
import Switch from "@/components/ui/Switch";
import { EmptyTable, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import type { SpotDashboard } from "@/lib/admin/spotDashboard";
import { SPOT_RANGES } from "@/lib/admin/spotRanges";
import { formatISTDate, formatISTDateTime, formatNumber, formatPercent, formatUSD } from "@/lib/utils";

const SPOT_PATH = "/admin/dashboard/spot";
const NUMBER_CELL = "text-right tabular-nums";

const usdOrUnknown = (amount: number | null) => (amount === null ? "Unknown price" : formatUSD(amount));
const percentOrDash = (ratio: number | null) => (ratio === null ? "—" : formatPercent(ratio));

type Column = { label: string; numeric?: boolean };

function DashboardTable({ id, title, columns, empty, children, note }: {
    id: string;
    title: string;
    columns: Column[];
    empty: string | null;
    children: ReactNode;
    note?: ReactNode;
}) {
    return (
        <section aria-labelledby={id} className="space-y-3">
            <h2 id={id} className="text-sm font-semibold text-foreground">{title}</h2>
            {empty ? (
                <EmptyTable label={empty} />
            ) : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            {columns.map((column) => (
                                <TableHead key={column.label} className={column.numeric ? "text-right" : undefined}>{column.label}</TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>{children}</TableBody>
                </Table>
            )}
            {note}
        </section>
    );
}

export default function SpotDashboardClient({ data }: { data: SpotDashboard }) {
    const router = useRouter();
    const [switchedOn, setSwitchedOn] = useState(data.switchedOn);
    const [confirmingOff, setConfirmingOff] = useState(false);
    const [isSaving, startSaving] = useTransition();

    const save = (enabled: boolean) => startSaving(async () => {
        const result = await setSpotEnabledAction({ enabled });
        if (!result.success) {
            toast.error(result.error || "Couldn't change Spot");
            return;
        }
        setSwitchedOn(enabled);
        setConfirmingOff(false);
        toast.success(enabled ? "Spot is on" : "Spot is off");
        router.refresh();
    });

    const live = switchedOn && data.keyConfigured;
    const turnsPerConversation = data.conversations > 0 ? (data.turns / data.conversations).toFixed(1) : "—";
    const handoffRate = data.conversations > 0 ? data.handoffs / data.conversations : null;

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <NavTabs
                    ariaLabel="Time range"
                    activeId={String(data.days)}
                    items={SPOT_RANGES.map((days) => ({ id: String(days), label: `${days} days`, href: `${SPOT_PATH}?days=${days}` }))}
                />
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-2.5 sm:justify-start">
                    <div className="whitespace-nowrap">
                        <p className="text-sm font-medium text-foreground">{live ? "Spot is on" : "Spot is off"}</p>
                        <p className="text-xs text-muted-foreground">
                            {data.lastChange
                                ? `Changed ${formatISTDate(data.lastChange.updatedAt, { day: "numeric", month: "short" })}${data.lastChange.updatedBy ? ` by ${data.lastChange.updatedBy}` : ""}`
                                : "Visible to customers"}
                        </p>
                    </div>
                    <div className="shrink-0">
                        <Switch
                            id="spot-enabled"
                            aria-label="Spot assistant"
                            checked={switchedOn}
                            disabled={isSaving || !data.keyConfigured}
                            tone="success"
                            onChange={(checked) => (checked ? save(true) : setConfirmingOff(true))}
                        />
                    </div>
                </div>
            </div>

            {!data.keyConfigured && (
                <Callout icon={FiAlertCircle} title="Spot can't run: the Anthropic API key isn't set">
                    Add ANTHROPIC_API_KEY to the server environment. Until then Spot stays off whatever the switch says.
                </Callout>
            )}

            <StatGrid columns={4}>
                <StatCard label="Conversations" value={formatNumber(data.conversations)} subtext={`${turnsPerConversation} turns per chat`} />
                <StatCard label="Handed to the team" value={formatNumber(data.handoffs)} subtext={`${percentOrDash(handoffRate)} of chats`} />
                <StatCard label="Shortlists shared" value={formatNumber(data.shortlists)} subtext="Studio lists sent to customers" />
                <StatCard
                    label="Spot spend"
                    value={data.trackingSince ? usdOrUnknown(data.spotUsd) : "—"}
                    subtext={data.trackingSince ? `Estimated, ${percentOrDash(data.spotCacheHitRate)} read from cache` : "Recorded from the next chat on"}
                />
            </StatGrid>

            <DashboardTable
                id="spot-tools"
                title="Tools"
                columns={[{ label: "Tool" }, { label: "Calls", numeric: true }, { label: "Bad input", numeric: true }, { label: "Errors", numeric: true }, { label: "Average time", numeric: true }]}
                empty={data.tools.length ? null : "Spot hasn't used any tools in this period."}
            >
                {data.tools.map((tool) => (
                    <TableRow key={tool.tool}>
                        <TableCell>{tool.label}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(tool.calls)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatPercent(tool.rejectedRate)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatPercent(tool.errorRate)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(tool.averageMs)} ms</TableCell>
                    </TableRow>
                ))}
            </DashboardTable>

            <DashboardTable
                id="spot-spend"
                title="AI spend by feature"
                columns={[
                    { label: "Feature" },
                    { label: "Input", numeric: true },
                    { label: "Cache reads", numeric: true },
                    { label: "Cache writes", numeric: true },
                    { label: "Output", numeric: true },
                    { label: "Cost", numeric: true },
                ]}
                empty={data.spend.length ? null : "No AI usage recorded in this period."}
                note={
                    <p className="text-xs text-muted-foreground">
                        Token counts are what Claude reports for each request, priced at Anthropic&apos;s published rates (checked {formatISTDate(data.pricesCheckedOn)}).
                        Anthropic&apos;s invoice is final.{data.trackingSince ? ` Tracking started ${formatISTDate(data.trackingSince)}.` : ""}
                    </p>
                }
            >
                {data.spend.map((row) => (
                    <TableRow key={row.feature}>
                        <TableCell>{row.label}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.inputTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.cacheReadTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.cacheWriteTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.outputTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{usdOrUnknown(row.usd)}</TableCell>
                    </TableRow>
                ))}
            </DashboardTable>

            <DashboardTable
                id="spot-handoffs"
                title="Recent hand-offs"
                columns={[{ label: "When" }, { label: "Channel" }, { label: "Turns", numeric: true }, { label: "Reason" }]}
                empty={data.recentHandoffs.length ? null : "No chats were handed to the team in this period."}
            >
                {data.recentHandoffs.map((handoff) => (
                    <TableRow key={`${handoff.at}-${handoff.turns}`}>
                        <TableCell className="whitespace-nowrap">{formatISTDateTime(handoff.at)}</TableCell>
                        <TableCell>{handoff.channel === "WHATSAPP" ? "WhatsApp" : "Website"}</TableCell>
                        <TableCell className={NUMBER_CELL}>{handoff.turns}</TableCell>
                        <TableCell>{handoff.reason || "—"}</TableCell>
                    </TableRow>
                ))}
            </DashboardTable>

            <Modal
                isOpen={confirmingOff}
                onCloseAction={() => !isSaving && setConfirmingOff(false)}
                onSubmitAction={() => save(false)}
                title="Turn off Spot?"
                actionLabel={isSaving ? "Turning off..." : "Turn off"}
                secondaryActionLabel="Cancel"
                secondaryActionAction={() => setConfirmingOff(false)}
                disabled={isSaving}
                body={<p className="text-sm text-muted-foreground">The Plan my shoot button and chat disappear for every visitor straight away. You can turn Spot back on at any time.</p>}
            />
        </div>
    );
}
