import type { ChatMessage } from "./model";

export function windowHistory(history: ChatMessage[], maxChars: number, step = 3): ChatMessage[] {
    const sizes = history.map((message) => JSON.stringify(message).length);
    const total = sizes.reduce((sum, size) => sum + size, 0);
    if (total <= maxChars) return history;

    const turnStarts = history.flatMap((message, index) => (message.role === "user" ? [index] : []));
    if (turnStarts.length === 0) return history;

    const suffix = new Array<number>(history.length + 1).fill(0);
    for (let index = history.length - 1; index >= 0; index--) suffix[index] = suffix[index + 1] + sizes[index];

    for (let turn = 0; turn < turnStarts.length; turn += step) {
        if (suffix[turnStarts[turn]] <= maxChars) return history.slice(turnStarts[turn]);
    }
    for (const start of turnStarts) {
        if (suffix[start] <= maxChars) return history.slice(start);
    }
    return history.slice(turnStarts[turnStarts.length - 1]);
}
