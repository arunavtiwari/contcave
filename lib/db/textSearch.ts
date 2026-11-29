export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const containsText = (term: string) => ({ contains: escapeRegex(term), mode: "insensitive" as const });
