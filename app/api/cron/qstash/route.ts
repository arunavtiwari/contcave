import { NextResponse } from "next/server";

import { createErrorResponse, handleRouteError } from "@/lib/api-utils";
import { findJob, InvalidJobPayloadError, JobSkipped } from "@/lib/cron/jobs";
import { createQstashReceiver, isValidQstashSignature } from "@/lib/cron/verifySignature";
import { processAndRecordMaintenanceJob } from "@/lib/maintenance/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 500_000;

function parsePayload(rawBody: string): Record<string, unknown> | null {
  try {
    const payload: unknown = JSON.parse(rawBody);
    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

async function runJob(payload: Record<string, unknown>) {
  const job = typeof payload.job === "string" ? payload.job : "";
  const handler = findJob(job);
  if (!handler) return createErrorResponse("Unknown QStash job", 400);

  const startTime = Date.now();
  let result: unknown = null;
  let executionError: unknown = null;
  try {
    result = await handler(payload);
  } catch (error) {
    if (error instanceof InvalidJobPayloadError) return createErrorResponse(error.message, 400);
    executionError = error;
  }
  if (result instanceof JobSkipped) return NextResponse.json({ success: true, job, skipped: result.reason });

  const summary = await processAndRecordMaintenanceJob(job, startTime, result, executionError);
  return NextResponse.json({ ...summary, raw: result }, { status: summary.success ? 200 : 500 });
}

export async function POST(request: Request) {
  try {
    const receiver = createQstashReceiver();
    if (!receiver) return createErrorResponse("QStash verification is not configured", 503);

    const signature = request.headers.get("Upstash-Signature");
    if (!signature) return createErrorResponse("Invalid QStash signature", 401);
    if (Number(request.headers.get("content-length") || 0) > MAX_BODY_BYTES) {
      return createErrorResponse("Request body too large", 413);
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody) > MAX_BODY_BYTES) return createErrorResponse("Request body too large", 413);
    if (!(await isValidQstashSignature(receiver, { body: rawBody, signature, requestUrl: request.url }))) {
      return createErrorResponse("Invalid QStash signature", 401);
    }

    const payload = parsePayload(rawBody);
    if (!payload) return createErrorResponse("Invalid JSON body", 400);
    return await runJob(payload);
  } catch (error) {
    return handleRouteError(error, "POST /api/cron/qstash");
  }
}
