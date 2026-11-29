import "server-only";

import { getTransactionsPage } from "@/app/actions/getTransactions";
import type { ListPage } from "@/lib/infiniteList";
import { ListingService } from "@/lib/listing/service";
import { ReservationService } from "@/lib/reservation/service";
import type { Transaction } from "@/types/transaction";

const DASHBOARD_PAGE_SIZE = 24;

async function reservationsPage(params: { userId: string } | { authorId: string }, page: number) {
    const { reservations, pagination } = await ReservationService.getReservationsPage(params, { page, pageSize: DASHBOARD_PAGE_SIZE });
    return { items: reservations, page: pagination.page, totalPages: pagination.totalPages };
}

export const getBookingsPage = (userId: string, page = 1) => reservationsPage({ userId }, page);

export const getHostReservationsPage = (userId: string, page = 1) => reservationsPage({ authorId: userId }, page);

export const getFavoritesPage = (favoriteIds: string[], page = 1) =>
    ListingService.getFavoriteListingsPage(favoriteIds, page, DASHBOARD_PAGE_SIZE);

export const getPropertiesPage = (userId: string, page = 1) =>
    ListingService.getOwnerListingsPage(userId, page, DASHBOARD_PAGE_SIZE);

export async function getOwnerTransactionsPage(userId: string, page = 1): Promise<ListPage<Transaction>> {
    const { transactions, pagination } = await getTransactionsPage(userId, { ownerView: true, page, limit: DASHBOARD_PAGE_SIZE });
    return { items: transactions, page: pagination.page, totalPages: pagination.totalPages };
}
