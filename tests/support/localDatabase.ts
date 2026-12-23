import { PrismaClient } from "@prisma/client";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";

import { INDEXES } from "../../scripts/lib/indexes.mjs";

/** The major version Atlas runs; newer ones don't start on Windows 10. */
const MONGODB_VERSION = "8.0.16";
const HOST = "127.0.0.1";
const DATABASE_NAME = "contcave_integration";
/** Created by hand in production, so the index script leaves it out; `$geoNear` can't run without it. */
const STUDIO_LOCATION_INDEX = { key: { locationPoint: "2dsphere" }, name: "locationPoint_2dsphere" };

export const INTEGRATION_WORKERS = 4;

function databaseUrl(serverUrl: string, worker: number) {
  const url = new URL(serverUrl);
  url.pathname = `/${DATABASE_NAME}_${worker}`;
  return url.toString();
}

async function createIndexes(url: string) {
  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    for (const [collection, indexes] of Object.entries({ ...INDEXES, Listing: [...INDEXES.Listing, STUDIO_LOCATION_INDEX] })) {
      await prisma.$runCommandRaw({ createIndexes: collection, indexes });
    }
  } finally {
    await prisma.$disconnect();
  }
}

/** Starts a throwaway MongoDB on this computer with one indexed database per test worker. A replica set, because transactions need one. */
export async function startLocalDatabase() {
  const server = await MongoMemoryReplSet.create({ binary: { version: MONGODB_VERSION }, replSet: { count: 1, ip: HOST } });
  process.env.INTEGRATION_DATABASE_SERVER = server.getUri();
  for (let worker = 1; worker <= INTEGRATION_WORKERS; worker += 1) await createIndexes(databaseUrl(server.getUri(), worker));
  return () => server.stop();
}

/** Points this worker at its own local database, whatever the `.env` files say, and refuses any other host. */
export function connectLocalDatabase() {
  const server = process.env.INTEGRATION_DATABASE_SERVER;
  if (!server || new URL(server).hostname !== HOST) throw new Error("Integration tests only run against the database they start on this computer.");
  const url = databaseUrl(server, Number(process.env.VITEST_POOL_ID));
  const name = new URL(url).pathname.slice(1);
  Object.assign(process.env, { DATABASE_URL: url, E2E_DATABASE_URL: url, E2E_DATABASE_NAME: name, E2E_EXPECTED_DATABASE_NAME: name });
}
