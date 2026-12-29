import { expect, Page } from "@playwright/test";

import { CANCELLATION_FEE_PERCENT } from "@/constants/cancellation";
import { addDaysToDateKey, istDateKey } from "@/lib/booking/dayAvailability";

import type { QAAccount } from "../../support/db";
import { getE2EConnectionEnv, getE2EEnv } from "../../support/env";
import { sampleImage, samplePdf, sampleSignature } from "./files";

async function seedCookieConsent(page: Page) {
  const consent = { necessary: true, analytics: true, marketing: true };
  await page.context().addCookies([
    {
      name: "CC_CONSENT",
      value: encodeURIComponent(JSON.stringify(consent)),
      url: getE2EEnv().baseUrl,
    },
  ]);
  await page.addInitScript((state) => {
    window.localStorage.setItem("CC_CONSENT", JSON.stringify(state));
  }, consent);
}

async function dismissCookieBanner(page: Page) {
  const acceptAll = page.getByRole("button", { name: /accept all/i });
  if (await acceptAll.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await acceptAll.click({ force: true });
    await expect(acceptAll).toBeHidden({ timeout: 5_000 }).catch(() => undefined);
  }
}

async function waitForAppToSettle(page: Page) {
  await page.waitForLoadState("domcontentloaded", { timeout: 5_000 }).catch(() => undefined);
}

export async function gotoApp(page: Page, url: string) {
  const response = await page.goto(url, { waitUntil: "commit" });
  if (response) {
    expect(response.status(), `Navigation to ${url} should succeed`).toBeLessThan(400);
  }
  await page.waitForFunction(
    () => document.documentElement?.dataset.appHydrated === "true",
    undefined,
    { timeout: 30_000 }
  );
  return response;
}

async function modalByTestIdOrDialog(page: Page, testId: string, name: RegExp) {
  const byTestId = page.getByTestId(testId);
  if (await byTestId.isVisible({ timeout: 3_000 }).catch(() => false)) {
    return byTestId;
  }

  const byDialog = page.getByRole("dialog", { name });
  await expect(byDialog).toBeVisible();
  return byDialog;
}

async function clickModalAction(modal: ReturnType<Page["locator"]>, testId: string, name: RegExp) {
  const byTestId = modal.getByTestId(testId);
  if (await byTestId.isVisible({ timeout: 1_000 }).catch(() => false)) {
    await byTestId.click();
    return;
  }

  await modal.getByRole("button", { name }).last().click();
}

async function waitForRentStep(page: Page, step: string) {
  const stepLocator = page.getByTestId(`rent-modal-step-${step}`);
  await expect(stepLocator).toBeVisible({ timeout: 30_000 });
  return stepLocator;
}

async function chooseStandardListingTypeIfPresent(page: Page) {
  const standardListing = page.getByRole("button", { name: /standard listing/i });
  if (await standardListing.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await standardListing.click();
    await page.getByTestId("rent-modal-primary-action").click();
  }
}

function cashfreeExpiryForInput(expiry: string) {
  const match = expiry.match(/^(\d{2})\/(\d{2}|\d{4})$/);
  if (!match) return expiry;
  return `${match[1]}/${match[2].slice(-2)}`;
}

async function openUserMenu(page: Page) {
  await dismissCookieBanner(page);

  const labelledMenuButton = page.getByRole("button", { name: "Open user menu" });
  if (await labelledMenuButton.isVisible({ timeout: 3_000 }).catch(() => false)) {
    const menuContent = page.getByRole("menu").getByRole("menuitem").first();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (await menuContent.isVisible().catch(() => false)) return;
      await labelledMenuButton.click();
      if (await menuContent.isVisible({ timeout: 1_500 }).catch(() => false)) return;
      await page.waitForTimeout(500);
    }
    throw new Error("User menu did not open after the application hydrated.");
  }

  await page.getByRole("button", { name: /city date/i }).locator("xpath=following::button[1]").click();
}

export async function loginViaUi(page: Page, account: Pick<QAAccount, "email" | "password">) {
  await seedCookieConsent(page);
  await gotoApp(page, "/");
  await openUserMenu(page);
  await page.getByRole("menuitem", { name: /log in/i }).click();
  const modal = await modalByTestIdOrDialog(page, "login-modal", /^login$/i);
  await modal.getByLabel(/email address/i).fill(account.email);
  await modal.getByLabel(/^password/i).fill(account.password);
  await clickModalAction(modal, "login-modal-primary-action", /continue|login/i);
  await expect(modal).toBeHidden({ timeout: 30_000 });
  await waitForAppToSettle(page);
}

/** Opens a Select or Combobox by its trigger, types into the Combobox search when given, and picks the option. */
export async function pickOption(page: Page, triggerSelector: string, optionName: RegExp | string, search?: string) {
  await page.locator(triggerSelector).first().click();
  if (search) await page.locator("[cmdk-input]").fill(search);

  const option = page.getByRole("option", { name: optionName instanceof RegExp ? optionName : new RegExp(optionName, "i") }).first();
  await expect(option).toBeVisible({ timeout: 20_000 });
  await option.click();
}

async function fillRichText(page: Page, testId: string, value: string) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const editor = page.getByTestId(testId);
    await expect(editor).toBeVisible();
    try {
      await editor.click({ timeout: 5_000 });
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      await page.waitForTimeout(250);
    }
  }
  await page.keyboard.insertText(value);
}

export async function openRentModal(page: Page) {
  await seedCookieConsent(page);
  await gotoApp(page, "/");
  await openUserMenu(page);
  await page.getByRole("menuitem", { name: "List your space" }).click();
  await expect(page.getByTestId("rent-modal")).toBeVisible();
}

export async function createListingViaRentModal(page: Page, title: string) {
  await openRentModal(page);
  await chooseStandardListingTypeIfPresent(page);
  await waitForRentStep(page, "category");

  await page.getByRole("button", { name: /shoot studio/i }).click();
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "location");

  await pickOption(page, "#city-select", /^Delhi$/, "Delhi");
  await pickOption(page, "#listing-address", /connaught|new delhi|delhi/i, "Connaught Place New Delhi");
  await expect(page.locator("#listing-address")).toContainText(/connaught|delhi/i, { timeout: 20_000 });
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "access");

  await page.getByTestId("rent-modal-primary-action").click();
  const imagesStep = await waitForRentStep(page, "images");

  await imagesStep.locator("input#rent-modal-upload").setInputFiles([sampleImage()]);
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "video");

  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "description");

  await page.locator("#title").fill(title);
  await fillRichText(
    page,
    "rich-text-editor",
    "QA staging listing created by enterprise E2E validation. This description proves rich text, uploads, and listing creation work end to end."
  );
  await page.locator("#price").fill("1500");
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "amenities");

  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "addons");

  await page.getByText("Continuous LED Light").click();
  await page.locator('[id="addon-price-Continuous LED Light"]').fill("250");
  await page.locator('[id="addon-qty-Continuous LED Light"]').fill("1");
  await page.getByTestId("rent-modal-primary-action").click();
  const equipmentStep = await waitForRentStep(page, "equipment");

  await equipmentStep.getByRole("radio", { name: /no equipment/i }).click();
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "other-details");

  const otherDetailsStep = page.getByTestId("rent-modal-step-other-details");
  await otherDetailsStep.locator("#carpetArea").fill("1200");
  await otherDetailsStep.locator("#maximumPax").fill("12");
  await otherDetailsStep.locator("#minimumBookingHours").fill("2");
  await otherDetailsStep.getByText("Fashion & Lifestyle").click();
  await otherDetailsStep.getByText("Instant Booking").click();
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "custom-terms");

  await fillRichText(page, "rich-text-editor", "QA custom term: restore the space after the shoot.");
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "packages");

  await page.getByRole("button", { name: /add new package/i }).click();
  await page.locator("#title-0").fill("QA Basic Package");
  await page.locator("#duration-0").fill("2");
  await page.locator("#original-0").fill("3500");
  await page.locator("#offered-0").fill("3000");
  await page.locator("#new-feature-0").fill("Two hour shoot");
  await page.keyboard.press("Enter");
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "verification");

  await page.locator("input#file-upload").setInputFiles([samplePdf()]);
  await page.getByTestId("rent-modal-primary-action").click();
  await waitForRentStep(page, "terms");

  await page.locator("input#signature-upload").setInputFiles([sampleSignature()]);
  await page.getByLabel(/i agree to all terms and conditions/i).check();
  await page.getByTestId("rent-modal-primary-action").click();
  await expect(page.getByTestId("rent-modal-success")).toBeVisible({ timeout: 120_000 });
}

async function completeCashfreeCheckout(page: Page) {
  const method = getE2EEnv().cashfreePaymentMethod;
  const completedBooking = page.getByRole("heading", {
    name: /^(?:your )?reservation (?:has been confirmed|request has been sent)/i,
  });

  if (process.env.NEXT_PUBLIC_E2E_BYPASS_CASHFREE_CHECKOUT === "true") {
    await page.waitForURL(/\/payments\/cashfree\/return(?:\?|$)/i, { timeout: 180_000 });
    await expect(completedBooking).toBeVisible({ timeout: 60_000 });
    return;
  }

  if (
    /payments\/cashfree\/return/i.test(page.url())
    || await completedBooking.isVisible().catch(() => false)
  ) return;

  await expect.poll(
    async () => /cashfree|payments\/cashfree/i.test(page.url()) || await completedBooking.isVisible().catch(() => false),
    { timeout: 180_000, message: "Cashfree checkout should open or complete" }
  ).toBe(true);

  if (/payments\/cashfree\/return/i.test(page.url()) || await completedBooking.isVisible().catch(() => false)) return;

  if (method.type === "upi") {
    await page.getByRole("link", { name: /pay by upi id/i }).click({ timeout: 30_000 });
    await page.waitForURL(/payment-method\/upi/i, { timeout: 30_000 });
    let input = page.getByRole("textbox", { name: /upi id|phone number/i }).first();
    if (!(await input.isVisible({ timeout: 5_000 }).catch(() => false))) {
      input = page.getByPlaceholder(/upi|vpa|phone/i).or(page.getByLabel(/upi|vpa|phone/i)).first();
    }
    await expect(input).toBeVisible({ timeout: 30_000 });
    await input.fill(method.vpa);
    const proceed = page.getByRole("button", { name: /^proceed to pay$/i });
    await expect(proceed).toBeEnabled({ timeout: 30_000 });
    await proceed.click();
  } else {
    await page.getByText(/card/i).first().click({ timeout: 30_000 });

    const cardInput = page
      .getByRole("textbox", { name: /card details/i })
      .or(page.getByPlaceholder(/1234 1234/i))
      .first();

    await expect(cardInput).toBeVisible({ timeout: 30_000 });
    await cardInput.click();
    await cardInput.pressSequentially(method.number, { delay: 50 });

    await page.getByRole("textbox", { name: /mm\/yy|expiry|valid thru/i }).fill(cashfreeExpiryForInput(method.expiry));
    await page.getByRole("textbox", { name: /cvv|security/i }).fill(method.cvv);
    await page.getByRole("textbox", { name: /card holder|name/i }).fill(method.name);

    const proceed = page.getByRole("button", { name: /proceed to pay|pay|continue/i }).first();
    await expect(proceed).toBeEnabled({ timeout: 30_000 });
    await proceed.click();

    const otpInput = page.getByRole("textbox", { name: /otp|password|code/i }).first();
    if (await otpInput.isVisible({ timeout: 20_000 }).catch(() => false)) {
      await otpInput.fill(method.otp || "111000");
      await page.getByRole("button", { name: /submit|pay|continue|verify/i }).first().click();
    }
  }

  await page.waitForURL((url) => {
    if (/payments-test\.cashfree\.com\/pgbillpayuiapi\/simulator/i.test(url.href)) return true;
    if (/payments\/cashfree\/return/i.test(url.pathname)) return true;
    return url.pathname === "/" && url.searchParams.has("callbackUrl") && url.searchParams.has("tid");
  }, { timeout: 30_000 }).catch(() => {});

  if (/payments-test\.cashfree\.com\/pgbillpayuiapi\/simulator/i.test(page.url())) {
    await page.getByRole("textbox", { name: /otp/i }).fill(method.type === "card" ? method.otp || "111000" : "111000");
    await page.getByText(/success/i).first().click();
    const submit = page.getByRole("button", { name: /^submit$/i });
    await expect(submit).toBeEnabled({ timeout: 30_000 });
    await submit.click();
  }

  await page.waitForURL((url) => {
    if (/payments\/cashfree\/return/i.test(url.pathname)) return true;
    return url.pathname === "/" && url.searchParams.has("callbackUrl") && url.searchParams.has("tid");
  }, { timeout: 180_000 });

  const returnedUrl = new URL(page.url());
  if (returnedUrl.pathname === "/" && returnedUrl.searchParams.has("tid")) {
    await gotoApp(page, `/payments/cashfree/return?tid=${encodeURIComponent(returnedUrl.searchParams.get("tid") || "")}`);
  }
}

/** The IST date key `daysAhead` days from today, the calendar day a slot picked that far ahead is stored under. */
export const istDateKeyAhead = (daysAhead: number) => addDaysToDateKey(istDateKey(new Date()), daysAhead);

/** Picks 11:00 AM to 1:00 PM on the IST day `daysAhead` days from today in the studio's booking calendar. */
async function selectBookableSlot(page: Page, daysAhead: number) {
  const today = istDateKey(new Date());
  const target = new Date(`${istDateKeyAhead(daysAhead)}T00:00:00.000Z`);
  const month = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(target);

  if (target.toISOString().slice(0, 7) !== today.slice(0, 7)) {
    await page.getByRole("button", { name: "Next month" }).click();
  }

  await page
    .getByRole("grid", { name: month })
    .getByRole("button", { name: new RegExp(` ${target.getUTCDate()} ${month}$`) })
    .click();
  await expect(page.getByRole("button", { name: /^11:00 AM$/i })).toBeEnabled();
  await page.getByRole("button", { name: /^11:00 AM$/i }).click();
  await page.getByRole("button", { name: /^1:00 PM$/i }).click();
}

/** Books 11:00 AM to 1:00 PM `daysAhead` days out for two people from Delhi and pays through checkout. */
export async function reserveAndPay(page: Page, listingId: string, daysAhead: number) {
  await gotoApp(page, `/studio/${listingId}`);
  await selectBookableSlot(page, daysAhead);
  await page.getByRole("button", { name: /reserve and pay/i }).click();

  const summary = page.getByTestId("booking-summary-modal");
  await expect(summary).toBeVisible();
  await expect(summary.getByTestId("cancellation-fee-notice")).toContainText(`${CANCELLATION_FEE_PERCENT}% cancellation fee`);
  await summary.getByLabel("Number of people").fill("2");
  await pickOption(page, "#customerState", /^Delhi$/, "Delhi");
  await summary.getByRole("checkbox", { name: /i agree to the terms/i }).check();
  await summary.getByTestId("booking-summary-modal-primary-action").click();
  await completeCashfreeCheckout(page);
}

export function adminBaseUrl() {
  const base = new URL(getE2EConnectionEnv().baseUrl);
  if (base.hostname === "localhost" || base.hostname === "127.0.0.1") {
    base.hostname = `admin.${base.hostname}`;
  } else if (base.hostname.startsWith("staging.")) {
    base.hostname = base.hostname.replace(/^staging\./, "staging.admin.");
  } else {
    base.hostname = `admin.${base.hostname}`;
  }
  return base.toString().replace(/\/$/, "");
}

export async function loginAdmin(page: Page, email: string, password: string, landing = /\/admin\/dashboard\/listings/) {
  await gotoApp(page, `${adminBaseUrl()}/admin`);
  await page.getByLabel(/email address/i).fill(email);
  await page.getByLabel(/^password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(landing, { timeout: 60_000 });
}
