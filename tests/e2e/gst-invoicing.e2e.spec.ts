import fs from "node:fs/promises";

import type { Locator, Page } from "@playwright/test";

import { documentTypeLabel } from "@/lib/admin/documentLabels";
import { currentMonthKey, monthLabel } from "@/lib/admin/financeMonth";
import { istDateKey, minutesToLabel } from "@/lib/booking/dayAvailability";
import { IST_OFFSET_MS } from "@/lib/invoice/financialYear";
import { bookingDetailPath } from "@/lib/reservation/links";
import { formatINR } from "@/lib/utils";

import { createActiveListingFixture, createGstStudioProfileFixture, createStaffUserFixture, createUserFixture, prisma, waitForReservation } from "../support/db";
import { expect, test } from "./support/test";
import { adminBaseUrl, gotoApp, loginAdmin, loginViaUi, pickOption, reserveAndPay } from "./support/ui";

type Seller = { legalName: string; gstin: string };
type CustomerDocument = {
  number: string;
  type: Parameters<typeof documentTypeLabel>[0];
  total: number;
  sellerGstin: string | null;
  sellerLegalName: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Cancelling and completing render and store each document's PDF before the action answers, which a dev server compiles on first use. */
const DOCUMENT_ISSUE_TIMEOUT = 90_000;

const documentsOf = async (reservationId: string): Promise<CustomerDocument[]> => {
  const [vouchers, invoices] = await Promise.all([
    prisma.paymentVoucher.findMany({ where: { reservationId }, orderBy: { createdAt: "asc" } }),
    prisma.invoice.findMany({ where: { reservationId }, orderBy: { createdAt: "asc" } }),
  ]);
  return [
    ...vouchers.map((voucher) => ({ number: voucher.voucherNumber, type: voucher.voucherType, total: voucher.amount, sellerGstin: voucher.sellerGstin, sellerLegalName: voucher.sellerLegalName })),
    ...invoices.map((invoice) => ({ number: invoice.invoiceNumber, type: invoice.documentType, total: invoice.totalAmount, sellerGstin: invoice.sellerGstin, sellerLegalName: invoice.sellerLegalName })),
  ];
};

/** The Documents section of a booking's details, opened from the booking link the dashboards and emails use. */
async function bookingDocuments(page: Page, reservationId: string, viewerIsHost = false) {
  await gotoApp(page, bookingDetailPath(reservationId, viewerIsHost));
  const details = page.getByRole("dialog", { name: "Booking details" });
  await expect(details).toBeVisible();
  return details.getByRole("region", { name: "Documents" });
}

async function expectDocumentLinks(documents: Locator, links: Record<string, string>) {
  await expect(documents.getByRole("listitem")).toHaveCount(Object.keys(links).length);
  for (const [label, href] of Object.entries(links)) {
    await expect(documents.getByRole("link", { name: `Download ${label}`, exact: true })).toHaveAttribute("href", href);
  }
}

/** Downloads a booking document as its party would; skipped when E2E runs keep PDFs out of storage (E2E_DISABLE_R2_UPLOAD). */
async function expectPdfDownload(page: Page, href: string) {
  if (process.env.E2E_DISABLE_R2_UPLOAD === "true") return;
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
}

async function openCardMenuItem(page: Page, item: string) {
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Moves a booking to the current IST hour, as if its day had come, so the studio can check the customer in. */
async function startBookingNow(reservationId: string) {
  const now = new Date();
  const startMinutes = Math.floor(((now.getTime() + IST_OFFSET_MS) % DAY_MS) / 3_600_000) * 60;
  await prisma.reservation.update({
    where: { id: reservationId },
    data: { startDate: new Date(`${istDateKey(now)}T00:00:00.000Z`), startTime: minutesToLabel(startMinutes), endTime: minutesToLabel(startMinutes + 60) },
  });
}

async function expectFinanceRows(page: Page, bookingId: string, documents: CustomerDocument[], seller: Seller) {
  const search = page.getByRole("searchbox", { name: "Search documents" });
  await search.fill(bookingId);
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`q=${bookingId}`));
  await expect(page.getByRole("row").filter({ hasText: bookingId })).toHaveCount(documents.length);
  for (const document of documents) {
    const row = page.getByRole("row").filter({ hasText: document.number });
    await expect(row).toContainText(documentTypeLabel(document.type));
    await expect(row).toContainText(seller.gstin);
    await expect(row).toContainText(formatINR(document.total));
  }
}

test("a GST studio's booking gets a receipt voucher, a refund voucher and cancellation invoice, a final invoice, and finance finds them", async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const suffix = `gst-r${testInfo.retry}`;
  const { account: ownerAccount, user: owner } = await createUserFixture({ role: "OWNER", verified: true, suffix: `owner-${suffix}` });
  const seller = await createGstStudioProfileFixture(owner.id, suffix);
  const listing = await createActiveListingFixture(owner.id, suffix);
  const { account: customerAccount, user: customer } = await createUserFixture({ role: "CUSTOMER", suffix: `customer-${suffix}` });
  const { account: financeAccount } = await createStaffUserFixture("FINANCE", suffix);
  const sellerFields = { sellerGstin: seller.gstin, sellerLegalName: seller.legalName };

  await loginViaUi(page, customerAccount);
  await reserveAndPay(page, listing.id, 2);
  const cancelled = await waitForReservation({ userId: customer.id, listingId: listing.id });
  expect(cancelled).toMatchObject({ status: "CONFIRMED", invoiceFlow: "V2", sellerType: "STUDIO", ...sellerFields });
  const paid = cancelled.Transaction[0].amount;
  expect(paid).toBeGreaterThan(0);
  const paidDocuments = await documentsOf(cancelled.id);
  expect(paidDocuments).toEqual([{ number: expect.any(String), type: "RECEIPT_VOUCHER", total: paid, ...sellerFields }]);
  const [receipt] = paidDocuments;
  const receiptVoucher = await prisma.paymentVoucher.findUniqueOrThrow({ where: { voucherNumber: receipt.number } });

  await gotoApp(page, "/dashboard/bookings");
  await openCardMenuItem(page, "View details");
  const receiptDocuments = page.getByRole("dialog", { name: "Booking details" }).getByRole("region", { name: "Documents" });
  const receiptHref = `/api/documents/vouchers/${receiptVoucher.id}?download=1`;
  await expectDocumentLinks(receiptDocuments, { "Receipt voucher": receiptHref });
  await expectPdfDownload(page, receiptHref);

  await gotoApp(page, "/dashboard/bookings");
  await openCardMenuItem(page, "Cancel booking");
  const cancelDialog = page.getByTestId("cancel-booking");
  await expect(cancelDialog).toContainText("Cancelled 24 to 72 hours before the start, so half is refunded.");
  await expect(cancelDialog).toContainText(`Paid${formatINR(paid)}`);
  await expect(cancelDialog).toContainText(`Refund${formatINR(paid / 2)}`);
  await cancelDialog.getByTestId("cancel-booking-primary-action").click();
  await expect(page.getByText("Booking cancelled")).toBeVisible({ timeout: DOCUMENT_ISSUE_TIMEOUT });
  await expect(page.getByText(/partially refunded/i)).toBeVisible();

  expect((await prisma.reservation.findUniqueOrThrow({ where: { id: cancelled.id } })).status).toBe("PARTIALLY_REFUNDED");
  const cancelledDocuments = await documentsOf(cancelled.id);
  expect(cancelledDocuments).toEqual([
    receipt,
    { number: expect.any(String), type: "REFUND_VOUCHER", total: paid / 2, ...sellerFields },
    { number: expect.any(String), type: "CUSTOMER_STUDIO_TAX_INVOICE", total: paid / 2, ...sellerFields },
  ]);
  const [refundVoucher, cancellationInvoice] = await Promise.all([
    prisma.paymentVoucher.findUniqueOrThrow({ where: { voucherNumber: cancelledDocuments[1].number } }),
    prisma.invoice.findFirstOrThrow({ where: { invoiceNumber: cancelledDocuments[2].number } }),
  ]);
  await expectDocumentLinks(await bookingDocuments(page, cancelled.id), {
    "Receipt voucher": receiptHref,
    "Refund voucher": `/api/documents/vouchers/${refundVoucher.id}?download=1`,
    "Customer invoice": `/api/documents/invoices/${cancellationInvoice.id}?download=1`,
  });

  await reserveAndPay(page, listing.id, 7);
  const completed = await waitForReservation({ userId: customer.id, listingId: listing.id });
  expect(completed.id).not.toBe(cancelled.id);
  expect(completed).toMatchObject({ status: "CONFIRMED", invoiceFlow: "V2", sellerType: "STUDIO", ...sellerFields });
  await startBookingNow(completed.id);

  await page.context().clearCookies();
  await loginViaUi(page, ownerAccount);
  await gotoApp(page, "/dashboard/reservations");
  await page.getByRole("button", { name: "Check in" }).click();
  await expect(page.getByText("Reservation checked in")).toBeVisible();
  await page.getByRole("button", { name: "Complete session" }).click();
  await expect(page.getByText("Reservation completed")).toBeVisible({ timeout: DOCUMENT_ISSUE_TIMEOUT });

  expect((await prisma.reservation.findUniqueOrThrow({ where: { id: completed.id } })).status).toBe("COMPLETED");
  const completedPaid = completed.Transaction[0].amount;
  const completedDocuments = await documentsOf(completed.id);
  expect(completedDocuments).toEqual([
    { number: expect.any(String), type: "RECEIPT_VOUCHER", total: completedPaid, ...sellerFields },
    { number: expect.any(String), type: "CUSTOMER_STUDIO_TAX_INVOICE", total: completedPaid, ...sellerFields },
  ]);
  const finalInvoice = await prisma.invoice.findFirstOrThrow({ where: { invoiceNumber: completedDocuments[1].number } });
  const finalInvoiceHref = `/api/documents/invoices/${finalInvoice.id}?download=1`;
  const hostDocuments = await bookingDocuments(page, completed.id, true);
  await expect(hostDocuments.getByRole("link", { name: "Download Customer invoice", exact: true })).toHaveAttribute("href", finalInvoiceHref);
  await expectPdfDownload(page, finalInvoiceHref);

  await page.context().clearCookies();
  await loginAdmin(page, financeAccount.email, financeAccount.password, /\/admin\/dashboard\/bookings/);
  await gotoApp(page, `${adminBaseUrl()}/admin/dashboard/finance`);
  await expect(page.getByRole("link", { name: "Customer documents" })).toBeVisible();
  const month = currentMonthKey();
  await pickOption(page, "#finance-month", new RegExp(`^${monthLabel(month)}$`));
  await expect(page).toHaveURL(new RegExp(`month=${month}`));

  await expectFinanceRows(page, cancelled.bookingId, cancelledDocuments, seller);
  await expectFinanceRows(page, completed.bookingId, completedDocuments, seller);

  await page.getByRole("button", { name: "Filters" }).click();
  await pickOption(page, "#finance-filter-seller", new RegExp(`^${seller.legalName} \\(${seller.gstin}\\)$`), seller.gstin);
  await expect(page).toHaveURL(new RegExp(`seller=${seller.gstin}`));
  await expect(page.getByRole("row").filter({ hasText: completed.bookingId })).toHaveCount(completedDocuments.length);

  await page.getByRole("button", { name: "Download" }).click();
  const zipDownload = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "PDFs as ZIP" }).click();
  const zip = await zipDownload;
  expect(await zip.failure()).toBeNull();
  expect(zip.suggestedFilename()).toBe(`contcave-customer-documents-${month}.zip`);
  const archive = await fs.readFile(await zip.path());
  expect(archive.subarray(0, 2).toString()).toBe("PK");
  for (const document of completedDocuments) expect(archive.includes(document.number)).toBe(true);
});
