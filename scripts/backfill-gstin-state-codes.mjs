import crypto from "node:crypto";

import { PrismaClient } from "@prisma/client";

// One-off: PaymentDetails.gstinStateCode is written with the GSTIN since it was added; rows saved before then get it here.
// Each GSTIN is decrypted once (a 310k-iteration PBKDF2), only for rows still missing the code. A row whose GSTIN changes
// while this runs is left alone, and re-running finds nothing left to do. Usage: node --env-file=.env scripts/backfill-gstin-state-codes.mjs [--dry-run|--execute]
const MODES = ["--dry-run", "--execute"];
const requestedModes = MODES.filter((flag) => process.argv.includes(flag));
if (requestedModes.length > 1) throw new Error("Use only one mode: --dry-run or --execute");
const mode = requestedModes[0] ?? "--dry-run";

const prisma = new PrismaClient();

const HAS_GSTIN = { gstin: { $type: "string", $ne: "" } };
const NO_STATE_CODE = { $or: [{ gstinStateCode: { $exists: false } }, { gstinStateCode: null }] };
const MISSING_CODE = { $and: [HAS_GSTIN, NO_STATE_CODE] };
const STALE_CODE = { $and: [{ $nor: [HAS_GSTIN] }, { gstinStateCode: { $type: "string" } }] };

function databaseLabel() {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    return `${url.host}${url.pathname}`;
  } catch {
    return "unknown (DATABASE_URL is not a valid URL)";
  }
}

/** The same AES-256-CBC + PBKDF2 scheme as `lib/security/encryption.ts`, decrypt only. */
function decrypt(encrypted, iv) {
  const masterKey = process.env.ENCRYPTION_MASTER_KEY ?? "";
  if (masterKey.length < 32) throw new Error("ENCRYPTION_MASTER_KEY must be set (at least 32 characters)");
  const [saltHex, ciphertext] = encrypted.split(":");
  if (!saltHex || !ciphertext) throw new Error("Invalid encrypted data format");
  const key = crypto.pbkdf2Sync(masterKey, Buffer.from(saltHex, "hex"), 310_000, 32, "sha256");
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, Buffer.from(iv, "hex"));
  return decipher.update(ciphertext, "base64", "utf8") + decipher.final("utf8");
}

/** First two characters of the normalized GSTIN, as `ownerGstinStateCode` in `lib/payout/paymentForm.ts`. */
const stateCodeOf = (gstin) => gstin.trim().toUpperCase().replace(/\s+/g, "").slice(0, 2) || null;

const idOf = (row) => row._id?.$oid ?? String(row._id);

async function main() {
  console.log(`Database: ${databaseLabel()}`);
  console.log(`Mode: ${mode}`);

  const missing = await prisma.paymentDetails.findRaw({ filter: MISSING_CODE, options: { projection: { _id: 1, gstin: 1, gstinIV: 1 } } });
  const stale = await prisma.paymentDetails.findRaw({ filter: STALE_CODE, options: { projection: { _id: 1 } } });
  console.log(`Rows with a GSTIN but no state code: ${missing.length}`);
  console.log(`Rows with a state code but no GSTIN: ${stale.length}`);

  const updates = [];
  let failed = 0;
  for (const row of missing) {
    try {
      const gstin = row.gstinIV ? decrypt(row.gstin, row.gstinIV) : row.gstin;
      updates.push({ id: idOf(row), gstin: row.gstin, gstinStateCode: stateCodeOf(gstin) });
    } catch (error) {
      failed += 1;
      console.error(`  ! ${idOf(row)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const counts = new Map();
  for (const update of updates) counts.set(update.gstinStateCode, (counts.get(update.gstinStateCode) ?? 0) + 1);
  for (const [code, count] of counts) console.log(`  - state ${code ?? "(none)"}: ${count}`);
  if (failed) console.log(`Couldn't decrypt: ${failed} (left unchanged)`);

  if (mode === "--dry-run") {
    console.log("Re-run with --execute to write the state codes.");
    return;
  }

  let written = 0;
  for (const update of updates) {
    const result = await prisma.paymentDetails.updateMany({
      where: { id: update.id, gstin: update.gstin, OR: [{ gstinStateCode: null }, { gstinStateCode: { isSet: false } }] },
      data: { gstinStateCode: update.gstinStateCode },
    });
    written += result.count;
  }
  const cleared = stale.length === 0 ? { nModified: 0 } : await prisma.$runCommandRaw({
    update: "PaymentDetails",
    updates: [{ q: STALE_CODE, u: { $set: { gstinStateCode: null } }, multi: true }],
  });
  console.log(`State codes written: ${written}`);
  console.log(`Stale state codes cleared: ${cleared.nModified ?? 0}`);

  const remaining = await prisma.paymentDetails.findRaw({ filter: MISSING_CODE, options: { projection: { _id: 1 } } });
  console.log(`Still missing: ${remaining.length}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
