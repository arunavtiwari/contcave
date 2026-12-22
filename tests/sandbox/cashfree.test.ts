import axios from "axios";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { cfCreateOrder, cfCreateRefund, cfFetchOrder, cfFetchRefund, cfMapStatus, cfPgHeaders } from "@/lib/cashfree/cashfree";
import { getFixieProxyAgent } from "@/lib/fixie-proxy";

const TEST_UPI_ID = "testsuccess@gocash";
const TEST_PHONE = "9999999999";
const SETTLE = { timeout: 120_000, interval: 5_000 };

async function createOrder(amount: number) {
  return cfCreateOrder({
    transaction_id: `tid_sandbox_${crypto.randomUUID().replaceAll("-", "")}`,
    order_amount: amount,
    customer_id: "sandbox_guest",
    customer_name: "Sandbox Guest",
    customer_phone: TEST_PHONE,
    return_url: "https://example.com/return?tid={transaction_id}",
    expires_at: new Date(Date.now() + 20 * 60_000),
  });
}

async function payWithTestUpi(paymentSessionId: string) {
  await axios.post("https://sandbox.cashfree.com/pg/orders/sessions", {
    payment_session_id: paymentSessionId,
    payment_method: { upi: { channel: "collect", upi_id: TEST_UPI_ID } },
  }, { headers: cfPgHeaders(), httpsAgent: getFixieProxyAgent(), timeout: 30_000 });
}

const orderState = async (orderId: string) => cfMapStatus((await cfFetchOrder(orderId))?.order_status);

describe("Cashfree sandbox", () => {
  beforeAll(() => {
    if (process.env.CASHFREE_ENV !== "SANDBOX" || !process.env.CASHFREE_APP_ID?.startsWith("TEST")) {
      throw new Error("Sandbox tests need CASHFREE_ENV=SANDBOX and a Cashfree test key.");
    }
  });

  it("takes a payment and refunds it in parts, never more than was paid", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const order = await createOrder(118);
    expect(await orderState(order.order_id)).toBe("PENDING");

    await payWithTestUpi(order.payment_session_id);
    await expect.poll(() => orderState(order.order_id), SETTLE).toBe("SUCCESS");

    const first = `first_${order.order_id.slice(-24)}`;
    expect(await cfFetchRefund(order.order_id, first)).toBe("MISSING");
    expect(["SUCCESS", "PENDING"]).toContain(await cfCreateRefund({ order_id: order.order_id, refund_amount: 59, refund_id: first, refund_note: "Half back" }));
    expect(["SUCCESS", "PENDING"]).toContain(await cfFetchRefund(order.order_id, first));

    await expect(cfCreateRefund({ order_id: order.order_id, refund_amount: 59.01, refund_id: `over_${order.order_id.slice(-24)}` }))
      .rejects.toMatchObject({ rejected: true });
    expect(["SUCCESS", "PENDING"]).toContain(await cfCreateRefund({ order_id: order.order_id, refund_amount: 59, refund_id: `rest_${order.order_id.slice(-24)}` }));
  });

  it("refuses to refund an order nobody paid", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const order = await createOrder(100);
    await expect(cfCreateRefund({ order_id: order.order_id, refund_amount: 100, refund_id: `unpaid_${order.order_id.slice(-24)}` }))
      .rejects.toMatchObject({ rejected: true });
  });
});
