import { createActiveListingFixture, createUserFixture, prisma, waitForListingByTitle } from "../support/db";
import { expect, test } from "./support/test";
import { createListingViaRentModal, gotoApp, loginViaUi, openRentModal } from "./support/ui";

test("an owner lists a studio for review through the rent modal", async ({ page }, testInfo) => {
  const { account } = await createUserFixture({ role: "OWNER", verified: true, suffix: `rent-r${testInfo.retry}` });
  const listingTitle = `${account.name} Studio`;

  await loginViaUi(page, account);
  await createListingViaRentModal(page, listingTitle);

  const listing = await waitForListingByTitle(listingTitle);
  expect(listing.status).toBe("PENDING");
  expect(listing.active).toBe(false);
  expect(String(listing.imageSrc[0])).toContain("users/");
  expect(await prisma.package.count({ where: { listingId: listing.id } })).toBe(1);
});

test("an owner edits their studio's name, price, capacity and packages", async ({ page }, testInfo) => {
  const suffix = `edit-r${testInfo.retry}`;
  const { account, user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
  const listing = await createActiveListingFixture(user.id, suffix);
  const updatedTitle = `${account.name} Edited Studio`;

  await loginViaUi(page, account);
  await gotoApp(page, `/dashboard/properties/${listing.id}`);
  await expect(page.getByRole("heading", { name: /edit property/i })).toBeVisible({ timeout: 30_000 });

  await page.locator("#listingName").fill(updatedTitle);
  await page.locator("#listingPrice").fill("1750");
  await page.locator("#maximumPax").fill("18");
  await page.getByRole("button", { name: /add new package/i }).click();
  await page.locator("#title-0").fill("QA Edit Package");
  await page.locator("#duration-0").fill("3");
  await page.locator("#original-0").fill("4500");
  await page.locator("#offered-0").fill("3900");
  await page.locator("#new-feature-0").fill("Edited package feature");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^save$/i }).click();
  await expect(page.getByText(/property updated successfully/i)).toBeVisible({ timeout: 60_000 });

  const saved = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id }, include: { packages: true } });
  expect(saved).toMatchObject({ title: updatedTitle, price: 1750, maximumPax: 18, addons: listing.addons });
  expect(saved.packages).toHaveLength(1);
  expect(saved.packages[0]).toMatchObject({ title: "QA Edit Package", offeredPrice: 3900 });
});

test("an unfinished listing waits on My properties and continues where it was left", async ({ page }, testInfo) => {
  const { account } = await createUserFixture({ role: "OWNER", verified: true, suffix: `draft-r${testInfo.retry}` });
  await loginViaUi(page, account);

  await openRentModal(page);
  await page.getByRole("button", { name: /shoot studio/i }).click();
  await page.getByTestId("rent-modal-primary-action").click();
  await expect(page.getByTestId("rent-modal-step-location")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await gotoApp(page, "/dashboard/properties");
  const draft = page.getByTestId("draft-listing");
  await expect(draft).toContainText("Draft");
  await draft.getByRole("button", { name: "Continue listing" }).click();
  await expect(page.getByTestId("rent-modal-step-location")).toBeVisible();
  await expect(page.getByText(/continuing your saved draft/i)).toBeVisible();
});
