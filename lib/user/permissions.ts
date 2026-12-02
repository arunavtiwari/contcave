import { UserRole } from "@/types/user";

const OWNER_ROLES = [UserRole.OWNER, UserRole.ADMIN];

export const isOwner = (role?: UserRole | null) => OWNER_ROLES.some((ownerRole) => ownerRole === role);

export type Permission =
    | "listings.manage"
    | "bookings.view"
    | "bookings.manage"
    | "documents.view"
    | "creditNotes.create"
    | "owners.manage"
    | "logs.view"
    | "users.manage"
    | "spot.manage";

const FINANCE_PERMISSIONS: ReadonlySet<Permission> = new Set(["bookings.view", "documents.view", "creditNotes.create"]);

export function can(role: UserRole | null | undefined, permission: Permission): boolean {
    if (role === UserRole.ADMIN) return true;
    if (role === UserRole.FINANCE) return FINANCE_PERMISSIONS.has(permission);
    return false;
}

export const STAFF_ROLES = [UserRole.ADMIN, UserRole.FINANCE] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const isStaff = (role?: UserRole | null): role is StaffRole =>
    STAFF_ROLES.some((staffRole) => staffRole === role);

export const rolesWith = (permission: Permission): UserRole[] =>
    STAFF_ROLES.filter((role) => can(role, permission));
