"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { FiAlertCircle, FiDollarSign, FiList, FiMessageSquare, FiUsers } from "react-icons/fi";
import { toast } from "sonner";

import { setSpotEnabledAction } from "@/app/actions/adminSpotActions";
import AdminFilterBar from "@/components/admin/AdminFilterBar";
import AdminPage from "@/components/admin/AdminPage";
import AdminTabs from "@/components/admin/AdminTabs";
import SpotTableHeader from "@/components/admin/spot/SpotTableHeader";
import Modal from "@/components/modals/Modal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert";
import Select, { type SelectOption } from "@/components/ui/Select";
import StatCard, { StatGrid } from "@/components/ui/StatCard";
import Switch from "@/components/ui/Switch";
import { EmptyTable, Table, TableBody, TableCell, TablePagination, TableRow } from "@/components/ui/Table";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import type { SpotDashboard } from "@/lib/admin/spotDashboard";
import { SPOT_COLUMNS, SPOT_RANGES, SPOT_TABS, type SpotColumn, type SpotTab } from "@/lib/admin/spotRanges";
import { formatISTDateTime, formatNumber, formatPercent, formatUSD } from "@/lib/utils";

const SPOT_PATH = "/admin/dashboard/spot";
const NUMBER_CELL = "text-right tabular-nums";
const RANGE_OPTIONS: SelectOption[] = SPOT_RANGES.map((days) => ({ value: String(days), label: `Last ${days} days` }));

const usdOrUnknown = (amount: number | null) => (amount === null ? "Unknown price" : formatUSD(amount));
const percentOrDash = (ratio: number | null) => (ratio === null ? "—" : formatPercent(ratio));

function DashboardTable({ id, title, columns, empty, children, footer }: {
    id: string;
    title: string;
    columns: SpotColumn[];
    empty: string | null;
    children: ReactNode;
    footer: ReactNode;
}) {
    return (
        <section aria-labelledby={id} className="flex min-h-0 flex-1 flex-col">
            <h2 id={id} className="sr-only">{title}</h2>
            {empty ? (
                <EmptyTable label={empty} />
            ) : (
                <Table footer={footer}>
                    <SpotTableHeader columns={columns} />
                    <TableBody>{children}</TableBody>
                </Table>
            )}
        </section>
    );
}

type Props = { data: SpotDashboard; tab: SpotTab; page: number; pageSize: number };

export default function SpotDashboardClient({ data, tab, page, pageSize }: Props) {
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

    const hrefFor = (days: number, nextTab: SpotTab) => `${SPOT_PATH}?days=${days}&tab=${nextTab}`;
    const pageHref = (target: number, size = pageSize) => `${hrefFor(data.days, tab)}&page=${target}&pageSize=${size}`;
    const pageRows = <T,>(rows: T[]) => rows.slice((page - 1) * pageSize, page * pageSize);
    const pagination = (total: number, label: string) => (
        <TablePagination
            page={page}
            pageSize={pageSize}
            total={total}
            pageSizeOptions={[...ADMIN_PAGE_SIZES]}
            label={label}
            hrefForPage={(target, size) => pageHref(target, size || pageSize)}
            onPageSizeChange={(size) => router.push(pageHref(1, size))}
        />
    );
    const rangeOption = RANGE_OPTIONS.find((option) => option.value === String(data.days));
    const tabCounts: Record<SpotTab, number> = { tools: data.tools.length, spend: data.spend.length, handoffs: data.handoffs };

    return (
        <AdminPage
            stats={(
            <StatGrid columns={4}>
                <StatCard icon={FiMessageSquare} tone="info" label="Conversations" value={formatNumber(data.conversations)} subtext={`${turnsPerConversation} turns per chat`} />
                <StatCard icon={FiUsers} tone="warning" label="Handed to the team" value={formatNumber(data.handoffs)} subtext={`${percentOrDash(handoffRate)} of chats`} />
                <StatCard icon={FiList} tone="success" label="Shortlists shared" value={formatNumber(data.shortlists)} subtext="Studio lists sent to customers" />
                <StatCard
                    icon={FiDollarSign}
                    tone="neutral"
                    label="Spot spend"
                    value={data.trackingSince ? usdOrUnknown(data.spotUsd) : "—"}
                    subtext={data.trackingSince ? `${percentOrDash(data.spotCacheHitRate)} read from cache` : "Recorded from the next chat on"}
                />
            </StatGrid>
            )}
            toolbar={(
            <AdminFilterBar
                tabs={(
                    <AdminTabs
                        activeId={tab}
                        ariaLabel="Spot views"
                        items={SPOT_TABS.map((item) => ({ id: item.id, label: item.label, count: tabCounts[item.id], href: hrefFor(data.days, item.id) }))}
                    />
                )}
            >
                <div className="w-full sm:w-44">
                    <Select
                        options={RANGE_OPTIONS}
                        value={rangeOption}
                        onChange={(option) => option && router.push(hrefFor(Number((option as SelectOption).value), tab))}
                        size="sm"
                        isSearchable={false}
                        aria-label="Time range"
                    />
                </div>
                <label htmlFor="spot-enabled" className="flex min-h-9 shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-lg border border-border bg-background px-3">
                    <span className="text-sm font-medium text-foreground">{live ? "Spot on" : "Spot off"}</span>
                    <Switch
                        id="spot-enabled"
                        aria-label="Spot assistant"
                        checked={switchedOn}
                        disabled={isSaving || !data.keyConfigured}
                        tone="success"
                        onChange={(checked) => (checked ? save(true) : setConfirmingOff(true))}
                    />
                </label>
            </AdminFilterBar>
            )}
        >
            {!data.keyConfigured && (
                <Alert variant="destructive">
                    <FiAlertCircle />
                    <AlertTitle>Spot can&apos;t run: the Anthropic API key isn&apos;t set</AlertTitle>
                    <AlertDescription>Add ANTHROPIC_API_KEY to the server environment. Until then Spot stays off whatever the switch says.</AlertDescription>
                </Alert>
            )}

            {tab === "tools" && <DashboardTable
                id="spot-tools"
                title="Tools"
                columns={SPOT_COLUMNS.tools}
                empty={data.tools.length ? null : "Spot hasn't used any tools in this period."}
                footer={pagination(data.tools.length, "tools")}
            >
                {pageRows(data.tools).map((tool) => (
                    <TableRow key={tool.tool}>
                        <TableCell>{tool.label}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(tool.calls)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatPercent(tool.rejectedRate)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatPercent(tool.errorRate)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(tool.averageMs)} ms</TableCell>
                    </TableRow>
                ))}
            </DashboardTable>}

            {tab === "spend" && <DashboardTable
                id="spot-spend"
                title="AI spend by feature"
                columns={SPOT_COLUMNS.spend}
                empty={data.spend.length ? null : "No AI usage recorded in this period."}
                footer={pagination(data.spend.length, "features")}
            >
                {pageRows(data.spend).map((row) => (
                    <TableRow key={row.feature}>
                        <TableCell>{row.label}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.inputTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.cacheReadTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.cacheWriteTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{formatNumber(row.tokens.outputTokens)}</TableCell>
                        <TableCell className={NUMBER_CELL}>{usdOrUnknown(row.usd)}</TableCell>
                    </TableRow>
                ))}
            </DashboardTable>}

            {tab === "handoffs" && <DashboardTable
                id="spot-handoffs"
                title="Recent hand-offs"
                columns={SPOT_COLUMNS.handoffs}
                empty={data.recentHandoffs.length ? null : "No chats were handed to the team in this period."}
                footer={pagination(data.handoffs, "hand-offs")}
            >
                {data.recentHandoffs.map((handoff) => (
                    <TableRow key={handoff.id}>
                        <TableCell className="whitespace-nowrap">{formatISTDateTime(handoff.at)}</TableCell>
                        <TableCell>{handoff.channel === "WHATSAPP" ? "WhatsApp" : "Website"}</TableCell>
                        <TableCell className={NUMBER_CELL}>{handoff.turns}</TableCell>
                        <TableCell>{handoff.reason || "—"}</TableCell>
                    </TableRow>
                ))}
            </DashboardTable>}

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
        </AdminPage>
    );
}
