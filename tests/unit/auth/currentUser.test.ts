import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, findByEmail } = vi.hoisted(() => ({ auth: vi.fn(), findByEmail: vi.fn() }));

vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/user/service", () => ({
    UserService: { findByEmail, serializeUser: (user: { id: string }) => ({ id: user.id }) },
}));

import getCurrentUser from "@/app/actions/getCurrentUser";

const SIGNED_IN_AT = Date.parse("2026-12-01T10:00:00.000Z");
const user = { id: "u1", markedForDeletion: false, passwordChangedAt: null as Date | null };

describe("getCurrentUser", () => {
    beforeEach(() => {
        auth.mockResolvedValue({ user: { email: "a@example.com" }, signedInAt: SIGNED_IN_AT });
    });

    it("keeps a session when the password never changed", async () => {
        findByEmail.mockResolvedValue(user);
        expect(await getCurrentUser()).toEqual({ id: "u1" });
    });

    it("keeps a session started after the password changed", async () => {
        findByEmail.mockResolvedValue({ ...user, passwordChangedAt: new Date(SIGNED_IN_AT - 1) });
        expect(await getCurrentUser()).toEqual({ id: "u1" });
    });

    it("ends a session started before the password changed", async () => {
        findByEmail.mockResolvedValue({ ...user, passwordChangedAt: new Date(SIGNED_IN_AT + 1) });
        expect(await getCurrentUser()).toBeNull();
    });

    it("ends a session for an account marked for deletion", async () => {
        findByEmail.mockResolvedValue({ ...user, markedForDeletion: true });
        expect(await getCurrentUser()).toBeNull();
    });
});
