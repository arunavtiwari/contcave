/** A studio's GST registration type. ContCave takes regular registrations only: CGST s.10 bars composition-scheme businesses from selling services through an e-commerce operator. */
export const GST_SCHEMES = ["REGULAR", "COMPOSITION"] as const;
export type GstScheme = (typeof GST_SCHEMES)[number];

export const GST_SCHEME_QUESTION = "Is this GSTIN under the composition scheme?";

const COMPOSITION_REFUSED =
    "ContCave can't accept studios under the GST composition scheme, because GST law doesn't let them sell services through an online marketplace. You can join once the studio has a regular GST registration.";

/** Why a new GSTIN can't be saved with this answer, or null when it can. */
export function gstSchemeProblem(scheme: GstScheme | null | undefined): string | null {
    if (!scheme) return "Tell us if this GSTIN is under the composition scheme";
    return scheme === "COMPOSITION" ? COMPOSITION_REFUSED : null;
}
