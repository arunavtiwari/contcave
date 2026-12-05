"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { IconType } from "react-icons";
import { FiAlertTriangle, FiClock, FiRotateCcw, FiX } from "react-icons/fi";

import getTransaction from "@/app/actions/getTransaction";
import PaymentSuccessAnimation from "@/components/payments/PaymentSuccessAnimation";
import Button from "@/components/ui/Button";
import MobileActionBar, { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";
import Spinner from "@/components/ui/Spinner";
import { GST_RATE } from "@/constants/gst";
import { trackPurchase } from "@/lib/analytics/tracking";
import { formatINR } from "@/lib/utils";

const STATUS_MAIN = "min-h-[calc(100vh-var(--nav-h))] w-full max-w-3xl mx-auto px-6 py-8 sm:py-10";
const STATUS_CARD = "w-full flex flex-col items-center space-y-6 text-center md:rounded-xl md:border md:border-border md:bg-card md:p-8";
const BAR_BUTTON = `w-full ${MOBILE_BAR_BUTTON}`;

const STATUS_ICON_TONES = {
  danger: "bg-danger/10 border-danger/20 text-danger-text",
  warning: "bg-warning/10 border-warning/20 text-warning-text",
  neutral: "bg-muted border-border text-foreground",
} as const;

function StatusIcon({ icon: Icon, tone }: { icon: IconType; tone: keyof typeof STATUS_ICON_TONES }) {
  return (
    <div className={`flex h-16 w-16 items-center justify-center rounded-full border ${STATUS_ICON_TONES[tone]}`}>
      <Icon aria-hidden="true" className="h-7 w-7" />
    </div>
  );
}

interface SerializedListing {
  id: string;
  title: string;
  locationValue?: string | null;
  actualLocation?: unknown;
  category?: string | null;
  venueTypes?: string[] | null;
  instantBooking?: boolean | null;
}

interface SerializedReservation {
  id: string;
  bookingId: string;
  startDate: string;
  startTime: string;
  endTime: string;
  totalPrice: number;
  status: string;
  listing?: SerializedListing | null;
}

interface CashfreeReturnStatusClientProps {
  tid: string;
  listingId: string;
  initialStatus: string;
  initialReservation: SerializedReservation | null;
  initialPurpose: string | null;
  /** Signed guest-checkout token; lets the page poll without a login. */
  access?: string | null;
  /** Booked without logging in: dashboard links don't apply. */
  isGuest?: boolean;
}

/** Guests have no dashboard session, so they get this in place of "view bookings". */
function GuestNote() {
  return (
    <p className="rounded-lg border border-border bg-muted/40 p-4 text-left text-sm text-muted-foreground">
      We&apos;ve emailed your booking details. To manage your bookings and chat with the studio, use{" "}
      <span className="font-medium text-foreground">Set a password</span> in that email, or log in if you already have a ContCave account with this email.
      Keep the email: its <span className="font-medium text-foreground">View your booking</span> link brings you back to this page.
    </p>
  );
}

export default function CashfreeReturnStatusClient({
  tid,
  listingId,
  initialStatus,
  initialReservation,
  initialPurpose,
  access = null,
  isGuest = false,
}: CashfreeReturnStatusClientProps) {
  const [status, setStatus] = useState<string>(initialStatus);
  const [reservation, setReservation] = useState<SerializedReservation | null>(initialReservation);
  const [purpose, setPurpose] = useState<string | null>(initialPurpose);

  // Report the booking once it's paid. Extensions and extra charges reuse this page, so only the
  // original booking payment counts as a purchase.
  useEffect(() => {
    if (status !== "SUCCESS" || !reservation?.bookingId) return;
    if (purpose && purpose !== "BASE_BOOKING") return;
    const listing = reservation.listing;
    trackPurchase({
      bookingId: reservation.bookingId,
      totalPaid: reservation.totalPrice,
      gstRate: GST_RATE,
      bookingType: (listing?.instantBooking ?? reservation.status === "CONFIRMED") ? "instant" : "approval",
      studio: {
        id: listing?.id || listingId,
        name: listing?.title || "Studio",
        category: listing?.venueTypes?.[0] || listing?.category || null,
        city: listing?.locationValue || null,
      },
    });
  }, [status, reservation, purpose, listingId]);

  useEffect(() => {
    if (status !== "PENDING") return;

    let attempts = 0;
    const maxAttempts = 6;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const poll = async () => {
      attempts++;
      try {
        const res = await getTransaction({ tid, access });
        if (cancelled) return;
        if (res) {
          const currentStatus = res.status;
          if (currentStatus === "SUCCESS") {
            setStatus("SUCCESS");
            setPurpose(res.purpose ?? null);
            if (res.reservation) {
              setReservation(res.reservation as unknown as SerializedReservation);
            }
            return;
          } else if (currentStatus === "FAILED" || currentStatus === "EXPIRED") {
            setStatus("FAILED");
            return;
          } else if (currentStatus === "CANCELLED") {
            setStatus("CANCELLED");
            return;
          } else if (currentStatus === "REFUNDED") {
            setStatus("REFUNDED");
            return;
          }
        }
      } catch (err) {
        console.error("[CashfreeReturnStatusClient] Error polling transaction status:", err);
      }

      if (cancelled) return;
      if (attempts >= maxAttempts) {
        setStatus("PENDING_REVIEW");
        return;
      }
      timeout = setTimeout(poll, 2000);
    };

    timeout = setTimeout(poll, 2000);

    return () => {
      cancelled = true;
      if (timeout) clearTimeout(timeout);
    };
  }, [status, tid, access]);

  const inr = { format: formatINR };
  
  const dateFormatter = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  });

  const getPublicVenueLocation = (listing: SerializedListing | null | undefined) => {
    if (!listing) return "";
    if (listing.locationValue) return listing.locationValue;

    const location = listing.actualLocation;
    if (!location || typeof location !== "object") return "";

    const value = location as Record<string, unknown>;
    const parts = [value.city, value.town, value.village, value.state, value.country]
      .map((part) => typeof part === "string" ? part.trim() : "")
      .filter(Boolean);

    return Array.from(new Set(parts)).join(", ");
  };

  const isConfirmed = status === "SUCCESS" && reservation?.status === "CONFIRMED";
  const isPendingApproval = status === "SUCCESS" && reservation?.status === "PENDING_APPROVAL";

  const listingHref = listingId ? `/studio/${listingId}` : "/";

  if (status === "PENDING") {
    return (
      <main className={`${STATUS_MAIN} flex items-center justify-center`}>
        <div className={STATUS_CARD}>
          <Spinner size="lg" />
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Verifying your payment...</h2>
          <p className="text-muted-foreground max-w-md">
            Please do not refresh this page, close the browser window, or click the back button. We are confirming your payment details with Cashfree.
          </p>
        </div>
      </main>
    );
  }

  if (status === "PENDING_REVIEW" || (status === "SUCCESS" && !reservation)) {
    return (
      <main className={`${STATUS_MAIN} flex items-center justify-center`}>
        <div className={STATUS_CARD}>
          <StatusIcon icon={FiClock} tone="warning" />
          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              {status === "SUCCESS" ? "Payment received; finalizing your booking" : "Payment confirmation is taking longer"}
            </h2>
            <p className="text-muted-foreground max-w-md mx-auto">Do not retry the payment yet. Check your bookings shortly or refresh this page while we finish confirming your reservation.</p>
          </div>
          <MobileActionBar className="w-full max-w-sm flex flex-col gap-3">
            <Button label="Refresh status" onClick={() => window.location.reload()} className={BAR_BUTTON} />
            {!isGuest && <Button label="View bookings" href="/dashboard/bookings" variant="outline" className={BAR_BUTTON} />}
          </MobileActionBar>
        </div>
      </main>
    );
  }

  if (status === "REFUNDED") {
    return (
      <main className={`${STATUS_MAIN} flex items-center justify-center`}>
        <div className={STATUS_CARD}>
          <StatusIcon icon={FiRotateCcw} tone="neutral" />
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Payment refunded</h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            This payment has been refunded.{isGuest ? "" : " You can review the booking and payment status in your dashboard."}
          </p>
          <MobileActionBar className="w-full max-w-sm">
            {isGuest
              ? <Button label="Explore studios" href="/studios" className={BAR_BUTTON} />
              : <Button label="View bookings" href="/dashboard/bookings" className={BAR_BUTTON} />}
          </MobileActionBar>
        </div>
      </main>
    );
  }

  if (status === "SUCCESS" && reservation) {
    const venueTitle = reservation.listing?.title ?? "-";
    const venueLocation = getPublicVenueLocation(reservation.listing);
    const heading = isConfirmed
      ? "Your reservation has been confirmed!"
      : "Your reservation request has been sent to the studio!";
    const subtext = isPendingApproval
      ? "Your payment receipt has been sent. We'll notify you as soon as the studio reviews your booking."
      : undefined;

    return (
      <main className={STATUS_MAIN}>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto space-y-6 md:rounded-xl md:border md:border-border md:bg-card md:p-8"
        >
          <div className="flex flex-col items-center text-center space-y-4">
            <PaymentSuccessAnimation />
            <h1 className="text-2xl font-semibold tracking-tight text-foreground mt-4">{heading}</h1>
            {subtext && <p className="text-muted-foreground">{subtext}</p>}
          </div>

          <div className="rounded-2xl border border-border bg-muted/40 p-5 space-y-4 md:rounded-lg">
            <p className="text-sm font-semibold text-foreground text-center border-b border-border/60 pb-3">
              Reservation details
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-base md:text-sm">
              <div>
                <span className="block font-medium text-muted-foreground">Booking ID</span>
                <span className="text-foreground font-mono">#{reservation.bookingId}</span>
              </div>
              <div>
                <span className="block font-medium text-muted-foreground">Venue</span>
                <span className="text-foreground">
                  {venueTitle}
                  {venueLocation && <span className="text-muted-foreground font-normal"> - {venueLocation}</span>}
                </span>
              </div>
              <div>
                <span className="block font-medium text-muted-foreground">Date</span>
                <span className="text-foreground">
                  {dateFormatter.format(new Date(reservation.startDate))}
                </span>
              </div>
              <div>
                <span className="block font-medium text-muted-foreground">Time Slot</span>
                <span className="text-foreground">
                  {reservation.startTime} - {reservation.endTime}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="block font-medium text-muted-foreground">Amount Paid</span>
                <span className="text-foreground font-semibold">
                  {inr.format(reservation.totalPrice)}
                </span>
              </div>
            </div>
          </div>

          {isConfirmed ? (
            <div className="space-y-3">
              <h3 className="font-semibold text-foreground text-sm">Venue guidelines</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-base text-muted-foreground md:text-sm">
                <li>Please arrive at least 15 minutes before your scheduled start time.</li>
                <li>Handle all equipment and studio property with care.</li>
                <li>Keep noise levels mindful of the surrounding rooms/businesses.</li>
              </ul>
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="font-semibold text-foreground text-sm">What happens next</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-base text-muted-foreground md:text-sm">
                <li>The studio owner has been notified and will review your request shortly.</li>
                <li>Your tax invoice will be emailed when your booking ends.</li>
                <li>
                  {isGuest
                    ? "We'll email you when the studio responds, and the link in your email shows the latest status."
                    : "You can check the real-time status under your dashboard's bookings tab."}
                </li>
              </ul>
            </div>
          )}

          {isGuest ? (
            <div className="space-y-3 pt-2">
              <GuestNote />
              <MobileActionBar>
                <Button label="Explore studios" href="/studios" variant="outline" className={BAR_BUTTON} />
              </MobileActionBar>
            </div>
          ) : (
            <MobileActionBar className="pt-2">
              <Button label="Go to bookings" href="/dashboard/bookings" className={BAR_BUTTON} />
            </MobileActionBar>
          )}
        </motion.div>
      </main>
    );
  }

  if (status === "CANCELLED") {
    return (
      <main className={`${STATUS_MAIN} flex items-center justify-center`}>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className={STATUS_CARD}
        >
          <StatusIcon icon={FiAlertTriangle} tone="warning" />
          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">Payment cancelled</h2>
            <p className="text-muted-foreground max-w-md mx-auto">
              The payment process was cancelled or did not complete. If any money was deducted from your account, it will be automatically refunded.
            </p>
          </div>
          <MobileActionBar className="w-full max-w-sm pt-4 flex flex-col gap-3">
            <Button label="Retry booking" href={listingHref} className={BAR_BUTTON} />
            {!isGuest && <Button label="View dashboard" href="/dashboard/bookings" variant="outline" className={BAR_BUTTON} />}
          </MobileActionBar>
        </motion.div>
      </main>
    );
  }

  return (
    <main className={`${STATUS_MAIN} flex items-center justify-center`}>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className={STATUS_CARD}
      >
        <StatusIcon icon={FiX} tone="danger" />
        <div className="space-y-2">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Your payment could not be completed</h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            We couldn't process your payment. Don't worry, no charges were captured for this attempt. You can try again using the button below.
          </p>
        </div>
        <div className="w-full max-w-sm pt-4 flex flex-col gap-3">
          <MobileActionBar>
            <Button label="Back to studio" href={listingHref} className={BAR_BUTTON} />
          </MobileActionBar>
          <p className="text-sm text-muted-foreground pt-2 md:text-xs">
            Need help? Contact us at{" "}
            <a href="mailto:info@contcave.com" className="underline hover:text-foreground transition">
              info@contcave.com
            </a>
          </p>
        </div>
      </motion.div>
    </main>
  );
}
