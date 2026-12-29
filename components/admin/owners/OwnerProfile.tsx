import { FiBriefcase, FiCalendar, FiCheck, FiExternalLink, FiHome, FiShield, FiX } from "react-icons/fi";

import type { AdminOwnerDetail } from "@/components/admin/owners/useOwnerDetail";
import { DetailItem, DetailSection } from "@/components/ui/DetailList";
import Pill from "@/components/ui/Pill";
import StoredImage from "@/components/ui/StoredImage";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import { listingStatusLabel, listingStatusVariant } from "@/lib/admin/listingStatus";
import { formatINR, formatISTDate, formatStatus } from "@/lib/utils";

function KycTile({ label, verified, status }: { label: string; verified: boolean; status: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border p-2.5 bg-muted/10">
      {verified ? (
        <FiCheck className="text-emerald-500" size={16} />
      ) : (
        <FiX className="text-muted-foreground" size={16} />
      )}
      <div>
        <div className="text-xs font-medium text-foreground">{label}</div>
        <div className="text-[11px] text-muted-foreground">{status}</div>
      </div>
    </div>
  );
}

export default function OwnerProfile({ owner }: { owner: AdminOwnerDetail }) {
  const publicUrl = usePublicSiteUrl();

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-semibold text-foreground">
            {owner.profileImage ? (
              <StoredImage
                src={owner.profileImage}
                alt={owner.name}
                fill
                className="object-cover"
              />
            ) : (
              owner.name.slice(0, 2).toUpperCase()
            )}
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">{owner.name}</h2>
            <p className="text-xs text-muted-foreground">{owner.email} | {owner.phone || "No phone"}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Pill
            label={owner.isVerified ? "Verified host" : `Stage ${owner.verificationStage}`}
            variant={owner.isVerified ? "success" : "warning"}
            size="sm"
          />
          {owner.googleCalendarConnected && (
            <Pill label="Google Calendar" variant="outline" size="sm" />
          )}
        </div>
      </div>

      <DetailSection title="Verification & KYC status" icon={FiShield}>
        <div className="grid gap-3 sm:grid-cols-4">
          <KycTile label="Email" verified={Boolean(owner.emailVerified)} status={owner.emailVerified ? "Verified" : "Pending"} />
          <KycTile label="Phone" verified={Boolean(owner.phoneVerified)} status={owner.phoneVerified ? "Verified" : "Pending"} />
          <KycTile
            label="Aadhaar KYC"
            verified={Boolean(owner.aadhaarVerified)}
            status={owner.aadhaarVerified ? `Last 4: ${owner.aadhaarLast4 || "••••"}` : "Unverified"}
          />
          <KycTile label="Bank account" verified={Boolean(owner.bankVerified)} status={owner.bankVerified ? "Name matched" : "Unverified"} />
        </div>
      </DetailSection>

      <DetailSection title="Banking & payout details" icon={FiBriefcase}>
        {owner.paymentDetails ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <DetailItem label="Bank name" value={owner.paymentDetails.bankName} />
            <DetailItem label="Account holder" value={owner.paymentDetails.accountHolderName} />
            <DetailItem label="Account number" value={owner.paymentDetails.accountNumberMasked} />
            <DetailItem label="IFSC code" value={owner.paymentDetails.ifscCode} />
            <DetailItem label="Company name" value={owner.paymentDetails.companyName} />
            <DetailItem
              label="GSTIN"
              value={
                owner.paymentDetails.gstin ? (
                  <span className="font-mono text-xs">{owner.paymentDetails.gstin}</span>
                ) : (
                  "Non-GST"
                )
              }
            />
            <div className="sm:col-span-2">
              <DetailItem label="Billing / studio address" value={owner.paymentDetails.companyAddress} />
            </div>
            <DetailItem
              label="Cashfree vendor ID"
              value={
                owner.paymentDetails.cashfreeVendorId ? (
                  <span className="font-mono text-xs text-primary">
                    {owner.paymentDetails.cashfreeVendorId}
                  </span>
                ) : (
                  "Not registered"
                )
              }
            />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">
            No payment or bank details registered for this owner yet.
          </p>
        )}
      </DetailSection>

      <DetailSection title={`Studios (${owner.listings.length})`} icon={FiHome}>
        {owner.listings.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {owner.listings.map((listing) => (
              <div
                key={listing.id}
                className="rounded-lg border border-border bg-muted/10 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm text-foreground">
                    {listing.title}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Pill
                      label={listingStatusLabel(listing.status)}
                      variant={listingStatusVariant(listing.status)}
                      size="xs"
                    />
                    {listing.active && (
                      <Pill label="Active" variant="success" size="xs" />
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span>Rate: {formatINR(listing.price)}/hr</span>
                  {listing.carpetArea && <span>{listing.carpetArea} sq.ft</span>}
                  <span>{listing.packagesCount} packages</span>
                </div>

                <div className="text-xs text-muted-foreground truncate">
                  {listing.locationValue}
                </div>

                <div className="pt-1">
                  <a
                    href={publicUrl(listing.share.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    <span>{listing.share.expiresAt ? "Open preview" : "View public page"}</span>
                    <FiExternalLink size={12} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">No studio spaces listed yet.</p>
        )}
      </DetailSection>

      <DetailSection title="Recent bookings on owner spaces" icon={FiCalendar}>
        {owner.listings.some((l) => l.reservations.length > 0) ? (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {owner.listings.flatMap((l) =>
              l.reservations.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-lg border border-border p-2.5 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-foreground">
                      {r.bookingId}
                    </span>
                    <span className="ml-2 text-muted-foreground">({l.title})</span>
                    <div className="text-[11px] text-muted-foreground">
                      {formatISTDate(r.startDate)} | {r.startTime} - {r.endTime}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium text-foreground">{formatINR(r.totalPrice)}</div>
                    <Pill label={formatStatus(r.status)} variant="outline" size="xs" />
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">No bookings recorded yet.</p>
        )}
      </DetailSection>
    </div>
  );
}
