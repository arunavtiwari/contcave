export const SPOT_RANGES = [7, 30, 90] as const;
export type SpotRange = (typeof SPOT_RANGES)[number];

export const resolveSpotRange = (value: unknown): SpotRange =>
    SPOT_RANGES.find((range) => String(range) === value) ?? 30;
