import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { compressImageForUpload } from "@/lib/storage/compressImage";

class WorkerStub {
  static active: WorkerStub[] = [];
  onmessage?: (event: { data: File }) => void;
  onerror?: (event: { message: string }) => void;
  file?: File;
  postMessage(file: File) {
    this.file = file;
    WorkerStub.active.push(this);
  }
  terminate() {
    WorkerStub.active = WorkerStub.active.filter((worker) => worker !== this);
  }
}

const photo = (name: string, type = "image/jpeg") => new File(["bytes"], name, { type });
const activeNames = () => WorkerStub.active.map(({ file }) => file?.name);
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("Worker", WorkerStub);
  vi.stubGlobal("OffscreenCanvas", class {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shrinks one photo at a time, however many are picked", async () => {
  const results = [compressImageForUpload(photo("1.jpg")), compressImageForUpload(photo("2.jpg"))];
  await settle();
  expect(activeNames()).toEqual(["1.jpg"]);

  const small = photo("1.webp", "image/webp");
  WorkerStub.active[0].onmessage?.({ data: small });
  expect(await results[0]).toBe(small);
  await settle();
  expect(activeNames()).toEqual(["2.jpg"]);
  WorkerStub.active[0].onmessage?.({ data: small });
  await results[1];
});

it("uploads the original when shrinking fails or hangs, and moves on", async () => {
  const [broken, stuck] = [photo("broken.jpg"), photo("stuck.jpg")];
  const results = [compressImageForUpload(broken), compressImageForUpload(stuck)];
  await settle();
  WorkerStub.active[0].onerror?.({ message: "out of memory" });
  expect(await results[0]).toBe(broken);

  await vi.advanceTimersByTimeAsync(60_000);
  expect(await results[1]).toBe(stuck);
  expect(WorkerStub.active).toEqual([]);
});

it("uploads the original where the browser can't shrink off the main thread", async () => {
  vi.stubGlobal("OffscreenCanvas", undefined);
  const original = photo("old-phone.jpg");
  expect(await compressImageForUpload(original)).toBe(original);
});
