"use client";

import React, { Fragment, useState } from "react";
import type { IconType } from "react-icons";
import {
    FiAlertTriangle,
    FiClock,
    FiMessageSquare,
    FiMoreVertical,
    FiPlusCircle,
    FiTrash2,
    FiXCircle,
} from "react-icons/fi";
import { IoInformationCircleOutline } from "react-icons/io5";

import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/DropdownMenu";
import { canCancel } from "@/lib/reservation/cancellationPolicy";
import { canCheckInNow, canMarkNoShowNow, hasSessionEnded, isChatOpen, isChatReadOnly } from "@/lib/reservation/status";
import { DAY_MS } from "@/lib/time";
import { SafeReservation } from "@/types/reservation";

interface ListingCardActionsProps {
    id: string;
    reservation?: SafeReservation;
    onEdit?: (id: string) => void;
    onApprove?: (id: string) => void;
    onChat?: (id: string) => void;
    onDelete?: (id: string) => void;
    onCancelBooking?: (reservation: SafeReservation) => void;
    onReject?: (id: string) => void;
    onCheckIn?: (id: string) => void;
    onComplete?: (id: string) => void;
    onNoShow?: (id: string) => void;
    onExtend?: (reservation: SafeReservation) => void;
    onAddCharge?: (reservation: SafeReservation, type: "SERVICE" | "DAMAGE") => void;
    onShowInfo?: (reservation: SafeReservation) => void;
    actionId?: string;
    disabled?: boolean;
    actionLabel?: string;
    isHost?: boolean;
}

const ListingCardActions: React.FC<ListingCardActionsProps> = ({
    id,
    reservation,
    onEdit,
    onApprove,
    onChat,
    onDelete,
    onCancelBooking,
    onReject,
    onCheckIn,
    onComplete,
    onNoShow,
    onExtend,
    onAddCharge,
    onShowInfo,
    actionId,
    disabled,
    actionLabel,
    isHost,
}) => {
    const [isNoShowConfirmOpen, setIsNoShowConfirmOpen] = useState(false);
    const completedAt = reservation?.completedAt ? new Date(reservation.completedAt) : null;
    const canAddPostBookingCharge = Boolean(
        reservation?.status === "CHECKED_IN" ||
        (reservation?.status === "COMPLETED" && completedAt && Date.now() - completedAt.getTime() <= DAY_MS)
    );
    const isPendingApproval = reservation?.status === "PENDING_APPROVAL";
    const session = reservation?.startDate && reservation.startTime && reservation.endTime
        ? { startDate: reservation.startDate, startTime: reservation.startTime, endTime: reservation.endTime }
        : null;
    const checkInOpen = session ? canCheckInNow(session) : false;
    const noShowOpen = session ? canMarkNoShowNow(session) : false;
    const sessionEnded = session ? hasSessionEnded(session) : false;
    const isTerminal = Boolean(reservation && ["CANCELLED", "COMPLETED", "NO_SHOW", "REFUNDED", "PARTIALLY_REFUNDED"].includes(reservation.status));
    const canCancelBooking = Boolean(onCancelBooking && reservation && canCancel(reservation, isHost ? "STUDIO" : "CUSTOMER"));
    const showActions = onEdit || onDelete || canCancelBooking || (isPendingApproval && isHost) || (!isPendingApproval && onChat)
        || onCheckIn || onComplete || onNoShow || onExtend || onAddCharge || onShowInfo;

    if (!showActions) return null;

    const canChat = Boolean(reservation && isChatOpen(reservation.status));
    const hostHasSessionAction = Boolean(isHost && (reservation?.status === "CONFIRMED" || reservation?.status === "CHECKED_IN"));

    const menuItems: { label: string; icon: IconType; onClick: () => void; isDestructive?: boolean }[] = [];

    if (reservation && onShowInfo) {
        menuItems.push({
            label: "View details",
            icon: IoInformationCircleOutline,
            onClick: () => onShowInfo(reservation),
        });
    }

    if (reservation && onChat && canChat && hostHasSessionAction) {
        menuItems.push({
            label: "Chat with client",
            icon: FiMessageSquare,
            onClick: () => onChat(String(reservation.id)),
        });
    }

    if (reservation && onChat && isChatReadOnly(reservation.status)) {
        menuItems.push({
            label: "View messages",
            icon: FiMessageSquare,
            onClick: () => onChat(String(reservation.id)),
        });
    }

    if (isHost && reservation?.status === "CHECKED_IN" && onExtend) {
        menuItems.push({
            label: "Extend session",
            icon: FiClock,
            onClick: () => onExtend(reservation),
        });
    }

    if (isHost && canAddPostBookingCharge && onAddCharge && reservation) {
        menuItems.push({
            label: "Add services",
            icon: FiPlusCircle,
            onClick: () => onAddCharge(reservation, "SERVICE"),
        });
        menuItems.push({
            label: "Report damage",
            icon: FiAlertTriangle,
            onClick: () => onAddCharge(reservation, "DAMAGE"),
            isDestructive: true,
        });
    }

    if (canCancelBooking && onCancelBooking && reservation) {
        menuItems.push({
            label: isPendingApproval ? "Cancel request" : "Cancel booking",
            icon: FiXCircle,
            onClick: () => onCancelBooking(reservation),
            isDestructive: true,
        });
    }

    if (isTerminal && onDelete && reservation) {
        menuItems.push({
            label: "Delete reservation",
            icon: FiTrash2,
            onClick: () => onDelete(String(reservation.id)),
            isDestructive: true,
        });
    }

    if (onDelete && (id || actionId) && !reservation) {
        menuItems.push({
            label: actionLabel || "Archive property",
            icon: FiTrash2,
            onClick: () => onDelete(String(actionId || id)),
            isDestructive: true,
        });
    }

    return (
        <div className="flex mt-3 items-center gap-2">
            <div className="flex-1 min-w-0">
                {onEdit && id && !reservation && (
                    <Button
                        label="Manage studio"
                        href={`/dashboard/properties/${id}`}
                        disabled={disabled}
                        size="sm"
                        className="w-full"
                    />
                )}

                {reservation && isPendingApproval && isHost && (
                    <div className="flex gap-2 w-full">
                        <Button
                            label="Approve"
                            variant="success"
                            onClick={(e) => { e?.stopPropagation(); onApprove?.(String(reservation?.id)); }}
                            disabled={disabled}
                            size="sm"
                            className="flex-1"
                        />
                        <Button
                            label="Decline"
                            variant="destructive"
                            outline
                            onClick={(e) => { e?.stopPropagation(); onReject?.(String(reservation?.id)); }}
                            disabled={disabled}
                            size="sm"
                            className="flex-1"
                        />
                    </div>
                )}

                {reservation && (!isPendingApproval || !isHost) && (
                    <>
                        {isHost && reservation.status === "CONFIRMED" && (onCheckIn || onNoShow) && (
                            <div className="flex flex-col gap-1.5">
                                <div className={onCheckIn && onNoShow ? "grid grid-cols-2 gap-2" : "grid grid-cols-1"}>
                                    {onCheckIn && (
                                        <Button label="Check in" variant="success" onClick={(e) => { e?.stopPropagation(); onCheckIn(String(reservation.id)); }} disabled={disabled || !checkInOpen} size="sm" />
                                    )}
                                    {onNoShow && (
                                        <Button label="No show" variant="outline" onClick={(e) => { e?.stopPropagation(); setIsNoShowConfirmOpen(true); }} disabled={disabled || !noShowOpen} size="sm" />
                                    )}
                                </div>
                                {sessionEnded && (
                                    <p className="text-[11px] text-muted-foreground">Booking time is over. It will be marked completed automatically.</p>
                                )}
                            </div>
                        )}

                        {isHost && reservation.status === "CHECKED_IN" && onComplete && (
                            <Button
                                label="Complete session"
                                variant="success"
                                onClick={(e) => { e?.stopPropagation(); onComplete(String(reservation.id)); }}
                                disabled={disabled}
                                size="sm"
                                className="w-full"
                            />
                        )}

                        {!hostHasSessionAction && onChat && (
                            <Button
                                label={isHost ? "Chat with Client" : "Chat with Host"}
                                variant="default"
                                onClick={(e) => { e?.stopPropagation(); onChat(String(reservation.id)); }}
                                disabled={!canChat || disabled}
                                size="sm"
                                className="w-full"
                            />
                        )}
                    </>
                )}
            </div>

            {menuItems.length > 0 && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            icon={FiMoreVertical}
                            variant="outline"
                            size="sm"
                            aria-label="More options"
                            onClick={(e) => e?.stopPropagation()}
                            disabled={disabled}
                            className="w-10 h-10 p-0 flex items-center justify-center shrink-0 cursor-pointer"
                        />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="top" className="min-w-48" onClick={(e) => e.stopPropagation()}>
                        {menuItems.map((item, index) => (
                            <Fragment key={item.label}>
                                {item.isDestructive && index > 0 && !menuItems[index - 1].isDestructive && <DropdownMenuSeparator />}
                                <DropdownMenuItem
                                    tone={item.isDestructive ? "destructive" : "default"}
                                    label={item.label}
                                    icon={item.icon}
                                    onSelect={item.onClick}
                                />
                            </Fragment>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}

            {reservation && onNoShow && (
                <Modal
                    isOpen={isNoShowConfirmOpen}
                    onCloseAction={() => setIsNoShowConfirmOpen(false)}
                    onSubmitAction={() => {
                        setIsNoShowConfirmOpen(false);
                        onNoShow(String(reservation.id));
                    }}
                    title="Mark as no-show?"
                    body={<p className="text-base text-foreground">The guest didn&apos;t arrive for this booking. This can&apos;t be undone.</p>}
                    actionLabel="Mark no-show"
                    primaryActionVariant="destructive"
                    secondaryActionLabel="Cancel"
                    secondaryActionAction={() => setIsNoShowConfirmOpen(false)}
                    disabled={disabled}
                    customWidth="md:w-[480px]"
                    customHeight="h-fit"
                />
            )}
        </div>
    );
};

export default React.memo(ListingCardActions);
