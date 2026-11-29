import { getE2EEnv } from "../../support/env";
import { startRun } from "../../support/run";
import { adminBaseUrl } from "./ui";

export default async function globalSetup() {
  const env = getE2EEnv();
  const state = await startRun(env.runId);
  console.warn(`[e2e] Starting guarded smoke run ${state.runId} against ${env.baseUrl}`);

  await Promise.all(
    [`${env.baseUrl}/api/auth/session`, `${env.baseUrl}/payments/cashfree/return?tid=e2e_warmup`, `${adminBaseUrl()}/admin`].map((url) =>
      fetch(url).catch((error: unknown) => console.warn(`[e2e] Warm-up of ${url} failed:`, error))
    )
  );
}
