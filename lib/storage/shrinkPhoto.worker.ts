import { shrinkPhoto } from "./shrinkPhoto";

self.onmessage = async ({ data }: MessageEvent<File>) => self.postMessage(await shrinkPhoto(data));
