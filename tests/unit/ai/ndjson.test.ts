import { describe, expect, it, vi } from "vitest";

import { readNdjson } from "@/lib/ai/ndjson";

const streamOf = (chunks: Uint8Array[]) =>
    new ReadableStream<Uint8Array>({
        start(controller) {
            chunks.forEach((chunk) => controller.enqueue(chunk));
            controller.close();
        },
    });

async function read(chunks: Uint8Array[]) {
    const events: object[] = [];
    for await (const event of readNdjson(streamOf(chunks))) events.push(event);
    return events;
}

const bytes = (text: string) => new TextEncoder().encode(text);

describe("readNdjson", () => {
    it("joins events split across chunks, even inside a character", async () => {
        const all = bytes('{"text":"₹500"}\n{"n":2}\n');
        expect(await read([all.slice(0, 10), all.slice(10, 11), all.slice(11)])).toEqual([{ text: "₹500" }, { n: 2 }]);
    });

    it("reads a last event that has no line break", async () => {
        expect(await read([bytes('{"n":1}\n{"n":2}')])).toEqual([{ n: 1 }, { n: 2 }]);
    });

    it("skips blank and cut-off lines", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        expect(await read([bytes('{"n":1}\n\n{"n":')])).toEqual([{ n: 1 }]);
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
    });
});
