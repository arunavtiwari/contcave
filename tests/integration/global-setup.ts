import { getE2EConnectionEnv } from "../support/env";
import { finishRun, startRun } from "../support/run";

export default async function setup() {
  await startRun(getE2EConnectionEnv().runId);
  return finishRun;
}
