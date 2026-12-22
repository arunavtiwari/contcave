import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { calculateRetryDelay, WhatsappService } from "@/lib/whatsapp/service";

vi.mock("@/lib/notifications/external-delivery", () => ({ isExternalDeliveryDisabled: () => false }));

describe("WhatsappService", () => {
  beforeEach(() => {
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "t");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("caps the wait a Retry-After header can ask for", () => {
    expect(calculateRetryDelay(1, 3_600_000)).toBeLessThanOrEqual(10_500);
    expect(calculateRetryDelay(1, 4_000)).toBeGreaterThanOrEqual(4_000);
  });

  it("sends template values in the approved order without logging the full number", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const post = vi.spyOn(axios, "post").mockResolvedValue({ data: { messages: [{ id: "m1" }] } });
    const result = await WhatsappService.sendBookingRejectedCustomer("98765 43210", { customerName: "Asha", listingTitle: "Loft" });

    expect(result.messageId).toBe("m1");
    expect(post.mock.calls[0][1]).toMatchObject({
      to: "919876543210",
      template: {
        name: "booking_rejected_customer",
        components: [{ parameters: [{ text: "Asha" }, { text: "Loft" }, { text: "Not provided" }] }],
      },
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("9876543210");
  });
});
