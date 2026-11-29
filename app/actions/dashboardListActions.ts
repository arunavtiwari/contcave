"use server";

import { z } from "zod";

import { createAction } from "@/lib/actions-utils";
import {
    getBookingsPage,
    getFavoritesPage,
    getHostReservationsPage,
    getOwnerTransactionsPage,
    getPropertiesPage,
} from "@/lib/dashboard/lists";
import { OWNER_ROLES } from "@/lib/user/permissions";

const pageSchema = z.object({ page: z.number().int().min(1).max(500) });

export const loadBookingsPageAction = createAction(pageSchema, { requireAuth: true }, ({ page }, { user }) =>
    getBookingsPage(user.id, page)
);

export const loadHostReservationsPageAction = createAction(pageSchema, { requireAuth: true }, ({ page }, { user }) =>
    getHostReservationsPage(user.id, page)
);

export const loadFavoritesPageAction = createAction(pageSchema, { requireAuth: true }, ({ page }, { user }) =>
    getFavoritesPage(user.favoriteIds, page)
);

export const loadPropertiesPageAction = createAction(pageSchema, { requireAuth: true }, ({ page }, { user }) =>
    getPropertiesPage(user.id, page)
);

export const loadTransactionsPageAction = createAction(pageSchema, { allowedRoles: OWNER_ROLES }, ({ page }, { user }) =>
    getOwnerTransactionsPage(user.id, page)
);
