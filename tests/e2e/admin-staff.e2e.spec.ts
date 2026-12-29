import type { Page } from "@playwright/test";

import { can, type StaffRole } from "@/lib/user/permissions";

import { createGuestDocumentsFixture, createStaffUserFixture, createUserFixture, prisma, qaAccount, waitForUserByEmail } from "../support/db";
import { expect, test } from "./support/test";
import { adminBaseUrl, gotoApp, loginAdmin } from "./support/ui";

const BOOKINGS = /\/admin\/dashboard\/bookings/;

function documentResponseType(page: Page, path: string) {
  return page.evaluate(async (url) => (await fetch(url, { redirect: "manual" })).type, path);
}

async function expectBookingControlsMatchPermission(page: Page, role: StaffRole) {
  await gotoApp(page, `${adminBaseUrl()}/admin/dashboard/bookings`);
  await expect(page.getByRole("button", { name: /^create booking$/i })).toHaveCount(can(role, "bookings.manage") ? 1 : 0);
}

const roleOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id }, select: { role: true } })).role;

test("finance staff reach only bookings, documents and the finance page, and lose access when demoted", async ({ page }, testInfo) => {
  const suffix = `finance-r${testInfo.retry}`;
  const { user: guest } = await createUserFixture({ role: "CUSTOMER", suffix: `guest-${suffix}` });
  const { invoice, voucher } = await createGuestDocumentsFixture(guest.id, suffix);
  const { account, user } = await createStaffUserFixture("FINANCE", suffix);

  await loginAdmin(page, account.email, account.password, BOOKINGS);
  await expectBookingControlsMatchPermission(page, "FINANCE");
  for (const path of ["listings", "owners", "users", "logs", "bookings?tab=audit"]) {
    await gotoApp(page, `${adminBaseUrl()}/admin/dashboard/${path}`);
    await expect(page, path).toHaveURL(BOOKINGS);
  }
  for (const path of [`/api/documents/invoices/${invoice.id}?download=1`, `/api/documents/vouchers/${voucher.id}?download=1`]) {
    expect(await documentResponseType(page, path), path).toBe("opaqueredirect");
  }
  await gotoApp(page, `${adminBaseUrl()}/admin/dashboard/finance`);
  await expect(page).toHaveURL(/\/admin\/dashboard\/finance/);
  await expect(page.getByRole("link", { name: /customer documents/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /new credit note/i })).toBeVisible();

  await prisma.user.update({ where: { id: user.id }, data: { role: "CUSTOMER" } });
  await page.goto(`${adminBaseUrl()}/admin/dashboard/bookings`);
  await expect(page).not.toHaveURL(/\/admin\/dashboard/);
});

test("customers can't sign in to the admin panel", async ({ page }, testInfo) => {
  const { account } = await createUserFixture({ role: "CUSTOMER", suffix: `admin-login-r${testInfo.retry}` });
  await gotoApp(page, `${adminBaseUrl()}/admin`);
  await page.getByLabel(/email address/i).fill(account.email);
  await page.getByLabel(/^password/i).fill(account.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("alert").filter({ hasText: /invalid email or password/i })).toBeVisible();
  await expect(page).not.toHaveURL(/\/admin\/dashboard/);
});

test("an admin adds a finance user and removes their staff access", async ({ page }, testInfo) => {
  const suffix = `users-r${testInfo.retry}`;
  const { account: admin } = await createStaffUserFixture("ADMIN", suffix);
  const invitee = qaAccount("customer", `invitee-${suffix}`);

  await loginAdmin(page, admin.email, admin.password);
  await expectBookingControlsMatchPermission(page, "ADMIN");
  await gotoApp(page, `${adminBaseUrl()}/admin/dashboard/users`);
  const addButton = page.getByRole("button", { name: "Add staff" });
  const dialogName = page.getByLabel("Name");
  await addButton.click();
  if (!(await dialogName.isVisible())) await addButton.click();
  await dialogName.fill(invitee.name);
  await page.getByLabel("Email").fill(invitee.email);
  await page.getByRole("button", { name: "Add staff" }).last().click();
  await expect(page.getByText(`Added ${invitee.email}.`, { exact: false })).toBeVisible({ timeout: 30_000 });
  const invited = await waitForUserByEmail(invitee.email);
  expect(await roleOf(invited.id)).toBe("FINANCE");

  await page.getByRole("searchbox", { name: "Search users" }).fill(invitee.email);
  await page.getByRole("searchbox", { name: "Search users" }).press("Enter");
  const row = page.getByTestId("user-row").filter({ hasText: invitee.email });
  // Search results that arrive after the click close the menu, so open it again.
  await expect(async () => {
    await row.getByRole("button", { name: `Actions for ${invitee.name}` }).click({ timeout: 5_000 });
    await page.getByRole("menuitem", { name: "Remove finance access" }).click({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect.poll(() => roleOf(invited.id)).toBe("CUSTOMER");
});
