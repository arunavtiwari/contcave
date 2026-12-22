"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { createAction } from "@/lib/actions-utils";
import { requirePermission } from "@/lib/admin/guard";
import { roleAfter, roleChangeError, USER_ROLE_TABS, type UserRoleTab } from "@/lib/admin/userRoles";
import { USERS_PATH } from "@/lib/admin/usersHref";
import { containsText } from "@/lib/db/textSearch";
import { UserFacingError } from "@/lib/errors";
import prisma from "@/lib/prismadb";
import { sendPasswordLink } from "@/lib/user/passwordLink";
import { isStaff, rolesWith } from "@/lib/user/permissions";
import { type AdminUsersQuery, adminUsersQuerySchema, changeUserRoleSchema, inviteStaffSchema, staffUserSchema } from "@/schemas/adminUsers";
import { UserRole } from "@/types/user";

const MANAGE_USERS = { requireAuth: true, allowedRoles: rolesWith("users.manage") };

export type AdminUserRow = {
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    role: UserRole;
    createdAt: string;
    hasPassword: boolean;
    listingCount: number;
};

export type AdminUsersPageData = {
    users: AdminUserRow[];
    total: number;
    page: number;
    pageSize: number;
    tab: UserRoleTab;
    tabCounts: Record<UserRoleTab, number>;
    adminCount: number;
};

const ACTIVE_USER: Prisma.UserWhereInput = { markedForDeletion: false };
const ACTIVE_ADMIN: Prisma.UserWhereInput = { ...ACTIVE_USER, role: UserRole.ADMIN };

const tabWhere = (tab: UserRoleTab): Prisma.UserWhereInput => (tab === "all" ? {} : { role: tab });

export async function getAdminUsers(query: AdminUsersQuery): Promise<AdminUsersPageData> {
    await requirePermission("users.manage");

    const { tab, page, pageSize, search } = adminUsersQuerySchema.parse(query);
    const insensitive = containsText(search ?? "");
    const searchWhere: Prisma.UserWhereInput = search
        ? { OR: [{ name: insensitive }, { email: insensitive }, { phone: insensitive }] }
        : {};

    const [rows, counts, adminCount] = await Promise.all([
        prisma.user.findMany({
            where: { AND: [ACTIVE_USER, searchWhere, tabWhere(tab)] },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * pageSize,
            take: pageSize,
            select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                role: true,
                createdAt: true,
                hashedPassword: true,
                _count: { select: { listings: true } },
            },
        }),
        Promise.all(USER_ROLE_TABS.map((roleTab) => prisma.user.count({ where: { AND: [ACTIVE_USER, searchWhere, tabWhere(roleTab)] } }))),
        prisma.user.count({ where: ACTIVE_ADMIN }),
    ]);
    const tabCounts = Object.fromEntries(USER_ROLE_TABS.map((roleTab, index) => [roleTab, counts[index]])) as Record<UserRoleTab, number>;

    return {
        users: rows.map(({ hashedPassword, _count, createdAt, ...user }) => ({
            ...user,
            createdAt: createdAt.toISOString(),
            hasPassword: Boolean(hashedPassword),
            listingCount: _count.listings,
        })),
        total: tabCounts[tab],
        page,
        pageSize,
        tab,
        tabCounts,
        adminCount,
    };
}

const STAFF_SELECT = { id: true, name: true, email: true, email_verified: true, hashedPassword: true } satisfies Prisma.UserSelect;

const isWriteConflict = (error: unknown) =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";

type StaffAudit = {
    actorId: string;
    action: "STAFF_INVITED" | "STAFF_ROLE_CHANGED" | "STAFF_INVITE_RESENT";
    metadata: Prisma.InputJsonObject;
};

const writeStaffAudit = (db: Prisma.TransactionClient, userId: string, { actorId, action, metadata }: StaffAudit) =>
    db.auditLog.create({ data: { userId: actorId, action, resource: "User", resourceId: userId, metadata } });

async function createStaff(data: { name: string; email: string; role: UserRole }, actorId: string) {
    return prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data, select: STAFF_SELECT });
        await writeStaffAudit(tx, user.id, { actorId, action: "STAFF_INVITED", metadata: { from: null, to: data.role } });
        return user;
    });
}

async function dropUnprovenPassword(tx: Prisma.TransactionClient, userId: string) {
    return tx.user.update({ where: { id: userId }, data: { hashedPassword: null, passwordChangedAt: new Date() }, select: STAFF_SELECT });
}

async function saveRole(target: { id: string; role: UserRole }, role: UserRole, audit: Omit<StaffAudit, "metadata">) {
    try {
        return await prisma.$transaction(async (tx) => {
            await tx.user.updateMany({ where: ACTIVE_ADMIN, data: { updatedAt: new Date() } });
            const user = await tx.user.update({ where: { id: target.id }, data: { role }, select: STAFF_SELECT });
            if ((await tx.user.count({ where: ACTIVE_ADMIN })) === 0) throw new UserFacingError("Keep at least one admin.");
            await writeStaffAudit(tx, target.id, { ...audit, metadata: { from: target.role, to: role } });
            const passwordUnproven = isStaff(role) && user.hashedPassword && !user.email_verified;
            return passwordUnproven ? await dropUnprovenPassword(tx, user.id) : user;
        });
    } catch (error) {
        if (isWriteConflict(error)) throw new UserFacingError("Someone else changed staff roles at the same time. Try again.", 409);
        throw error;
    }
}

export const inviteStaffUserAction = createAction(inviteStaffSchema, MANAGE_USERS, async ({ name, email, role }, { user: actor }) => {
    const existing = await prisma.user.findUnique({
        where: { email },
        select: { id: true, role: true, markedForDeletion: true, _count: { select: { listings: true } } },
    });

    if (existing?.markedForDeletion) throw new UserFacingError("This account is scheduled for deletion.");
    if (existing) {
        const adminCount = await prisma.user.count({ where: ACTIVE_ADMIN });
        const error = roleChangeError({ actorId: actor.id, target: existing, change: role, ownsListings: existing._count.listings > 0, adminCount });
        if (error) throw new UserFacingError(error);
    }

    const staff = existing
        ? await saveRole(existing, role, { actorId: actor.id, action: "STAFF_INVITED" })
        : await createStaff({ name, email, role }, actor.id);

    const needsPassword = !staff.hashedPassword;
    const emailSent = needsPassword && staff.email
        ? await sendPasswordLink({ id: staff.id, name: staff.name, email: staff.email }, "invite")
        : false;

    revalidatePath(USERS_PATH);
    return { created: !existing, needsPassword, emailSent };
});

export const changeUserRoleAction = createAction(changeUserRoleSchema, MANAGE_USERS, async ({ userId, change }, { user: actor }) => {
    const [target, adminCount] = await Promise.all([
        prisma.user.findFirst({
            where: { id: userId, ...ACTIVE_USER },
            select: { id: true, role: true, hashedPassword: true, _count: { select: { listings: true } } },
        }),
        prisma.user.count({ where: ACTIVE_ADMIN }),
    ]);
    if (!target) throw new UserFacingError("User not found.", 404);

    const ownsListings = target._count.listings > 0;
    const error = roleChangeError({ actorId: actor.id, target, change, ownsListings, adminCount });
    if (error) throw new UserFacingError(error);

    const role = roleAfter(change, ownsListings);
    const saved = await saveRole(target, role, { actorId: actor.id, action: "STAFF_ROLE_CHANGED" });
    if (target.hashedPassword && !saved.hashedPassword && saved.email) {
        await sendPasswordLink({ id: saved.id, name: saved.name, email: saved.email }, "invite");
    }

    revalidatePath(USERS_PATH);
    return { role };
});

export const resendStaffInviteAction = createAction(staffUserSchema, MANAGE_USERS, async ({ userId }, { user: actor }) => {
    const staff = await prisma.user.findFirst({
        where: { id: userId, ...ACTIVE_USER },
        select: { id: true, name: true, email: true, role: true, hashedPassword: true },
    });
    if (!staff?.email || !isStaff(staff.role)) throw new UserFacingError("Only staff accounts get a setup email.");
    if (staff.hashedPassword) throw new UserFacingError("This account already has a password.");

    const emailSent = await sendPasswordLink({ id: staff.id, name: staff.name, email: staff.email }, "invite");
    if (!emailSent) throw new UserFacingError("The email couldn't be sent. Try again shortly.", 502);
    await writeStaffAudit(prisma, staff.id, { actorId: actor.id, action: "STAFF_INVITE_RESENT", metadata: { role: staff.role } });
    return { emailSent };
});
