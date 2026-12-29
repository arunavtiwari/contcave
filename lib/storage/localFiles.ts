import { createStore, delMany, getMany, keys, set, type UseStore } from "idb-keyval";

import { fileFromLocalUrl } from "@/lib/storage/upload";

const READ_TIMEOUT_MS = 2_000;

let store: UseStore | undefined;
const fileStore = () => (store ??= createStore("contcave-pending-uploads", "files"));

/** Object URLs die with the page, so a restored file keeps the name it was first stored under. */
const storedNames = new Map<string, string>();
export const localFileName = (url: string) => storedNames.get(url) ?? url;

let queue: Promise<unknown> = Promise.resolve();

async function sync(owner: string, urls: string[]) {
  const prefix = `${owner}:`;
  const stored = new Set((await keys<string>(fileStore())).filter((key) => key.startsWith(prefix)));
  const wanted = new Map(urls.map((url) => [prefix + localFileName(url), url]));

  await delMany([...stored].filter((key) => !wanted.has(key)), fileStore());
  for (const [key, url] of wanted) {
    if (!stored.has(key)) await set(key, await fileFromLocalUrl(url), fileStore());
  }
}

/** Keeps exactly these files, picked but not uploaded yet, in this browser so a reload doesn't lose them. */
export function keepLocalFiles(owner: string, urls: string[]): Promise<unknown> {
  queue = queue.then(() => sync(owner, urls)).catch((error) => console.warn("Files couldn't be kept in this browser", error));
  return queue;
}

/** Fresh object URLs for the kept files, by stored name. Files kept on another device are missing. */
export async function restoreLocalFiles(owner: string, names: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (names.length === 0) return urls;

  const timeout = new Promise<undefined[]>((resolve) => setTimeout(() => resolve([]), READ_TIMEOUT_MS));
  const readAll = async () => getMany<unknown>(names.map((name) => `${owner}:${name}`), fileStore());
  const read = readAll().catch((error) => {
    console.warn("Files kept in this browser couldn't be read", error);
    return [];
  });
  const files = await Promise.race([read, timeout]);
  names.forEach((name, index) => {
    const file = files[index];
    if (!(file instanceof Blob)) return;
    const url = URL.createObjectURL(file);
    storedNames.set(url, name);
    urls.set(name, url);
  });
  return urls;
}
