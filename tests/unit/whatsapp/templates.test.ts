import { readFileSync } from "node:fs";

import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WhatsappService } from "@/lib/whatsapp/service";

vi.mock("@/lib/notifications/external-delivery", () => ({ isExternalDeliveryDisabled: () => false }));

type Message = { template: { name: string; components: [{ parameters: Array<{ text: string }> }] } };
type Sender = (to: string, params: Record<string, string>) => Promise<unknown>;

const docs = readFileSync("docs/WHATSAPP_TEMPLATES.md", "utf8");

function documentedVariables(template: string): number | null {
  const listed = docs.split("\n").find((line) => line.startsWith(`| \`${template}\` |`));
  if (listed) return listed.split("|")[3].split(",").length;
  const wording = docs.split(/^## /m).find((section) => section.includes(`\`${template}\``))?.match(/```text([\s\S]*?)```/)?.[1];
  return wording ? new Set(wording.match(/\{\{\d+\}\}/g)).size : null;
}

const everyField = new Proxy<Record<string, string>>({}, { get: (_target, field) => (field === "idempotencyKey" ? "key" : `[${String(field)}]`) });

describe("WhatsApp templates", () => {
  beforeEach(() => {
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "t");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(Object.entries(WhatsappService))("%s fills exactly the variables its approved template has", async (name, send) => {
    const post = vi.spyOn(axios, "post").mockResolvedValue({ data: {} });
    const params = name === "sendBookingRejectedCustomer" ? { customerName: "[customerName]", listingTitle: "[listingTitle]" } : everyField;
    await (send as Sender)("9999999999", params);
    const { template } = post.mock.calls[0][1] as Message;
    const values = template.components[0].parameters.map((parameter) => parameter.text);
    expect(values).toHaveLength(documentedVariables(template.name) ?? -1);
    for (const value of values) expect(value).toBeTruthy();
  });
});
