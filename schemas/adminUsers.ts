import { z } from "zod";

import { adminPageSchema } from "@/lib/admin/pagination";
import { USER_ROLE_TABS } from "@/lib/admin/userRoles";
import { STAFF_ROLES } from "@/lib/user/permissions";
import { objectIdSchema } from "@/schemas/common";

export const inviteStaffSchema = z.object({
    name: z.string().trim().min(2, "Enter a name").max(80),
    email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
    role: z.enum(STAFF_ROLES),
});
export type InviteStaffInput = z.infer<typeof inviteStaffSchema>;

export const changeUserRoleSchema = z.object({
    userId: objectIdSchema,
    change: z.enum([...STAFF_ROLES, "revoke"]),
});

export const staffUserSchema = z.object({ userId: objectIdSchema });

export const adminUsersQuerySchema = adminPageSchema.extend({
    tab: z.enum(USER_ROLE_TABS).catch("all"),
    search: z.string().trim().max(100).optional().catch(undefined),
});
export type AdminUsersQuery = Partial<Record<keyof z.output<typeof adminUsersQuerySchema>, unknown>>;
