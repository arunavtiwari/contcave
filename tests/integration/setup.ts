import { afterAll, vi } from "vitest";

import { blockCashfreeHttp } from "../support/cashfree";
import { getE2EConnectionEnv } from "../support/env";
import { connectLocalDatabase } from "../support/localDatabase";
import { clearRunState, createRunState, runStatePath } from "../support/run-state";

vi.mock("@/lib/cashfree/cashfree", async (importOriginal) => (await import("../support/cashfree")).mockCashfree(await importOriginal()));
vi.mock("@/lib/cashfree/easySplit", async (importOriginal) => (await import("../support/cashfree")).mockEasySplit(await importOriginal()));

const DISABLED_EFFECTS = [
  "E2E_DISABLE_EMAIL_SEND",
  "E2E_DISABLE_WHATSAPP_SEND",
  "E2E_DISABLE_R2_UPLOAD",
  "E2E_DISABLE_CASHFREE_REFUND",
  "E2E_DISABLE_RECURRING_QSTASH",
] as const;

connectLocalDatabase();
process.env.E2E_RUN_STATE_PATH = runStatePath();
createRunState(getE2EConnectionEnv().runId);
afterAll(clearRunState);

for (const flag of DISABLED_EFFECTS) process.env[flag] = "true";
process.env.QSTASH_DEV = "false";
// Blank, not deleted: Prisma fills missing settings from .env, which would load the real token.
process.env.QSTASH_TOKEN = "";
blockCashfreeHttp();
