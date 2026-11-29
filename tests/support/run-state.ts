import fs from "node:fs";
import path from "node:path";

export type CreatedRecordType =
  | "user"
  | "listing"
  | "reservation"
  | "transaction"
  | "invoice"
  | "voucher"
  | "voucherLock"
  | "voucherSequence"
  | "billingDetails"
  | "paymentDetails"
  | "r2Key"
  | "r2PrivateRef";

export type RunState = {
  runId: string;
  created: Record<CreatedRecordType, string[]>;
};

const emptyCreated: Record<CreatedRecordType, string[]> = {
  user: [],
  listing: [],
  reservation: [],
  transaction: [],
  invoice: [],
  voucher: [],
  voucherLock: [],
  voucherSequence: [],
  billingDetails: [],
  paymentDetails: [],
  r2Key: [],
  r2PrivateRef: [],
};

export const runStateDir = path.join(process.cwd(), ".e2e-runs");

export function runStatePath() {
  return process.env.E2E_RUN_STATE_PATH ?? path.join(runStateDir, `run-${process.pid}.json`);
}

function writeRunState(state: RunState) {
  const file = runStatePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
  return state;
}

export function createRunState(runId: string): RunState {
  return writeRunState({ runId, created: { ...emptyCreated } });
}

export function readRunState(): RunState {
  const file = runStatePath();
  if (!fs.existsSync(file)) {
    throw new Error(`Missing E2E run state file: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) as RunState;
}

export function clearRunState() {
  fs.rmSync(runStatePath(), { force: true });
}

export function trackCreated(type: CreatedRecordType, id: string | null | undefined) {
  if (!id) return;
  const state = readRunState();
  const existing = new Set(state.created[type] || []);
  existing.add(id);
  writeRunState({ ...state, created: { ...state.created, [type]: Array.from(existing) } });
}
