import "server-only";

import { getTransactionsPage } from "@/app/actions/getTransactions";
import { isObjectId } from "@/lib/db/objectId";
import type { ListPage } from "@/lib/infiniteList";
import { ListingService } from "@/lib/listing/service";
import { ReservationService } from "@/lib/reservation/service";
import { isOwner } from "@/lib/user/permissions";
import type { Transaction } from "@/types/transaction";
import type { SafeUser } from "@/types/user";

const DASHBOARD_PAGE_SIZE = 24;

async function reservationsPage(params: { userId: string } | { authorId: string }, page: number) {
    const { reservations, pagination } = await ReservationService.getReservationsPage(params, { page, pageSize: DASHBOARD_PAGE_SIZE });
    return { items: reservations, page: pagination.page, totalPages: pagination.totalPages };
}

async function findReservation(params: { userId: string } | { authorId: string }, reservationId: string | undefined) {
    if (!reservationId || !isObjectId(reservationId)) return null;
    const { reservations } = await ReservationService.getReservationsPage({ ...params, reservationId }, { pageSize: 1 });
    return reservations[0] ?? null;
}

export const getBookingsPage = (userId: string, page = 1) => reservationsPage({ userId }, page);

export const getHostReservationsPage = (userId: string, page = 1) => reservationsPage({ authorId: userId }, page);

export const getBooking = (userId: string, reservationId: string | undefined) => findReservation({ userId }, reservationId);

export const getHostReservation = (userId: string, reservationId: string | undefined) =>
    findReservation({ authorId: userId }, reservationId);

export const getFavoritesPage = (favoriteIds: string[], page = 1) =>
    ListingService.getFavoriteListingsPage(favoriteIds, page, DASHBOARD_PAGE_SIZE);

export const getPropertiesPage = (userId: string, page = 1) =>
    ListingService.getOwnerListingsPage(userId, page, DASHBOARD_PAGE_SIZE);

/** Owners see payments made on their studios; everyone else sees the payments they made. */
export async function getTransactionsPageFor(user: Pick<SafeUser, "id" | "role">, page = 1): Promise<ListPage<Transaction>> {
    const { transactions, pagination } = await getTransactionsPage(user.id, {
        ownerView: isOwner(user.role),
        page,
        limit: DASHBOARD_PAGE_SIZE,
    });
    return { items: transactions, page: pagination.page, totalPages: pagination.totalPages };
}
