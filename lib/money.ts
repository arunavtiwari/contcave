/** A rupee amount rounded to the paisa. */
export const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** A rupee amount as whole paise, for sums that must add up exactly. */
export const toPaise = (value: number | null | undefined) => Math.round(((value ?? 0) + Number.EPSILON) * 100);
