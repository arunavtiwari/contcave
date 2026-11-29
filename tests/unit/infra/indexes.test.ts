import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { INDEXES } from "@/scripts/lib/indexes.mjs";

const SCRIPT_ONLY = ["SearchSession_expiresAt_ttl"];
const OUTSIDE_SCRIPT_BY_OWNER_CHOICE = ["locationPoint_2dsphere"];

function schemaIndexNames(schema: string) {
  const names: string[] = [];
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const collection = body.match(/@@map\("(\w+)"\)/)?.[1] ?? model;
    for (const [, kind, fields] of body.matchAll(/@@(index|unique)\(\[([^\]]+)\]/g)) {
      const suffix = kind === "unique" ? "key" : "idx";
      names.push(`${collection}_${fields.split(",").map((field) => field.trim()).join("_")}_${suffix}`);
    }
    for (const [, field] of body.matchAll(/^\s*(\w+)\s.*@unique\b/gm)) names.push(`${collection}_${field}_key`);
  }
  return names;
}

const schemaNames = schemaIndexNames(readFileSync("prisma/schema.prisma", "utf8"));
const scriptNames = Object.values(INDEXES).flatMap((indexes) => indexes.map((index) => index.name));

describe("ensure-indexes list", () => {
  it("reads the indexes declared in the Prisma schema", () => {
    expect(schemaNames).toContain("ConciergeShortlist_token_key");
    expect(schemaNames).toContain("Listing_listingType_status_createdAt_idx");
  });

  it("creates every index the Prisma schema declares", () => {
    expect(schemaNames.filter((name) => !scriptNames.includes(name))).toEqual([]);
  });

  it("creates only schema indexes plus the listed exceptions", () => {
    expect(scriptNames.filter((name) => !schemaNames.includes(name))).toEqual(SCRIPT_ONLY);
  });

  it("leaves the listing geo index to its one-off command", () => {
    expect(scriptNames.filter((name) => OUTSIDE_SCRIPT_BY_OWNER_CHOICE.includes(name))).toEqual([]);
  });

  it("names every index once", () => {
    expect(new Set(scriptNames).size).toBe(scriptNames.length);
  });
});
