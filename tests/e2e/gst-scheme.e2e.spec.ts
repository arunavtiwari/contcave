import { createActiveListingFixture, createGstStudioProfileFixture, createUserFixture, prisma } from "../support/db";
import { validGstin } from "../support/gstin";
import { expect, test } from "./support/test";
import { gotoApp, loginViaUi } from "./support/ui";

const QUESTION = "Is this GSTIN under the composition scheme?";
const REFUSED = /can't accept studios under the GST composition scheme/i;
const SHOTS = process.env.GST_SHOTS;

test("a new owner can't finish verification with a composition-scheme GSTIN", async ({ page }, testInfo) => {
  const { account, user } = await createUserFixture({ role: "OWNER", verified: true, suffix: `scheme-r${testInfo.retry}` });
  await prisma.user.update({ where: { id: user.id }, data: { bank_verified: false, is_verified: false, verification_stage: 2 } });

  await loginViaUi(page, account);
  await gotoApp(page, "/dashboard/profile");
  await page.getByRole("button", { name: /start verification/i }).click();
  const dialog = page.getByTestId("verification-modal");
  await dialog.locator("#accountHolderName").fill("QA Studio Owner");
  await dialog.locator("#accountNumber").fill("1234567890");
  await dialog.locator("#ifscCode").fill("HDFC0001234");
  await dialog.locator("#bankName").fill("QA Bank");
  await expect(dialog.getByRole("radiogroup", { name: QUESTION })).toHaveCount(0);
  await dialog.locator("#gstNumber").fill(validGstin("07", "ABCPE1234F"));
  await dialog.locator("#companyName").fill("QA Studios");
  await dialog.locator("#companyAddress").fill("Connaught Place, New Delhi");

  await dialog.getByRole("button", { name: "Complete" }).click();
  await expect(dialog.getByText(/tell us if this GSTIN/i)).toBeVisible();
  await dialog.getByRole("radio", { name: "Yes" }).click();
  await expect(dialog.getByText(REFUSED)).toBeVisible();
  await dialog.getByRole("button", { name: "Complete" }).click();
  for (const [name, width, height] of [["m", 375, 812], ["d", 1440, 900]] as const) {
    if (!SHOTS) break;
    await page.setViewportSize({ width, height });
    await dialog.getByText(REFUSED).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/verify-${name}.png` });
  }
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).bank_verified).toBe(false);
  expect(await prisma.paymentDetails.count({ where: { userId: user.id } })).toBe(0);
});

test("a listed studio is asked only when it enters a new GSTIN", async ({ page }, testInfo) => {
  const suffix = `scheme-listed-r${testInfo.retry}`;
  const { account, user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
  await createActiveListingFixture(user.id, suffix);
  await createGstStudioProfileFixture(user.id, suffix);

  await loginViaUi(page, account);
  await gotoApp(page, "/dashboard/payments");
  await expect(page.locator("#gstin")).toHaveValue(/\*/);
  await expect(page.getByRole("radiogroup", { name: QUESTION })).toHaveCount(0);

  await page.locator("#gstin").fill(validGstin("07", "ABCPE1234F"));
  await page.getByRole("button", { name: /^save$/i }).click();
  await expect(page.getByText(/tell us if this GSTIN/i)).toBeVisible();
  await page.getByRole("radio", { name: "Yes" }).click();
  await expect(page.getByText(REFUSED)).toBeVisible();
  for (const [name, width, height] of [["m", 375, 812], ["d", 1440, 900]] as const) {
    if (!SHOTS) break;
    await page.setViewportSize({ width, height });
    await page.getByText(REFUSED).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/payments-${name}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  expect((await prisma.paymentDetails.findUniqueOrThrow({ where: { userId: user.id } })).gstScheme).toBeNull();
});
