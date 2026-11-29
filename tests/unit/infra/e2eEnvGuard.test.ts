import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SAFE_ENV = {
  E2E_ALLOW_STAGING_WRITES: "true",
  E2E_BASE_URL: "http://localhost:3000",
  E2E_DATABASE_URL: "mongodb+srv://user:secret@test-cluster.example.net/contcave_e2e",
  E2E_DATABASE_NAME: "contcave_e2e",
  E2E_EXPECTED_DATABASE_NAME: "contcave_e2e",
  E2E_EMAIL_DOMAIN: "example.test",
  PRODUCTION_DATABASE_HOST: "prod-cluster.example.net",
  NODE_ENV: "test",
  VERCEL_ENV: "development",
};

async function connectionEnv() {
  const { getE2EConnectionEnv } = await import("@/tests/support/env");
  return getE2EConnectionEnv();
}

describe("E2E database guard", () => {
  beforeEach(() => {
    vi.resetModules();
    for (const [name, value] of Object.entries(SAFE_ENV)) vi.stubEnv(name, value);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts the expected test database", async () => {
    await expect(connectionEnv()).resolves.toMatchObject({ databaseUrl: expect.stringContaining("test-cluster") });
  });

  it.each(["NODE_ENV", "VERCEL_ENV"])("refuses when %s is production", async (name) => {
    vi.stubEnv(name, "production");
    await expect(connectionEnv()).rejects.toThrow(`${name} is "production"`);
  });

  it("refuses the production database host", async () => {
    vi.stubEnv("E2E_DATABASE_URL", "mongodb+srv://user:secret@PROD-cluster.example.net/contcave_e2e");
    await expect(connectionEnv()).rejects.toThrow("production host prod-cluster.example.net");
  });
});
