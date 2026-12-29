const SHRINK_TIMEOUT_MS = 60_000;
const COMPRESSIBLE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function shrinkInWorker(file: File): Promise<File> {
    const worker = new Worker(new URL("./shrinkPhoto.worker.ts", import.meta.url), { type: "module" });
    return new Promise<File>((resolve) => {
        const keepOriginal = (reason: string) => {
            console.warn("[compressImageForUpload] Uploading original image:", reason);
            resolve(file);
        };
        const timeout = setTimeout(() => keepOriginal("Shrinking took too long"), SHRINK_TIMEOUT_MS);
        worker.onmessage = ({ data }: MessageEvent<File>) => {
            clearTimeout(timeout);
            resolve(data);
        };
        worker.onerror = (event) => {
            clearTimeout(timeout);
            keepOriginal(event.message);
        };
        worker.postMessage(file);
    }).finally(() => worker.terminate());
}

let previous: Promise<File | undefined> = Promise.resolve(undefined);

/** Shrinks one photo at a time off the main thread, so many large photos can't freeze the page. Browsers that can't do that upload the original. */
export function compressImageForUpload(file: File): Promise<File> {
    const canShrink = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
    if (!canShrink || !COMPRESSIBLE_TYPES.has(file.type)) return Promise.resolve(file);

    const result = previous.then(() => shrinkInWorker(file)).catch((error) => {
        console.warn("[compressImageForUpload] Uploading original image:", error);
        return file;
    });
    previous = result;
    return result;
}
