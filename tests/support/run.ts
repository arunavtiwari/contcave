import fs from "node:fs";
import path from "node:path";

import { cleanupE2ERun } from "./cleanup";
import { clearRunState, createRunState, readRunState, type RunState, runStateDir, runStatePath } from "./run-state";

const ABANDONED_RUN_MS = 6 * 60 * 60 * 1000;

async function recoverAbandonedRuns() {
  if (!fs.existsSync(runStateDir)) return;
  for (const name of fs.readdirSync(runStateDir)) {
    const file = path.join(runStateDir, name);
    if (file === runStatePath() || Date.now() - fs.statSync(file).mtimeMs < ABANDONED_RUN_MS) continue;
    const stale = JSON.parse(fs.readFileSync(file, "utf8")) as RunState;
    console.warn(`[e2e] Recovering abandoned run ${stale.runId} before starting a new run.`);
    await cleanupE2ERun(stale);
    fs.unlinkSync(file);
  }
}

export async function startRun(runId: string) {
  process.env.E2E_RUN_STATE_PATH = runStatePath();
  await recoverAbandonedRuns();
  return createRunState(runId);
}

export async function finishRun() {
  if (!fs.existsSync(runStatePath())) return;
  await cleanupE2ERun(readRunState());
  clearRunState();
}
