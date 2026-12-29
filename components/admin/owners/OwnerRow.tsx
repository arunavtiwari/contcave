import { FiEdit2, FiEye } from "react-icons/fi";

import type { AdminOwnerRow } from "@/app/actions/adminOwnerActions";
import Pill from "@/components/ui/Pill";
import RowActions from "@/components/ui/RowActions";
import StoredImage from "@/components/ui/StoredImage";
import { TableCell, TableCellText, TableRow } from "@/components/ui/Table";
import Tooltip from "@/components/ui/Tooltip";
import { cn, formatINR, formatShortDate } from "@/lib/utils";

function verificationBadge(owner: AdminOwnerRow) {
  if (owner.isVerified) {
    return { label: "Verified", variant: "success" as const, stageText: "All KYC Passed" };
  }
  if (owner.verificationStage === 3) {
    return { label: "Bank pending", variant: "warning" as const, stageText: "Stage 3: bank review" };
  }
  if (owner.verificationStage === 2) {
    return { label: "Aadhaar done", variant: "warning" as const, stageText: "Stage 2: Aadhaar verified" };
  }
  if (owner.verificationStage === 1) {
    return { label: "Contact only", variant: "warning" as const, stageText: "Stage 1: contact verified" };
  }
  return { label: "Unverified", variant: "secondary" as const, stageText: "Stage 0: KYC incomplete" };
}

type Props = { owner: AdminOwnerRow; onView: (ownerId: string) => void; onEdit: (ownerId: string) => void };

export default function OwnerRow({ owner, onView, onEdit }: Props) {
  const badge = verificationBadge(owner);

  return (
    <TableRow>
      <TableCell>
        <TableCellText
          primary={owner.name}
          secondary={owner.email}
          leading={
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted/60 text-xs font-semibold text-foreground">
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
          }
        />
      </TableCell>

      <TableCell className="whitespace-nowrap">
        <div className={cn("text-xs", owner.phone ? "font-medium text-foreground" : "text-muted-foreground")}>{owner.phone || "—"}</div>
        {owner.location && <div className="text-xs text-muted-foreground">{owner.location}</div>}
      </TableCell>

      <TableCell className="text-center whitespace-nowrap">
        <div className="flex items-center justify-center gap-1">
          <Tooltip content={badge.stageText}>
            <div>
              <Pill label={badge.label} variant={badge.variant} size="xs" />
            </div>
          </Tooltip>
          {owner.gstin && (
            <Tooltip content={`GSTIN: ${owner.gstin}`}>
              <div>
                <Pill label="GST" variant="outline" size="xs" />
              </div>
            </Tooltip>
          )}
        </div>
      </TableCell>

      <TableCell className="text-center whitespace-nowrap">
        <Tooltip
          content={
            owner.listings.length > 0
              ? owner.listings.map((l) => l.title).join(", ")
              : "No spaces listed yet"
          }
        >
          <div className="inline-flex items-center gap-1">
            <span className="font-semibold text-foreground">{owner.listingsCount}</span>
            <span className="text-xs text-muted-foreground">
              ({owner.activeListingsCount} active)
            </span>
          </div>
        </Tooltip>
      </TableCell>

      <TableCell className="text-right whitespace-nowrap">
        <div className="font-medium text-foreground">{formatINR(owner.totalRevenue)}</div>
        <div className="text-xs text-muted-foreground">
          {owner.completedBookingsCount} bookings
        </div>
      </TableCell>

      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
        {formatShortDate(owner.createdAt)}
      </TableCell>

      <TableCell className="text-right whitespace-nowrap">
        <RowActions
          ariaLabel={`Actions for ${owner.name}`}
          actions={[
            { label: "View", icon: FiEye, onSelect: () => onView(owner.id) },
            { label: "Edit", icon: FiEdit2, onSelect: () => onEdit(owner.id) },
          ]}
        />
      </TableCell>
    </TableRow>
  );
}
