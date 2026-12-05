import crypto from "node:crypto";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

import { TRANSACTION_OPTIONS } from "../../lib/db/transactionOptions";
import type { LatLng } from "../../lib/geo";
import { toGeoPoint } from "../../lib/listing/location";
import { getE2EConnectionEnv } from "./env";
import { validGstin } from "./gstin";
import { readRunState, trackCreated } from "./run-state";

const env = getE2EConnectionEnv();

export const prisma = new PrismaClient({ transactionOptions: TRANSACTION_OPTIONS });

const CONNAUGHT_PLACE: LatLng = [28.62868, 77.21905];

export type QAAccount = {
  email: string;
  password: string;
  name: string;
  phone: string;
};

export function qaEmail(role: "owner" | "customer", suffix = "") {
  const state = readRunState();
  const base =
    role === "owner"
      ? process.env.E2E_TEST_OWNER_EMAIL
      : process.env.E2E_TEST_CUSTOMER_EMAIL;

  if (!base) {
    const safeSuffix = suffix ? `-${suffix}` : "";
    const localPart = `${state.runId}-${role}${safeSuffix}`.replace(/[^a-zA-Z0-9._-]/g, "-");
    return `${localPart}@${env.emailDomain}`;
  }

  const atIndex = base.lastIndexOf("@");
  if (atIndex <= 0) return base;

  const local = base.slice(0, atIndex);
  const domain = base.slice(atIndex);
  const compactRunId = state.runId.replace(/^qa-e2e-/, "").slice(-6);
  const suffixHash = crypto.createHash("sha1").update(suffix || role).digest("hex").slice(0, 8);
  const seed = `${compactRunId}-${suffixHash}`;
  const maxEmailLength = 50;
  const suffixSegment = `-${seed}`;
  const maxLocalLength = Math.max(1, maxEmailLength - domain.length - suffixSegment.length);
  return `${local.slice(0, maxLocalLength)}${suffixSegment}${domain}`.toLowerCase();
}

export function qaPhone(role: "owner" | "customer") {
  const configured =
    role === "owner"
      ? process.env.E2E_TEST_OWNER_PHONE
      : process.env.E2E_TEST_CUSTOMER_PHONE;

  if (configured) return configured.replace(/\D/g, "").slice(-10);

  const digitSeed = `${Date.now()}`.slice(-8);
  return `9${role === "owner" ? "8" : "7"}${digitSeed}`.slice(0, 10);
}

export function qaAccount(role: "owner" | "customer", suffix = ""): QAAccount {
  const state = readRunState();
  const displaySeed = state.runId.replace(/^qa-e2e-/, "").slice(-6);

  return {
    email: qaEmail(role, suffix),
    password: "QaPass12345",
    name: `QA ${role} ${displaySeed}`,
    phone: qaPhone(role),
  };
}

export async function waitForUserByEmail(email: string, timeoutMs = 30_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      trackCreated("user", user.id);
      return user;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for QA user ${email}`);
}

export async function waitForListingByTitle(title: string, timeoutMs = 60_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const listing = await prisma.listing.findFirst({ where: { title } });
    if (listing) {
      trackCreated("listing", listing.id);
      return listing;
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`Timed out waiting for QA listing ${title}`);
}

export async function waitForReservation(params: {
  userId: string;
  listingId: string;
  timeoutMs?: number;
}) {
  const startedAt = Date.now();
  const timeoutMs = params.timeoutMs ?? 180_000;

  while (Date.now() - startedAt < timeoutMs) {
    const reservation = await prisma.reservation.findFirst({
      where: {
        userId: params.userId,
        listingId: params.listingId,
        markedForDeletion: false,
      },
      orderBy: { createdAt: "desc" },
      include: { Transaction: { orderBy: { createdAt: "desc" } } },
    });

    if (reservation) {
      trackCreated("reservation", reservation.id);
      reservation.Transaction.forEach((txn) => trackCreated("transaction", txn.id));
      return reservation;
    }

    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }

  const transactions = await prisma.transaction.findMany({
    where: {
      userId: params.userId,
      listingId: params.listingId,
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: {
      id: true,
      status: true,
      amount: true,
      cfOrderId: true,
      cfTxnRef: true,
      reservationId: true,
      bookingId: true,
      description: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  transactions.forEach((txn) => trackCreated("transaction", txn.id));

  throw new Error(
    `Timed out waiting for reservation for listing ${params.listingId}. Latest transactions: ${JSON.stringify(
      transactions,
      null,
      2
    )}`
  );
}

export async function createUserFixture(params: {
  role: "OWNER" | "CUSTOMER";
  verified?: boolean;
  suffix: string;
}) {
  const account = qaAccount(params.role === "OWNER" ? "owner" : "customer", params.suffix);
  const hashedPassword = await bcrypt.hash(account.password, 12);

  const user = await prisma.user.create({
    data: {
      email: account.email,
      name: account.name,
      phone: account.phone,
      hashedPassword,
      role: params.role,
      ...(params.verified
        ? {
            email_verified: true,
            phone_verified: true,
            aadhaar_verified: true,
            bank_verified: true,
            is_verified: true,
            verification_stage: 3,
            verified_at: new Date(),
            bank_verified_name: account.name,
            aadhaar_last4: "1234",
            verified_via: ["e2e_fixture"],
          }
        : {}),
    },
  });

  trackCreated("user", user.id);
  return { account, user };
}

export async function createActiveListingFixture(ownerId: string, suffix: string) {
  const state = readRunState();
  const title = `${state.runId} Active Studio ${suffix}`;
  const listing = await prisma.listing.create({
    data: {
      slug: `${state.runId}-active-studio-${suffix}`.toLowerCase(),
      title,
      description:
        "<p>QA active studio for guarded staging booking tests. This listing is created by automation and should be removed after the run.</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"],
      category: "Indoor Studio",
      locationValue: "Delhi",
      propertyStateCode: "07",
      actualLocation: {
        latlng: CONNAUGHT_PLACE,
        label: "Delhi",
        value: "Delhi",
        display_name: "Connaught Place, New Delhi, Delhi, India",
        state: "Delhi",
      },
      locationPoint: toGeoPoint(CONNAUGHT_PLACE),
      price: 1500,
      userId: ownerId,
      amenities: [],
      otherAmenities: ["QA lighting"],
      addons: [{ name: "QA Smoke Machine", price: 250, qty: 1 }],
      carpetArea: 1200,
      operationalDays: { start: "Mon", end: "Sun" },
      operationalHours: { start: "9:00 AM", end: "9:00 PM" },
      minimumBookingHours: 2,
      maximumPax: 12,
      instantBooking: true,
      type: ["Fashion Shoot"],
      verifications: { documents: [{ original_filename: "fixture.pdf", bytes: 128, url: "https://assets.contcave.com/e2e/fixture.pdf" }] },
      terms: true,
      status: "VERIFIED",
      active: true,
      hasSets: false,
      setsHaveSamePrice: false,
      customTerms: "<p>QA fixture terms.</p>",
    },
  });

  trackCreated("listing", listing.id);
  return listing;
}

/** Registers an owner for GST as a Delhi company with a valid GSTIN unique to this run, so their studios sell in their own name. */
export async function createGstStudioProfileFixture(ownerId: string, suffix: string) {
  const state = readRunState();
  const digits = state.runId.replace(/\D/g, "").slice(-5).padStart(5, "0");
  const pan = `QAEC${"ABCDEFGHIJ"[Number(digits[0])]}${digits.slice(1)}Q`;
  const gstin = validGstin("07", pan);
  const legalName = `${state.runId} Studios Pvt Ltd ${suffix}`;
  const paymentDetails = await prisma.paymentDetails.create({
    data: {
      userId: ownerId,
      accountHolderName: "QA Studio Owner",
      bankName: "QA Bank",
      accountNumber: "1234567890",
      ifscCode: "HDFC0001234",
      companyName: legalName,
      companyAddress: "Connaught Place, New Delhi, Delhi 110001",
      gstin,
      gstinStateCode: "07",
    },
  });
  trackCreated("paymentDetails", paymentDetails.id);
  return { legalName, gstin };
}

export async function createStaffUserFixture(role: "ADMIN" | "FINANCE", suffix: string) {
  const account = qaAccount("owner", `${role.toLowerCase()}-${suffix}`);
  const hashedPassword = await bcrypt.hash(account.password, 12);

  const user = await prisma.user.create({
    data: {
      email: account.email,
      name: account.name,
      phone: account.phone,
      hashedPassword,
      role,
      email_verified: true,
      phone_verified: true,
      aadhaar_verified: true,
      bank_verified: true,
      is_verified: true,
      verification_stage: 3,
      verified_at: new Date(),
      bank_verified_name: account.name,
      aadhaar_last4: "4321",
      aadhaar_ref_id: `aadhaar-ref-${role}-${suffix}`,
      verified_via: ["e2e_staff_fixture"],
    },
  });

  trackCreated("user", user.id);
  return { account, user };
}

export async function createGuestDocumentsFixture(guestId: string, suffix: string) {
  const state = readRunState();
  const pdfUrl = "https://example.com/contcave-e2e.pdf";
  const invoice = await prisma.invoice.create({
    data: {
      invoiceNumber: `${state.runId}-INV-${suffix}`,
      userId: guestId,
      amount: 1000,
      totalAmount: 1180,
      invoiceUrl: pdfUrl,
    },
  });
  trackCreated("invoice", invoice.id);

  const voucher = await prisma.paymentVoucher.create({
    data: {
      voucherNumber: `${state.runId}-RV-${suffix}`,
      userId: guestId,
      amount: 1180,
      voucherUrl: pdfUrl,
      voucherType: "RECEIPT_VOUCHER",
      financialYear: "2026-27",
      sequence: 1,
      idempotencyKey: `${state.runId}-voucher-${suffix}`,
    },
  });
  trackCreated("voucher", voucher.id);

  return { invoice, voucher };
}
