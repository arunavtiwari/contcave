import "server-only";

import { createHmac } from "node:crypto";

const PAN_INDEX_CONTEXT = "contcave:pan-blind-index:v1";

/**
 * A keyed blind index of a PAN (HMAC-SHA256), stored beside the encrypted PAN so owners sharing one PAN can be grouped
 * without decrypting. The key is derived from ENCRYPTION_MASTER_KEY for this purpose only, so it never equals the
 * encryption key; rotating that secret means recomputing every `panHash` (re-save the PANs).
 */
export function panBlindIndex(pan: string): string {
  const masterKey = process.env.ENCRYPTION_MASTER_KEY;
  if (!masterKey) throw new Error("ENCRYPTION_MASTER_KEY is not set in environment variables");
  const key = createHmac("sha256", masterKey).update(PAN_INDEX_CONTEXT).digest();
  return createHmac("sha256", key).update(pan.trim().toUpperCase()).digest("hex");
}
