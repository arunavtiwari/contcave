import { beforeEach, describe, expect, it, vi } from "vitest";

const { tx, prisma, sendPasswordLink } = vi.hoisted(() => {
    const tx = { user: { update: vi.fn(), updateMany: vi.fn(), count: vi.fn() }, auditLog: { create: vi.fn() } };
    return {
        tx,
        prisma: {
            user: { findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
            $transaction: (run: (client: typeof tx) => unknown) => run(tx),
        },
        sendPasswordLink: vi.fn(),
    };
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prismadb", () => ({ default: prisma }));
vi.mock("@/lib/user/passwordLink", () => ({ sendPasswordLink }));
vi.mock("@/lib/admin/guard", () => ({ requirePermission: vi.fn() }));
vi.mock("@/app/actions/getCurrentUser", () => ({ default: async () => ({ id: "admin", role: "ADMIN" }) }));

import { changeUserRoleAction, inviteStaffUserAction } from "@/app/actions/adminUserActions";

const ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const EMAIL = "finance@example.com";

function existingAccount(verified: boolean) {
    const stored = { id: ID, name: "Asha", email: EMAIL, email_verified: verified, hashedPassword: "hash" };
    const found = { id: ID, role: "CUSTOMER", markedForDeletion: false, hashedPassword: "hash", _count: { listings: 0 } };
    prisma.user.findUnique.mockResolvedValue(found);
    prisma.user.findFirst.mockResolvedValue(found);
    tx.user.update.mockImplementation(async ({ data }: { data: object }) => ({ ...stored, ...data }));
}

const clearedPassword = () => tx.user.update.mock.calls.some(([{ data }]) => data.hashedPassword === null && data.passwordChangedAt instanceof Date);

describe("giving an existing account staff access", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        prisma.user.count.mockResolvedValue(2);
        tx.user.count.mockResolvedValue(2);
        sendPasswordLink.mockResolvedValue(true);
    });

    it("replaces a password set before the email was proven, on an invite", async () => {
        existingAccount(false);
        const result = await inviteStaffUserAction({ name: "Asha", email: EMAIL, role: "FINANCE" });
        expect(result.data).toEqual({ created: false, needsPassword: true, emailSent: true });
        expect(clearedPassword()).toBe(true);
    });

    it("does the same on a role change", async () => {
        existingAccount(false);
        const result = await changeUserRoleAction({ userId: ID, change: "FINANCE" });
        expect(result.success).toBe(true);
        expect(clearedPassword()).toBe(true);
        expect(sendPasswordLink).toHaveBeenCalledWith(expect.objectContaining({ email: EMAIL }), "invite");
    });

    it("keeps the password of a verified account", async () => {
        existingAccount(true);
        const result = await inviteStaffUserAction({ name: "Asha", email: EMAIL, role: "FINANCE" });
        expect(result.data).toEqual({ created: false, needsPassword: false, emailSent: false });
        expect(clearedPassword()).toBe(false);
    });
});
