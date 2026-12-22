import axios from "axios";
import { vi } from "vitest";

import type * as Cashfree from "@/lib/cashfree/cashfree";
import type * as EasySplit from "@/lib/cashfree/easySplit";

type CashfreeModule = typeof Cashfree;
type EasySplitModule = typeof EasySplit;

/**
 * Every Cashfree call with a side effect, replaced by a mock that succeeds. Tests express a refusal, timeout or unknown
 * outcome by overriding one call (`vi.mocked(cfCreateRefund).mockRejectedValueOnce(...)`). Pure helpers stay real.
 */
export function mockCashfree(actual: CashfreeModule): CashfreeModule {
  return {
    ...actual,
    cfCreateOrder: vi.fn(async (input: Parameters<CashfreeModule["cfCreateOrder"]>[0]) => ({
      order_id: `qa_order_${input.transaction_id}`,
      payment_session_id: `qa_session_${input.transaction_id}`,
    })),
    cfFetchOrder: vi.fn(async () => null),
    cfTerminateOrder: vi.fn(async (_orderId: string) => true),
    cfEnsureVendor: vi.fn(async (payload: Parameters<CashfreeModule["cfEnsureVendor"]>[0]) => payload.vendor_id),
    cfUpdateVendor: vi.fn(async () => ({})),
    cfCreateRefund: vi.fn(async (_input: Parameters<CashfreeModule["cfCreateRefund"]>[0]) => "SUCCESS" as const),
    cfFetchRefund: vi.fn(async () => "SUCCESS" as const),
  };
}

export function mockEasySplit(actual: EasySplitModule): EasySplitModule {
  return { ...actual, createOrderSplit: vi.fn(async () => undefined) };
}

const CASHFREE_HOST = /(^|\.)cashfree\.com$/i;

/** Fails any HTTP request to Cashfree, so a call the mocks miss can never reach the sandbox (or production). */
export function blockCashfreeHttp() {
  axios.interceptors.request.use((config) => {
    const url = new URL(axios.getUri(config));
    if (CASHFREE_HOST.test(url.hostname)) {
      throw new Error(`Integration tests must not call Cashfree: ${config.method?.toUpperCase()} ${url.origin}${url.pathname}. Mock it in tests/support/cashfree.ts.`);
    }
    return config;
  });
}
