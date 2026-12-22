function parseLine<T>(line: string): T | null {
    if (!line.trim()) return null;
    try {
        return JSON.parse(line) as T;
    } catch (error) {
        console.warn("[ndjson] Skipped an unreadable line", error);
        return null;
    }
}

export async function* readNdjson<T extends object>(body: ReadableStream<Uint8Array>): AsyncGenerator<T> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
        const { value, done } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = done ? "" : lines.pop() ?? "";
        for (const line of lines) {
            const event = parseLine<T>(line);
            if (event) yield event;
        }
        if (done) return;
    }
}
