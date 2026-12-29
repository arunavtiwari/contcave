"use server";

import { z } from "zod";

import { createAction } from "@/lib/actions-utils";
import { deleteListingDraft, openListingDraft, saveListingDraft } from "@/lib/listing/drafts";
import { objectIdSchema } from "@/schemas/common";
import { listingDraftSchema } from "@/schemas/listingDraft";
import type { UserRole } from "@/types/user";

const HOSTS_ONLY: { requireAuth: true; allowedRoles: UserRole[] } = { requireAuth: true, allowedRoles: ["OWNER", "ADMIN"] };

export const getListingDraftAction = createAction(z.void(), HOSTS_ONLY, (_input, { user }) => openListingDraft(user.id));

export const saveListingDraftAction = createAction(listingDraftSchema, HOSTS_ONLY, (draft, { user }) => saveListingDraft(user.id, draft));

export const deleteListingDraftAction = createAction(z.object({ listingId: objectIdSchema }), HOSTS_ONLY, ({ listingId }, { user }) =>
  deleteListingDraft(user.id, listingId)
);
