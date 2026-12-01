import crypto from "node:crypto";

import { afterAll, describe, expect, it, vi } from "vitest";

import { InvoiceService } from "@/lib/invoice/service";
import { payoutDueAfterCompletion } from "@/lib/payout/dueDate";
import { damageProofFolder } from "@/lib/post-booking/damageClaim";
import { PostBookingService } from "@/lib/post-booking/service";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { trackCreated } from "../support/run-state";

vi.mock("@/lib/cashfree/cashfree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cashfree/cashfree")>()),
  cfCreateOrder: vi.fn(async (input: { transaction_id: string }) => ({
    order_id: `qa_damage_order_${input.transaction_id}`,
    payment_session_id: `qa_damage_session_${input.transaction_id}`,
  })),
}));

const SELLER_GSTIN = "29ABCDE1234F1Z5";
const createdChargeIds: string[] = [];

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { resource: "AdditionalCharge", resourceId: { in: createdChargeIds } } });
  await prisma.additionalCharge.deleteMany({ where: { id: { in: createdChargeIds } } });
});

async function createV2Booking(suffix: string) {
  const user = async (role: "OWNER" | "CUSTOMER" | "ADMIN") => {
    const created = await prisma.user.create({
      data: {
        name: `QA damage ${role.toLowerCase()} ${suffix}`,
        email: qaEmail(role === "OWNER" ? "owner" : "customer", `damage-${role}-${suffix}`),
        phone: qaPhone(role === "OWNER" ? "owner" : "customer"),
        role,
      },
    });
    trackCreated("user", created.id);
    return created;
  };
  const [owner, customer, admin] = [await user("OWNER"), await user("CUSTOMER"), await user("ADMIN")];

  const paymentDetails = await prisma.paymentDetails.create({
    data: {
      userId: owner.id,
      accountHolderName: "QA Owner",
      bankName: "QA Bank",
      accountNumber: "1234567890",
      ifscCode: "HDFC0001234",
      companyName: `QA Damage Studio LLP ${suffix}`,
      gstin: SELLER_GSTIN,
      cashfreeVendorId: `qa_damage_vendor_${suffix}`,
    },
  });
  trackCreated("paymentDetails", paymentDetails.id);

  const listing = await prisma.listing.create({
    data: {
      slug: `qa-damage-studio-${suffix}`.toLowerCase(),
      title: `QA Damage Studio ${suffix}`,
      description: "<p>QA damage test studio</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"],
      category: "Indoor Studio",
      locationValue: "Bengaluru",
      actualLocation: { display_name: "Bengaluru, Karnataka", state: "Karnataka" },
      propertyStateCode: "29",
      price: 1000,
      userId: owner.id,
      amenities: [],
      otherAmenities: [],
      addons: [],
      operationalDays: { start: "Mon", end: "Sun" },
      operationalHours: { start: "9:00 AM", end: "9:00 PM" },
      minimumBookingHours: 1,
      maximumPax: 10,
      instantBooking: true,
      type: ["Photography"],
      terms: true,
      status: "VERIFIED",
      active: true,
      hasSets: false,
      setsHaveSamePrice: false,
    },
  });
  trackCreated("listing", listing.id);

  const reservation = await prisma.reservation.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      bookingId: `BKG-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      startDate: new Date("2026-07-15T05:30:00.000Z"),
      startTime: "11:00 AM",
      endTime: "1:00 PM",
      totalPrice: 1180,
      totalPriceInt: 1180,
      status: "COMPLETED",
      completedAt: new Date(),
      invoiceFlow: "V2",
      sellerType: "STUDIO",
      sellerGstin: SELLER_GSTIN,
      sellerLegalName: paymentDetails.companyName,
      sellerStateCode: "29",
    },
  });
  trackCreated("reservation", reservation.id);

  const base = await prisma.transaction.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      reservationId: reservation.id,
      bookingId: reservation.bookingId,
      amount: 1180,
      status: "SUCCESS",
      purpose: "BASE_BOOKING",
      cfTxnRef: `qa_damage_base_${suffix}`,
      gstOwnedBy: "STUDIO",
      baseAmountBeforeGst: 1000,
      payoutAmountToOwner: 1060,
      metadata: { note: "qa damage base" },
    },
  });
  trackCreated("transaction", base.id);
  return { owner, customer, admin, reservation, base };
}

describe("V2 damage claims", () => {
  it("approve then pay issues a damage receipt, pays the studio 100% and stays off the invoice and monthly document", async () => {
    const suffix = `damage-${Date.now()}`;
    const { owner, admin, reservation, base } = await createV2Booking(suffix);
    const proofDocumentRef = `r2-private://users/${owner.id}/${damageProofFolder(reservation.id)}/${crypto.randomBytes(16).toString("hex")}.pdf`;

    await expect(PostBookingService.createAdditionalCharge({
      reservationId: reservation.id, ownerId: owner.id, type: "DAMAGE", items: [{ name: "Softbox", qty: 1, unitPrice: 4500 }], note: "Broken softbox",
    })).rejects.toThrow(/bill or quote/);

    const claim = await PostBookingService.createAdditionalCharge({
      reservationId: reservation.id, ownerId: owner.id, type: "DAMAGE", items: [{ name: "Softbox", qty: 1, unitPrice: 4500 }], note: "Broken softbox", proofDocumentRef,
    });
    createdChargeIds.push(claim.id);
    expect(claim.status).toBe("AWAITING_APPROVAL");
    expect(await prisma.transaction.count({ where: { additionalChargeId: claim.id } })).toBe(0);

    await PostBookingService.approveDamageClaim(claim.id, admin.id);
    await expect(PostBookingService.approveDamageClaim(claim.id, admin.id)).rejects.toThrow(/awaiting approval/);
    const approved = await prisma.additionalCharge.findUniqueOrThrow({ where: { id: claim.id } });
    expect(approved).toMatchObject({ status: "PENDING_PAYMENT", approvedById: admin.id });
    expect(approved.approvedAt).toBeInstanceOf(Date);

    const pending = await prisma.transaction.findFirstOrThrow({ where: { additionalChargeId: claim.id } });
    trackCreated("transaction", pending.id);
    await PostBookingService.applyAdditionalChargePayment(pending.id, "qa_damage_payment");

    const paid = await prisma.transaction.findUniqueOrThrow({ where: { id: pending.id } });
    expect(paid).toMatchObject({ status: "SUCCESS", payoutAmountToOwner: 4500, payoutPercentToOwner: 100, baseAmountBeforeGst: 4500 });
    expect(paid.payoutDueAt?.toISOString()).toBe(payoutDueAfterCompletion(paid.updatedAt).toISOString());

    const receipts = await prisma.paymentVoucher.findMany({ where: { transactionId: pending.id } });
    receipts.forEach((voucher) => trackCreated("voucher", voucher.id));
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({
      voucherType: "DAMAGE_RECEIPT",
      amount: 4500,
      gstAmount: 0,
      sellerGstin: SELLER_GSTIN,
      status: "EMAIL_SENT",
    });
    expect(receipts[0].voucherNumber).toMatch(/^DR[0-9A-Z]{4}-\d{4}-\d{3,}$/);
    expect(receipts[0].cgstAmount ?? 0).toBe(0);
    expect(receipts[0].igstAmount ?? 0).toBe(0);

    const outcomes = await InvoiceService.issueBookingEndInvoices(reservation.id);
    expect(outcomes.every((outcome) => outcome.ok)).toBe(true);
    const invoices = await prisma.invoice.findMany({ where: { reservationId: reservation.id } });
    invoices.forEach((invoice) => trackCreated("invoice", invoice.id));
    expect(invoices).toHaveLength(1);
    expect(invoices[0].transactionIds).toEqual([base.id]);
    expect(invoices[0].totalAmount).toBe(1180);

    const monthly = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: owner.id,
      periodStart: new Date("2026-06-30T18:30:00.000Z"),
      periodEnd: new Date("2026-07-31T18:20:00.000Z"),
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    });
    expect(monthly).not.toBeNull();
    trackCreated("invoice", monthly!.invoice.id);
    expect(monthly!.invoice.amount).toBe(120);
    expect(monthly!.invoice.igstAmount).toBe(21.6);
  });

  it("an admin rejection closes the claim with its reason and no payment link", async () => {
    const suffix = `damage-reject-${Date.now()}`;
    const { owner, admin, reservation } = await createV2Booking(suffix);
    const claim = await PostBookingService.createAdditionalCharge({
      reservationId: reservation.id,
      ownerId: owner.id,
      type: "DAMAGE",
      items: [{ name: "Backdrop", qty: 1, unitPrice: 2000 }],
      note: "Torn backdrop",
      proofDocumentRef: `r2-private://users/${owner.id}/${damageProofFolder(reservation.id)}/${crypto.randomBytes(16).toString("hex")}.jpg`,
    });
    createdChargeIds.push(claim.id);

    await PostBookingService.rejectDamageClaim(claim.id, admin.id, "Quote is for a new backdrop, not a repair");
    expect(await prisma.additionalCharge.findUniqueOrThrow({ where: { id: claim.id } })).toMatchObject({
      status: "REJECTED",
      rejectedReason: "Quote is for a new backdrop, not a repair",
    });
    expect(await prisma.transaction.count({ where: { additionalChargeId: claim.id } })).toBe(0);
    await expect(PostBookingService.approveDamageClaim(claim.id, admin.id)).rejects.toThrow(/awaiting approval/);
  });
});
