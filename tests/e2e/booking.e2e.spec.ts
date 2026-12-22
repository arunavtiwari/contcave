import type { Page } from "@playwright/test";

import { CANCELLATION_FEE_PERCENT } from "@/constants/cancellation";
import { dateKeyOf } from "@/lib/booking/dayAvailability";

import { createActiveListingFixture, createUserFixture, prisma, waitForReservation } from "../support/db";
import { expect, test } from "./support/test";
import { gotoApp, istDateKeyAhead, loginViaUi, reserveAndPay } from "./support/ui";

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
  await reserveAndPay(page, listing.id, 7);

  const reservation = await waitForReservation({ userId: customerUser.id, listingId: listing.id });
  expect(reservation.status).toBe("CONFIRMED");
  expect(reservation.totalPrice).toBeGreaterThan(0);
  expect(reservation.cancellationFeePercent).toBe(CANCELLATION_FEE_PERCENT);
  expect(reservation.Transaction[0]?.status).toBe("SUCCESS");

  await gotoApp(page, "/dashboard/settings");
  await page.getByRole("button", { name: "Deactivate account" }).click();
  await page.getByRole("button", { name: "Yes, deactivate my account" }).click();
  await expect(page.getByText("You can't deactivate your account yet: there is 1 open booking.")).toBeVisible({ timeout: 30_000 });

  const duplicate = await postPayment(page, {
    listingId: listing.id,
    startDate: dateKeyOf(reservation.startDate),
    startTime: reservation.startTime,
    endTime: reservation.endTime,
    totalPrice: reservation.totalPrice,
  });
  expect(duplicate.status()).toBe(400);

  const freeSlot = { listingId: listing.id, startDate: istDateKeyAhead(8), startTime: "9:00 AM", endTime: "11:00 AM", totalPrice: 1 };
  const overQuantity = await postPayment(page, { ...freeSlot, selectedAddons: [{ name: "QA Smoke Machine", price: 250, qty: 2 }] });
  expect(overQuantity.status()).toBe(409);
  await expect(overQuantity.json()).resolves.toMatchObject({ success: false, error: expect.stringContaining("only has 1 available") });

  await prisma.listing.update({ where: { id: listing.id }, data: { active: false } });
  const inactive = await postPayment(page, freeSlot);
  expect(inactive.status()).toBe(400);
  await expect(inactive.json()).resolves.toMatchObject({ success: false, error: "This listing is currently not accepting bookings" });
});
