import "server-only";

import { after } from "next/server";

export async function runAfterResponse(context: string, task: () => Promise<unknown>): Promise<void> {
    const guarded = async () => {
        try {
            await task();
        } catch (error) {
            console.error(`[${context}] Background task failed`, error);
        }
    };

    try {
        after(guarded);
    } catch {
        await guarded();
    }
}
