import type { Page } from "@playwright/test";

import { createActiveListingFixture, createUserFixture, prisma, waitForReservation } from "../support/db";
import { expect, test } from "./support/test";
import { completeCashfreeCheckout, gotoApp, loginViaUi } from "./support/ui";

const DAY_MS = 24 * 60 * 60 * 1000;

function formatYmd(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

async function selectBookableSlot(page: Page) {
  const now = new Date();
  const targetDate = new Date(now.getTime() + 7 * DAY_MS);

  await page.locator(".rdrCalendarWrapper").waitFor({ state: "visible" });
  if (targetDate.getMonth() !== now.getMonth()) {
    await page.locator(".rdrNextButton").click();
  }

  await page
    .locator(".rdrDay:not(.rdrDayPassive)")
    .filter({ has: page.getByText(String(targetDate.getDate()), { exact: true }) })
    .first()
    .click();
  await expect(page.getByRole("button", { name: /^11:00 AM$/i })).toBeEnabled();
  await page.getByRole("button", { name: /^11:00 AM$/i }).click();
  await page.getByRole("button", { name: /^1:00 PM$/i }).click();
}

function postPayment(page: Page, data: Record<string, unknown>) {
  return page.request.post("/api/payments/cashfree/process", {
    headers: { Origin: new URL(page.url()).origin },
    data: { selectedAddons: [], instantBooking: true, customerStateCode: "07", ...data },
  });
}

test("a customer pays for a studio and the server refuses duplicate, over-quantity and inactive bookings", async ({ page }, testInfo) => {
  test.setTimeout(360_000);
  const suffix = `booking-r${testInfo.retry}`;
  const { user: owner } = await createUserFixture({ role: "OWNER", verified: true, suffix: `owner-${suffix}` });
  const listing = await createActiveListingFixture(owner.id, suffix);
  const { account: customer, user: customerUser } = await createUserFixture({ role: "CUSTOMER", suffix: `customer-${suffix}` });

  await loginViaUi(page, customer);
  await gotoApp(page, `/studio/${listing.id}`);
  await selectBookableSlot(page);
  await page.getByRole("button", { name: /reserve and pay/i }).click();

  const summary = page.getByTestId("booking-summary-modal");
  await expect(summary).toBeVisible();
  await summary.getByLabel("Number of people").fill("2");
  await summary.locator("#customerState").fill("Delhi");
  await summary.locator("#customerState").press("Enter");
  await summary.locator('input[type="checkbox"]').last().check();
  await summary.getByTestId("booking-summary-modal-primary-action").click();
  await completeCashfreeCheckout(page);

  const reservation = await waitForReservation({ userId: customerUser.id, listingId: listing.id });
  expect(reservation.status).toBe("CONFIRMED");
  expect(reservation.totalPrice).toBeGreaterThan(0);
  expect(reservation.Transaction[0]?.status).toBe("SUCCESS");

  const duplicate = await postPayment(page, {
    listingId: listing.id,
    startDate: formatYmd(reservation.startDate),
    startTime: reservation.startTime,
    endTime: reservation.endTime,
    totalPrice: reservation.totalPrice,
  });
  expect(duplicate.status()).toBe(400);

  const freeSlot = { listingId: listing.id, startDate: formatYmd(new Date(Date.now() + 8 * DAY_MS)), startTime: "9:00 AM", endTime: "11:00 AM", totalPrice: 1 };
  const overQuantity = await postPayment(page, { ...freeSlot, selectedAddons: [{ name: "QA Smoke Machine", price: 250, qty: 2 }] });
  expect(overQuantity.status()).toBe(409);
  await expect(overQuantity.json()).resolves.toMatchObject({ success: false, error: expect.stringContaining("only has 1 available") });

  await prisma.listing.update({ where: { id: listing.id }, data: { active: false } });
  const inactive = await postPayment(page, freeSlot);
  expect(inactive.status()).toBe(400);
  await expect(inactive.json()).resolves.toMatchObject({ success: false, error: "This listing is currently not accepting bookings" });
});
