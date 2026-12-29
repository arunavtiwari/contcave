import { useCallback, useRef, useState } from "react";

import { type PendingUpload, uploadPending } from "@/lib/listing/mediaUpload";

/**
 * Uploads listing media in the background and remembers what failed, so each file can be retried on
 * its own. `onUploaded` returns false when the form no longer has the file.
 */
export default function useMediaUploads(onUploaded: (source: string, url: string) => boolean) {
  const [failed, setFailed] = useState<PendingUpload[]>([]);
  const [uploading, setUploading] = useState<string[]>([]);
  const started = useRef(new Set<string>());
  const urls = useRef(new Map<string, string>());
  const batches = useRef(new Set<Promise<void>>());

  const start = useCallback(
    (items: PendingUpload[]) => {
      const sources = new Set(items.map(({ source }) => source));
      sources.forEach((source) => started.current.add(source));
      setUploading((current) => [...current, ...sources]);

      const batch = uploadPending(items, (source, url) => {
        if (onUploaded(source, url)) urls.current.set(source, url);
        else started.current.delete(source);
      }).then((result) => {
        setFailed((current) => [...current.filter(({ source }) => !sources.has(source)), ...result.failed]);
        setUploading((current) => current.filter((source) => !sources.has(source)));
        batches.current.delete(batch);
      });
      batches.current.add(batch);
    },
    [onUploaded]
  );

  /** Starts files that were never tried. A failed one waits for a retry. */
  const uploadNew = useCallback(
    (pending: PendingUpload[]) => {
      const items = pending.filter(({ source }) => !started.current.has(source));
      if (items.length > 0) start(items);
    },
    [start]
  );

  /** Finishes every upload, trying failed files once more. Returns a lookup of the stored URLs, or null if any file is still missing. */
  const uploadAll = async (pending: PendingUpload[]) => {
    await Promise.all(batches.current);
    const missing = pending.filter(({ source }) => !urls.current.has(source));
    if (missing.length > 0) {
      start(missing);
      await Promise.all(batches.current);
    }
    if (pending.some(({ source }) => !urls.current.has(source))) return null;
    return (ref: string) => urls.current.get(ref) ?? ref;
  };

  return { failed, uploading, uploadNew, uploadAll, retry: (item: PendingUpload) => start([item]) };
}
