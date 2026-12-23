import { afterEach, describe, expect, it, vi } from "vitest";

import { connectLocalDatabase } from "@/tests/support/localDatabase";

const ATLAS_URL = "mongodb+srv://user:secret@test-cluster.example.net/contcave_e2e";

describe("integration test database", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, ATLAS_URL, "mongodb://127.0.0.1.example.net:27017/"])("refuses %s", (server) => {
    vi.stubEnv("INTEGRATION_DATABASE_SERVER", server);
    vi.stubEnv("DATABASE_URL", ATLAS_URL);
    expect(() => connectLocalDatabase()).toThrow("only run against the database they start on this computer");
  });

  it("replaces the database from the .env files", () => {
    for (const name of ["DATABASE_URL", "E2E_DATABASE_URL", "E2E_DATABASE_NAME", "E2E_EXPECTED_DATABASE_NAME"]) vi.stubEnv(name, ATLAS_URL);
    vi.stubEnv("INTEGRATION_DATABASE_SERVER", "mongodb://127.0.0.1:27017/?replicaSet=testset");
    vi.stubEnv("VITEST_POOL_ID", "2");
    connectLocalDatabase();
    expect(process.env.DATABASE_URL).toBe("mongodb://127.0.0.1:27017/contcave_integration_2?replicaSet=testset");
    expect(process.env.E2E_DATABASE_URL).toBe(process.env.DATABASE_URL);
  });
});
