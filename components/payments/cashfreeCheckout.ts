import type { Cashfree } from "@cashfreepayments/cashfree-js";

export type CashfreeMode = "sandbox" | "production";

const SDK_URL = "https://sdk.cashfree.com/js/v3/cashfree.js";
const LOAD_ERROR = "The payment page couldn't load. Check your connection and try again.";

declare global {
  interface Window {
    Cashfree?: (options: { mode: CashfreeMode }) => Cashfree;
  }
}

let sdk: Promise<NonNullable<Window["Cashfree"]>> | null = null;

function injectSdk() {
  return new Promise<NonNullable<Window["Cashfree"]>>((resolve, reject) => {
    if (window.Cashfree) return resolve(window.Cashfree);
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      reject(new Error(LOAD_ERROR));
    };
    script.src = SDK_URL;
    script.onload = () => (window.Cashfree ? resolve(window.Cashfree) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
}

function loadSdk() {
  sdk ??= injectSdk().catch((error) => {
    sdk = null;
    throw error;
  });
  return sdk;
}

/** Opens Cashfree's checkout in this tab. A failed SDK load can be retried, unlike the package's `load`, which remembers the failure until the page reloads. */
export async function openCashfreeCheckout(params: { paymentSessionId: string; mode: CashfreeMode }) {
  const createCashfree = await loadSdk();
  const outcome = await createCashfree({ mode: params.mode }).checkout({ paymentSessionId: params.paymentSessionId, redirectTarget: "_self" });
  if (outcome?.error) throw new Error(outcome.error.message || "Payment could not be started. Try again.");
}
