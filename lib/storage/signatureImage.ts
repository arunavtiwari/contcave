import "server-only";

import { inflateSync } from "node:zlib";

import { UserFacingError } from "@/lib/errors";

const SIGNATURE_MAX_BYTES = 1_000_000;
const MAX_INFLATED_BYTES = 4_000_000;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function validatePng(buffer: Buffer) {
    if (buffer.length < 33 || !buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
        throw new UserFacingError("Signature image must be a valid PNG or JPEG file");
    }

    const idatChunks: Buffer[] = [];
    let offset = PNG_SIGNATURE.length;
    let hasIend = false;

    while (offset + 12 <= buffer.length) {
        const length = buffer.readUInt32BE(offset);
        const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        const nextOffset = dataEnd + 4;

        if (nextOffset > buffer.length) throw new UserFacingError("Signature PNG is incomplete or corrupted");
        if (type === "IDAT") idatChunks.push(buffer.subarray(dataStart, dataEnd));
        if (type === "IEND") {
            hasIend = true;
            break;
        }
        offset = nextOffset;
    }

    if (!hasIend || idatChunks.length === 0) throw new UserFacingError("Signature PNG is incomplete or corrupted");

    try {
        inflateSync(Buffer.concat(idatChunks), { maxOutputLength: MAX_INFLATED_BYTES });
    } catch {
        throw new UserFacingError("Signature PNG is corrupted. Please upload a valid PNG or JPEG signature");
    }
}

function validateJpeg(buffer: Buffer) {
    const startsWithSoi = buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8;
    const endsWithEoi = buffer[buffer.length - 2] === 0xff && buffer[buffer.length - 1] === 0xd9;
    if (!startsWithSoi || !endsWithEoi) throw new UserFacingError("Signature image must be a valid PNG or JPEG file");
}

export function normalizeSignatureDataUrl(value: string): string {
    const match = value.match(/^data:(image\/png|image\/jpe?g);base64,([a-zA-Z0-9+/=\s]+)$/);
    if (!match) throw new UserFacingError("Signature image must be a PNG or JPEG data URL");

    const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
    const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
    if (buffer.length === 0 || buffer.length > SIGNATURE_MAX_BYTES) {
        throw new UserFacingError("Signature image must be 1 MB or smaller");
    }

    if (mimeType === "image/png") validatePng(buffer);
    else validateJpeg(buffer);

    return `data:${mimeType};base64,${buffer.toString("base64")}`;
}
