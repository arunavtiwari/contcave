"use client";

import React from "react";
import { FiDownload } from "react-icons/fi";

import BookingBreakdown from "@/components/listing/BookingBreakdown";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import type { SummaryLine } from "@/lib/chat/bookingDisplay";
import { SafeReservation } from "@/types/reservation";

interface ReservationDetailModalProps {
    isOpen: boolean;
    onCloseAction: () => void;
    reservation: SafeReservation | null;
    showClient?: boolean;
}

const ReservationDetailModal: React.FC<ReservationDetailModalProps> = ({
    isOpen,
    onCloseAction,
    reservation,
    showClient = false,
}) => {
    if (!reservation) return null;

    const extraDetails = [
        { label: "Booking ID", value: reservation.bookingId || reservation.id },
        showClient ? { label: "Guest", value: reservation.guestName || "Guest" } : null,
        reservation.pax ? { label: "Group size", value: String(reservation.pax) } : null,
        reservation.shootType ? { label: "Shoot type", value: reservation.shootType } : null,
    ].filter((item): item is SummaryLine => item !== null);

    return (
        <Modal
            isOpen={isOpen}
            onCloseAction={onCloseAction}
            title="Booking details"
            body={
                <div className="flex flex-col gap-6">
                    <BookingBreakdown booking={reservation} extraDetails={extraDetails} />
                    {reservation.documents && reservation.documents.length > 0 && (
                        <section aria-labelledby="booking-documents" className="flex flex-col gap-2">
                            <h3 id="booking-documents" className="text-sm font-semibold text-foreground">Documents</h3>
                            <ul className="divide-y divide-border rounded-xl border border-border">
                                {reservation.documents.map((document) => (
                                    <li key={document.href} className="flex items-center justify-between gap-3 px-4 py-1">
                                        <span className="text-sm text-foreground">{document.label}</span>
                                        <Button variant="link" fit href={document.href} label="Download" icon={FiDownload} aria-label={`Download ${document.label}`} className="min-h-11" />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </div>
            }
        />
    );
};

export default React.memo(ReservationDetailModal);
