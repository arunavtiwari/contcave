import "server-only";

import { Receiver } from "@upstash/qstash";

import { isQstashDevMode } from "@/lib/cron/qstash";

export function createQstashReceiver(): Receiver | null {
  if (isQstashDevMode()) return new Receiver({ devMode: true });

  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!currentSigningKey || !nextSigningKey) return null;
  return new Receiver({ currentSigningKey, nextSigningKey });
}

function acceptedUrls(requestUrl: string): string[] {
  if (!isQstashDevMode()) return [requestUrl];
  const { protocol, port, pathname } = new URL(requestUrl);
  const suffix = `${port ? `:${port}` : ""}${pathname}`;
  return Array.from(new Set([requestUrl, `${protocol}//localhost${suffix}`, `${protocol}//127.0.0.1${suffix}`]));
}

export async function isValidQstashSignature(
  receiver: Receiver,
  params: { body: string; signature: string; requestUrl: string }
): Promise<boolean> {
  const { body, signature, requestUrl } = params;
  const checks = acceptedUrls(requestUrl).map((url) => receiver.verify({ body, signature, url }).catch(() => false));
  return (await Promise.all(checks)).some(Boolean);
}
