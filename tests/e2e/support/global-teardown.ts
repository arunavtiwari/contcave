import { getE2EEnv } from "../../support/env";
import { finishRun } from "../../support/run";

export default async function globalTeardown() {
  getE2EEnv();
  await finishRun();
}
