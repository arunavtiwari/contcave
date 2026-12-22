"use client";

import Link from "next/link";
import React, { useState } from "react";

import { saveBillingInfo } from "@/app/actions/billingActions";
import GstStateSelect from "@/components/inputs/GstStateSelect";
import Modal from "@/components/modals/Modal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Checkbox from "@/components/ui/Checkbox";
import Input from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";
import { GST_PERCENT } from "@/constants/gst";
import { isValidGstStateCode } from "@/constants/gstStateCodes";
import { BUSINESS_INVOICES_BLOCKED_MESSAGE, gstinStateCode, requiresRecipientAddress } from "@/lib/booking/invoiceRecipient";
import { formatINR } from "@/lib/utils";
import { businessBillingSchema } from "@/schemas/billing";

type GSTDetails = {
  companyName: string;
  gstin: string;
  billingAddress: string;
};

export type ShootDetails = {
  pax: number;
  shootType?: string;
};

/** Who the invoice is for: the customer's state always, name and address from the Rule 46(e) threshold. */
export type InvoiceRecipient = {
  customerStateCode: string;
  customerName?: string;
  customerAddress?: string;
};

type BusinessBilling = GSTDetails & { stateCode: string };

/** Booking without logging in: the details that identify the guest. */
export type GuestCheckoutDetails = {
  name: string;
  phone: string;
  email: string;
  /** GST billing typed at checkout (guests have no saved billing records). */
  billing: BusinessBilling | null;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type BookingSummaryModalProps = {
  isOpen: boolean;
  onCloseAction: () => void;
  onConfirmAction: (billingDetailId: string | null, shootDetails: ShootDetails, recipient: InvoiceRecipient, guest?: GuestCheckoutDetails) => void;
  /** Not logged in: collect name, phone and email instead of using an account. */
  isGuest?: boolean;
  /** Switch to logging in instead of booking as a guest. */
  onLoginAction?: () => void;
  maximumPax?: number | null;
  finalTotal: number;
  bookingFee: number;
  addonsSum: number;
  platformFee: number;
  gstAmount: number;
  gstDetails: GSTDetails;
  setGstDetailsAction: (v: GSTDetails) => void;
  contcaveNote?: string | null;
  /** Why the studio has to approve this booking; null when it is confirmed at once. */
  approval?: "ALWAYS" | "SHORT_NOTICE" | null;
  /** Signed-in customer's account name, prefilled as the invoice name. */
  accountName?: string | null;
  /** The studio's owner is over ₹5 crore turnover: business (GSTIN) invoices are refused. */
  businessInvoicesBlocked?: boolean;
};

export default function BookingSummaryModal({
  isOpen,
  onCloseAction,
  onConfirmAction,
  finalTotal,
  bookingFee,
  addonsSum,
  platformFee,
  gstAmount,
  gstDetails,
  setGstDetailsAction,
  contcaveNote,
  approval = null,
  maximumPax,
  isGuest = false,
  onLoginAction,
  accountName,
  businessInvoicesBlocked = false,
}: BookingSummaryModalProps) {
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestErrors, setGuestErrors] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [pax, setPax] = useState("");
  const [shootType, setShootType] = useState("");
  const [paxError, setPaxError] = useState<string | null>(null);
  const [needGST, setNeedGST] = useState(false);
  const [agree, setAgree] = useState(false);
  const [gstError, setGstError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [stateCode, setStateCode] = useState("");
  const [stateError, setStateError] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState(accountName ?? "");
  const [recipientAddress, setRecipientAddress] = useState("");
  const [recipientErrors, setRecipientErrors] = useState<{ name?: string; address?: string }>({});
  const needsAddress = requiresRecipientAddress(finalTotal, needGST);
  const businessBlocked = needGST && businessInvoicesBlocked;

  const validateRecipient = (name: string): InvoiceRecipient | null => {
    const customerStateCode = stateCode;
    setStateError(isValidGstStateCode(customerStateCode) ? null : "Select your state.");
    if (!needsAddress) return isValidGstStateCode(customerStateCode) ? { customerStateCode } : null;
    const customerName = name.trim();
    const customerAddress = recipientAddress.trim();
    const errors: typeof recipientErrors = {};
    if (customerName.length < 2) errors.name = "Enter your full name.";
    if (customerAddress.length < 10) errors.address = "Enter your full address.";
    setRecipientErrors(errors);
    if (!isValidGstStateCode(customerStateCode) || Object.keys(errors).length > 0) return null;
    return { customerStateCode, customerName, customerAddress };
  };

  const validateGuest = (): GuestCheckoutDetails | null => {
    const name = guestName.trim();
    const phone = guestPhone.replace(/\D/g, "").slice(-10);
    const email = guestEmail.trim().toLowerCase();
    const errors: typeof guestErrors = {};
    if (name.length < 2) errors.name = "Enter your name.";
    if (!/^[6-9]\d{9}$/.test(phone)) errors.phone = "Enter a valid 10-digit mobile number.";
    if (!EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address.";
    setGuestErrors(errors);
    if (Object.keys(errors).length > 0) return null;
    return { name, phone, email, billing: null };
  };

  const handleConfirm = async () => {
    const guest = isGuest ? validateGuest() : null;
    const recipient = validateRecipient(isGuest ? guestName : recipientName);
    const paxCount = Number(pax);
    const paxProblem = !Number.isInteger(paxCount) || paxCount < 1
      ? "Enter the number of people in the shoot."
      : maximumPax && paxCount > maximumPax
        ? `This studio allows up to ${maximumPax} people.`
        : null;
    setPaxError(paxProblem);
    if ((isGuest && !guest) || !recipient || paxProblem) return;
    if (businessBlocked) {
      setGstError(BUSINESS_INVOICES_BLOCKED_MESSAGE);
      return;
    }
    const shootDetails: ShootDetails = { pax: paxCount, shootType: shootType.trim() || undefined };

    setSaving(true);

    if (needGST) {
      const billing: BusinessBilling = { ...gstDetails, stateCode: recipient.customerStateCode };
      const check = businessBillingSchema.safeParse(billing);

      if (!check.success) {
        setGstError(check.error.issues[0].message);
        setSaving(false);
        return;
      }

      // Guests have no account session to save billing to; it's sent with the payment instead.
      if (guest) {
        setGstDetailsAction({ ...gstDetails });
        onConfirmAction(null, shootDetails, recipient, { ...guest, billing });
        setSaving(false);
        return;
      }

      try {
        const billingRecord = await saveBillingInfo({
          companyName: gstDetails.companyName,
          gstin: gstDetails.gstin,
          billingAddress: gstDetails.billingAddress,
          stateCode: billing.stateCode,
          isDefault: true,
        });

        if (!billingRecord.success || !billingRecord.data) {
          throw new Error(billingRecord.error || "Unable to save billing information");
        }

        setGstDetailsAction({ ...gstDetails });

        onConfirmAction(billingRecord.data.id || null, shootDetails, recipient);
      } catch (err: unknown) {
        console.error(err);
        if (err instanceof Error) {
          setGstError(err.message);
        } else {
          setGstError("Something went wrong");
        }
      } finally {
        setSaving(false);
      }
    } else {
      onConfirmAction(null, shootDetails, recipient, guest ?? undefined);
      setSaving(false);
    }
  };

  const bodyContent = (
    <div className="flex flex-col gap-6 pt-2">
      {contcaveNote && (
        <Alert variant="info" role="note" data-testid="booking-summary-contcave-note">
          <AlertTitle>Note from ContCave</AlertTitle>
          <AlertDescription>
            <p className="whitespace-pre-line">{contcaveNote}</p>
          </AlertDescription>
        </Alert>
      )}
      {approval && (
        <Alert variant="info" role="note" data-testid="booking-summary-approval">
          <AlertTitle>The studio needs to approve this booking</AlertTitle>
          <AlertDescription>
            <p>
              {approval === "SHORT_NOTICE" && "Bookings that start within 24 hours need the studio's approval. "}
              You pay now, and get a full refund if the studio declines or doesn&apos;t reply in time.
            </p>
          </AlertDescription>
        </Alert>
      )}
      <div className="space-y-3 text-muted-foreground">
        <div className="flex justify-between text-sm">
          <p>Booking fee</p>
          <p>{formatINR(bookingFee)}</p>
        </div>
        <div className="flex justify-between text-sm">
          <p>Addons</p>
          <p>{formatINR(addonsSum)}</p>
        </div>
        <div className="flex justify-between text-sm">
          <p>Platform fee</p>
          <p>{formatINR(platformFee)}</p>
        </div>
        <div className="flex justify-between text-sm">
          <p>GST ({GST_PERCENT}%)</p>
          <p>{formatINR(gstAmount)}</p>
        </div>
        <hr className="border-border/40" />
        <div className="flex justify-between font-bold text-foreground text-base">
          <p>Total</p>
          <p>{formatINR(finalTotal)}</p>
        </div>
      </div>

      {isGuest && (
        <div className="space-y-4" data-testid="guest-checkout-details">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">Your details</p>
            {onLoginAction && (
              <Button variant="link" size="sm" className="text-xs font-normal text-muted-foreground hover:text-foreground" onClick={onLoginAction} label="Have an account? Log in" />
            )}
          </div>
          <Input
            id="guestName" placeholder="e.g. Priya Sharma"
            label="Full name"
            required
            autoComplete="name"
            maxLength={100}
            value={guestName}
            error={guestErrors.name}
            onChange={(e) => { setGuestName(e.target.value); setGuestErrors((prev) => ({ ...prev, name: undefined })); }}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="guestPhone"
              label="Mobile number"
              required
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={14}
              placeholder="9876543210"
              value={guestPhone}
              error={guestErrors.phone}
              onChange={(e) => { setGuestPhone(e.target.value); setGuestErrors((prev) => ({ ...prev, phone: undefined })); }}
            />
            <Input
              id="guestEmail"
              label="Email"
              required
              type="email"
              autoComplete="email"
              maxLength={255}
              placeholder="you@example.com"
              value={guestEmail}
              error={guestErrors.email}
              onChange={(e) => { setGuestEmail(e.target.value); setGuestErrors((prev) => ({ ...prev, email: undefined })); }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            No account needed. We&apos;ll send your confirmation and invoice to this email, with a link to view your booking.
          </p>
          <hr className="border-border/40" />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          id="pax"
          label="Number of people"
          required
          type="number"
          min={1}
          max={maximumPax || undefined}
          placeholder={maximumPax ? `Up to ${maximumPax}` : "e.g. 4"}
          value={pax}
          error={paxError ?? undefined}
          onChange={(e) => {
            setPax(e.target.value);
            setPaxError(null);
          }}
        />
        <Input
          id="shootType"
          label="Type of shoot (optional)"
          maxLength={100}
          placeholder="e.g. Product shoot, podcast"
          value={shootType}
          onChange={(e) => setShootType(e.target.value)}
        />
      </div>

      <GstStateSelect
        id="customerState"
        label="Your state"
        required
        value={stateCode}
        error={stateError ?? undefined}
        onChange={(code) => {
          setStateCode(code);
          setStateError(null);
        }}
      />

      {needsAddress && !isGuest && (
        <Input
          id="recipientName"
          label="Full name"
          required
          autoComplete="name"
          maxLength={100}
          placeholder="e.g. Priya Sharma"
          value={recipientName}
          error={recipientErrors.name}
          onChange={(e) => { setRecipientName(e.target.value); setRecipientErrors((prev) => ({ ...prev, name: undefined })); }}
        />
      )}
      {needsAddress && (
        <Textarea
          id="recipientAddress"
          label="Full address"
          required
          autoComplete="street-address"
          maxLength={500}
          placeholder="House, street, area, city, PIN code"
          value={recipientAddress}
          error={recipientErrors.address}
          onChange={(e) => { setRecipientAddress(e.target.value); setRecipientErrors((prev) => ({ ...prev, address: undefined })); }}
        />
      )}

      <div className="space-y-4">
        <Checkbox
          id="needGst"
          label="Need GST billing details?"
          checked={needGST}
          onCheckedChange={setNeedGST}
        />

        {businessBlocked && (
          <Alert variant="warning" data-testid="business-invoices-blocked">
            <AlertDescription>{BUSINESS_INVOICES_BLOCKED_MESSAGE}</AlertDescription>
          </Alert>
        )}

        {needGST && !businessBlocked && (
          <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
            <Input
              id="companyName"
              label="Company name"
              placeholder="e.g. Acme Corp Pvt Ltd"
              value={gstDetails.companyName}
              onChange={(e) =>
                setGstDetailsAction({ ...gstDetails, companyName: e.target.value })
              }
            />
            <Input
              id="gstin"
              label="GSTIN"
              maxLength={15}
              value={gstDetails.gstin}
              onChange={(e) => {
                const gstin = e.target.value.toUpperCase();
                setGstDetailsAction({ ...gstDetails, gstin });
                const code = gstinStateCode(gstin);
                if (isValidGstStateCode(code)) {
                  setStateCode(code);
                  setStateError(null);
                }
              }}
              placeholder="XXABCDE1234F2Z5"
            />
            <Textarea
              id="billingAddress"
              label="Billing address"
              placeholder="123, Business Park..."
              value={gstDetails.billingAddress}
              onChange={(e) =>
                setGstDetailsAction({ ...gstDetails, billingAddress: e.target.value })
              }
            />
          </div>
        )}

        {gstError && !businessBlocked && <p className="text-sm text-danger-text">{gstError}</p>}

        <p className="text-xs leading-relaxed text-muted-foreground">
          You receive a payment receipt after payment. Your tax invoice is emailed when your booking ends.
        </p>

        <div className="p-4 bg-muted/50 rounded-xl border border-border/50">
          <div className="flex items-start gap-3">
            <Checkbox
              aria-labelledby="booking-terms-label"
              checked={agree}
              onCheckedChange={setAgree}
            />
            <p id="booking-terms-label" className="text-xs text-muted-foreground leading-relaxed">
              I agree to the{" "}
              <Link href="/terms-and-conditions" target="_blank" className="text-foreground font-semibold underline">
                Terms & Conditions
              </Link>{" "}
              and{" "}
              <Link href="/privacy-policy" target="_blank" className="text-foreground font-semibold underline">
                Privacy Policy
              </Link>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      testId="booking-summary-modal"
      onCloseAction={onCloseAction}
      onSubmitAction={handleConfirm}
      title="Booking summary"
      body={bodyContent}
      actionLabel={saving ? "Processing..." : "Confirm & Continue"}
      actionDisabled={!agree || businessBlocked}
      disabled={saving}
      isLoading={saving}
      customWidth="max-w-lg"
      customHeight="h-fit"
    />
  );
}
