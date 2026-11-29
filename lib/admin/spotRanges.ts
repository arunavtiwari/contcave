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

export const resolveSpotTab = (value: unknown): SpotTab => SPOT_TABS.find((tab) => tab.id === value)?.id ?? "tools";
