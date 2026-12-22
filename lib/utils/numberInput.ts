export function cleanNumberInput(text: string, allowDecimal: boolean): string {
    if (!allowDecimal) return text.replace(/\D/g, "");

    const [whole, ...fraction] = text.replace(/[^\d.]/g, "").split(".");
    return fraction.length > 0 ? `${whole}.${fraction.join("")}` : whole;
}

export function parseNumberInput(text: string, allowDecimal: boolean): number {
    const value = allowDecimal ? parseFloat(text) : parseInt(text, 10);
    return Number.isNaN(value) ? 0 : value;
}
