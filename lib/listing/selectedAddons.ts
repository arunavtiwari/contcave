export type AddonItem = { name?: string; price: number; qty: number };

const toNum = (v: unknown, def = 0) => {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string") {
        const n = Number(v.replace(/[^\d.+-]/g, ""));
        return Number.isFinite(n) ? n : def;
    }
    return def;
};

export const normalizeAddons = (input: unknown): AddonItem[] => {
    const base = Array.isArray(input) ? input : input && typeof input === "object" ? (Object.values(input as Record<string, unknown>) as unknown[]) : [];
    return base
        .map((a: unknown) => {
            const item = a as Record<string, unknown>;
            return {
                name: typeof item?.name === 'string' ? item.name : undefined,
                price: Math.max(0, toNum(item?.price, 0)),
                qty: Math.max(0, toNum(item?.qty, 0))
            };
        })
        .filter((a) => a.price >= 0 && a.qty > 0);
};

const addonsSig = (arr: AddonItem[]) =>
    arr.map((a) => `${a.name ?? ""}|${a.price}|${a.qty}`).sort().join(",");

export const keepUnchangedAddons = (current: AddonItem[], next: AddonItem[]) =>
    addonsSig(current) === addonsSig(next) ? current : next;
