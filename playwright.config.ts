import dns from "node:dns";

import { defineConfig, devices } from "@playwright/test";

import { loadE2EProcessEnv } from "./tests/support/load-env";
import { installServerOnlyStub } from "./tests/support/server-only-stub";

dns.setDefaultResultOrder("ipv4first");
installServerOnlyStub();
loadE2EProcessEnv();

const baseURL = (process.env.E2E_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const isCI = !!process.env.CI;
const isLocalBaseUrl = ["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname);

if (isLocalBaseUrl && process.env.E2E_USE_REAL_CASHFREE !== "true") {
  process.env.E2E_ENABLE_CASHFREE_SIMULATOR ??= "true";
  process.env.NEXT_PUBLIC_E2E_BYPASS_CASHFREE_CHECKOUT ??= "true";
  process.env.E2E_DISABLE_CASHFREE_REFUND ??= "true";
  process.env.E2E_DISABLE_EMAIL_SEND ??= "true";
  process.env.E2E_DISABLE_WHATSAPP_SEND ??= "true";
  process.env.E2E_DISABLE_R2_UPLOAD ??= "true";
}

const shouldStartLocalServer = process.env.E2E_START_LOCAL_SERVER === "true" && isLocalBaseUrl;
if (shouldStartLocalServer) {
  process.env.NEXT_DIST_DIR = ".next/e2e";
}
const webServerEnv = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === "string")
);

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: 1,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["junit", { outputFile: "test-results/e2e-junit.xml" }],
  ],
  webServer: shouldStartLocalServer
    ? {
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          ...webServerEnv,
          NODE_OPTIONS: "--dns-result-order=ipv4first",
        },
      }
    : undefined,
  globalSetup: "./tests/e2e/support/global-setup.ts",
  globalTeardown: "./tests/e2e/support/global-teardown.ts",
  use: {
    baseURL,
    timezoneId: "Asia/Kolkata",
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
      },
    },
  ],
});
