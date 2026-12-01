/**
 * Tints for cards, badges and icons. The brand is monochrome with one accent (emerald, shared
 * with "Verified"), so every slot is neutral; colour comes from photography, not decoration.
 */
export const TONES = [
    { soft: "bg-muted", solid: "bg-foreground", text: "text-foreground", ring: "ring-border" },
] as const;

export const toneAt = (i: number) => TONES[((i % TONES.length) + TONES.length) % TONES.length];
