export const SPOT_RANGES = [7, 30, 90] as const;
export type SpotRange = (typeof SPOT_RANGES)[number];

export const resolveSpotRange = (value: unknown): SpotRange =>
    SPOT_RANGES.find((range) => String(range) === value) ?? 30;

export const SPOT_TABS = [
    { id: "tools", label: "Tools" },
    { id: "spend", label: "AI spend" },
    { id: "handoffs", label: "Hand-offs" },
] as const;
export type SpotTab = (typeof SPOT_TABS)[number]["id"];

export type SpotColumn = { label: string; numeric?: boolean };

export const SPOT_COLUMNS: Record<SpotTab, SpotColumn[]> = {
    tools: [{ label: "Tool" }, { label: "Calls", numeric: true }, { label: "Bad input", numeric: true }, { label: "Errors", numeric: true }, { label: "Average time", numeric: true }],
    spend: [
        { label: "Feature" },
        { label: "Input", numeric: true },
        { label: "Cache reads", numeric: true },
        { label: "Cache writes", numeric: true },
        { label: "Output", numeric: true },
        { label: "Cost", numeric: true },
    ],
    handoffs: [{ label: "When" }, { label: "Channel" }, { label: "Turns", numeric: true }, { label: "Reason" }],
};

export const resolveSpotTab = (value: unknown): SpotTab => SPOT_TABS.find((tab) => tab.id === value)?.id ?? "tools";
