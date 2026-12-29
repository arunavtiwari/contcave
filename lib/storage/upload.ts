import { compressImageForUpload } from "@/lib/storage/compressImage";
import { discardUploadedMedia } from "@/lib/storage/discard";
import { isResizablePhoto, UNREADABLE_PHOTO_STATUS } from "@/lib/storage/photoSizes";

type UploadOptions = { access?: "public" | "private" };

const DEFAULT_CACHE_CONTROL = "public, max-age=31536000, immutable";

function existingMediaUrl(value: string): string {
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error("Existing media URL is invalid");
    }
    if (url.protocol !== "https:" && process.env.NODE_ENV === "production") {
        throw new Error("Existing media URLs must use HTTPS");
    }
    if (value.length > 2_000 || url.username || url.password) {
        throw new Error("Existing media URL is invalid");
    }
    return url.toString();
}

export async function fileFromLocalUrl(value: string): Promise<File> {
    try {
        const blob = await (await fetch(value)).blob();
        return new File([blob], `upload.${blob.type.split("/")[1] || "jpeg"}`, { type: blob.type });
    } catch (error) {
        console.error("Failed to parse string into File:", error);
        throw new Error("Unable to read the selected media file");
    }
}

async function requestUploadSession(file: File, folder: string | undefined, access: "public" | "private") {
    const response = await fetch("/api/upload/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, contentType: file.type, fileSize: file.size, folder: folder || undefined, access }),
    });
    const payload: unknown = await response.json().catch(() => null);
    const session = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
    if (!response.ok) {
        throw new Error(`Presign failed: ${typeof session.error === "string" ? session.error : response.statusText}`);
    }

    const storedRef = access === "private" ? session.objectRef : session.publicUrl;
    if (typeof session.url !== "string" || typeof storedRef !== "string") {
        throw new Error("Storage did not return a valid upload session");
    }
    return {
        url: session.url,
        storedRef,
        cacheControl: typeof session.cacheControl === "string" ? session.cacheControl : DEFAULT_CACHE_CONTROL,
    };
}

/** False when the file isn't a readable photo. A function stopped midway can't schedule its own retry, so the browser asks once more. */
async function createSizes(photoUrl: string, retry = true): Promise<boolean> {
    let status: number | undefined;
    try {
        const response = await fetch("/api/upload/photo-sizes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: photoUrl }),
            keepalive: true,
        });
        status = response.status;
        if (response.ok || status === UNREADABLE_PHOTO_STATUS) return response.ok;
        throw new Error(`Creating photo sizes failed with status ${status}`);
    } catch (error) {
        if (retry && (status === undefined || status >= 500)) return createSizes(photoUrl, false);
        console.warn("[STORAGE_UPLOAD] The photo is saved, but its sizes are not ready yet:", error);
        return true;
    }
}

async function uploadFile(original: File, folder: string | undefined, access: "public" | "private"): Promise<string> {
    const file = access === "private" ? original : await compressImageForUpload(original);
    if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new Error("Cannot upload an empty or invalid file");

    const session = await requestUploadSession(file, folder, access);
    let response: Response;
    try {
        response = await fetch(session.url, {
            method: "PUT",
            headers: { "Content-Type": file.type, "Cache-Control": session.cacheControl },
            body: file,
        });
    } catch (error) {
        console.error("[STORAGE_UPLOAD_ERROR] Direct storage upload failed:", error);
        throw new Error(`Failed to upload ${file.name} to storage. Please check network connectivity or storage CORS configuration.`);
    }
    if (!response.ok) throw new Error("Failed to upload file to storage");

    if (access === "public" && isResizablePhoto(session.storedRef) && !(await createSizes(session.storedRef))) {
        await discardUploadedMedia([session.storedRef]);
        throw new Error("This photo couldn't be read. Please try another file");
    }
    return session.storedRef;
}

export async function uploadToR2(
    files: (File | string)[],
    folder?: string,
    options: UploadOptions = {}
): Promise<string[]> {
    const access = options.access || "public";
    const refs: string[] = [];
    const uploaded: string[] = [];

    try {
        for (const item of files) {
            if (typeof item === "string" && /^https?:\/\//i.test(item)) {
                refs.push(existingMediaUrl(item));
                continue;
            }
            const storedRef = await uploadFile(typeof item === "string" ? await fileFromLocalUrl(item) : item, folder, access);
            uploaded.push(storedRef);
            refs.push(storedRef);
        }
    } catch (error) {
        await discardUploadedMedia(uploaded);
        throw error;
    }
    return refs;
}
