import { describe, expect, it } from "vitest";

import { formatStatus } from "@/lib/utils";

describe("formatStatus", () => {
  it("turns a stored status code into sentence case", () => {
    expect(formatStatus("DELIVERY_BLOCKED")).toBe("Delivery blocked");
    expect(formatStatus("EMAIL_SENT")).toBe("Email sent");
    expect(formatStatus("PENDING")).toBe("Pending");
  });

  it("leaves readable text in sentence case", () => {
    expect(formatStatus("Completed")).toBe("Completed");
    expect(formatStatus("")).toBe("");
  });
});
