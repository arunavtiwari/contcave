import { describe, expect, it } from "vitest";

import { allowedRoleChanges, roleAfter, roleChangeError } from "@/lib/admin/userRoles";
import { usersHref } from "@/lib/admin/usersHref";
import { containsText, escapeRegex } from "@/lib/db/textSearch";
import { linkLifetimeText } from "@/lib/email/templates";
import { adminHostname, adminOrigin, isAdminDomainHost, publicHostname } from "@/lib/http/adminHost";
import { adminUsersQuerySchema, changeUserRoleSchema, inviteStaffSchema, staffUserSchema } from "@/schemas/adminUsers";
import { UserRole } from "@/types/user";

const check = (overrides: Partial<Parameters<typeof roleChangeError>[0]> = {}) =>
    roleChangeError({
        actorId: "admin-1",
        target: { id: "user-1", role: UserRole.CUSTOMER },
        change: "FINANCE",
        ownsListings: false,
        adminCount: 2,
        ...overrides,
    });

describe("roleAfter", () => {
    it("grants the staff role asked for", () => {
        expect(roleAfter("FINANCE", false)).toBe(UserRole.FINANCE);
        expect(roleAfter("ADMIN", true)).toBe(UserRole.ADMIN);
    });

    it("returns studio owners to owner and everyone else to customer", () => {
        expect(roleAfter("revoke", true)).toBe(UserRole.OWNER);
        expect(roleAfter("revoke", false)).toBe(UserRole.CUSTOMER);
    });
});

describe("roleChangeError", () => {
    it("allows a normal grant", () => {
        expect(check()).toBeNull();
    });

    it("stops admins changing their own role", () => {
        expect(check({ target: { id: "admin-1", role: UserRole.ADMIN }, change: "revoke" })).toMatch(/your own role/);
    });

    it("keeps at least one admin", () => {
        expect(check({ target: { id: "admin-2", role: UserRole.ADMIN }, change: "revoke", adminCount: 1 })).toMatch(/at least one admin/);
        expect(check({ target: { id: "admin-2", role: UserRole.ADMIN }, change: "FINANCE", adminCount: 1 })).toMatch(/at least one admin/);
        expect(check({ target: { id: "admin-2", role: UserRole.ADMIN }, change: "revoke", adminCount: 2 })).toBeNull();
    });

    it("refuses to turn a studio owner into finance", () => {
        expect(check({ target: { id: "user-1", role: UserRole.OWNER }, ownsListings: true })).toMatch(/owns studios/);
        expect(check({ target: { id: "user-1", role: UserRole.OWNER }, ownsListings: true, change: "ADMIN" })).toBeNull();
    });

    it("rejects a change that does nothing", () => {
        expect(check({ target: { id: "user-1", role: UserRole.FINANCE } })).toMatch(/already finance/);
        expect(check({ target: { id: "user-1", role: UserRole.CUSTOMER }, change: "revoke" })).toMatch(/already customer/);
    });
});

describe("allowedRoleChanges", () => {
    const base = { actorId: "admin-1", ownsListings: false, adminCount: 2 };

    it("offers grants and removal for staff, grants only for everyone else", () => {
        expect(allowedRoleChanges({ ...base, target: { id: "user-1", role: UserRole.CUSTOMER } })).toEqual(["ADMIN", "FINANCE"]);
        expect(allowedRoleChanges({ ...base, target: { id: "user-1", role: UserRole.FINANCE } })).toEqual(["ADMIN", "revoke"]);
        expect(allowedRoleChanges({ ...base, target: { id: "user-1", role: UserRole.ADMIN } })).toEqual(["FINANCE", "revoke"]);
    });

    it("never offers finance to studio owners", () => {
        expect(allowedRoleChanges({ ...base, ownsListings: true, target: { id: "user-1", role: UserRole.OWNER } })).toEqual(["ADMIN"]);
    });

    it("offers nothing for your own row or the last admin", () => {
        expect(allowedRoleChanges({ ...base, target: { id: "admin-1", role: UserRole.ADMIN } })).toEqual([]);
        expect(allowedRoleChanges({ ...base, adminCount: 1, target: { id: "admin-2", role: UserRole.ADMIN } })).toEqual([]);
    });
});

describe("users page URLs", () => {
    it("keeps only the parts that differ from the defaults", () => {
        expect(usersHref({ tab: "all" })).toBe("/admin/dashboard/users");
        expect(usersHref({ tab: "FINANCE", page: 2, q: " priya " })).toBe("/admin/dashboard/users?tab=FINANCE&page=2&q=priya");
    });

    it("reads unknown or malformed query values as the defaults", () => {
        expect(adminUsersQuerySchema.parse({ tab: "FINANCE", page: "2", pageSize: "50", search: " priya " }))
            .toEqual({ tab: "FINANCE", page: 2, pageSize: 50, search: "priya" });
        expect(adminUsersQuerySchema.parse({ tab: "ROOT", page: "-3", pageSize: "5000", search: ["a", "b"] }))
            .toEqual({ tab: "all", page: 1, pageSize: 10, search: undefined });
        expect(adminUsersQuerySchema.parse({})).toEqual({ tab: "all", page: 1, pageSize: 10, search: undefined });
    });
});

describe("admin user inputs", () => {
    it("normalises invite emails and only accepts staff roles", () => {
        expect(inviteStaffSchema.parse({ name: "Priya", email: " Priya@Example.COM ", role: "FINANCE" }).email).toBe("priya@example.com");
        expect(inviteStaffSchema.safeParse({ name: "Priya", email: "priya@example.com", role: "OWNER" }).success).toBe(false);
        expect(inviteStaffSchema.safeParse({ name: "P", email: "not-an-email", role: "ADMIN" }).success).toBe(false);
    });

    it("validates role changes", () => {
        expect(changeUserRoleSchema.safeParse({ userId: "a".repeat(24), change: "revoke" }).success).toBe(true);
        expect(changeUserRoleSchema.safeParse({ userId: "nope", change: "ADMIN" }).success).toBe(false);
        expect(changeUserRoleSchema.safeParse({ userId: "a".repeat(24), change: "CUSTOMER" }).success).toBe(false);
        expect(staffUserSchema.safeParse({ userId: "a".repeat(24) }).success).toBe(true);
        expect(staffUserSchema.safeParse({ userId: "a".repeat(23) }).success).toBe(false);
    });
});

describe("containsText", () => {
    it("matches search terms literally, including plus-addressed emails", () => {
        const { contains, mode } = containsText("name+tag@gmail.com");
        expect(mode).toBe("insensitive");
        expect(new RegExp(contains, "i").test("NAME+TAG@gmail.com")).toBe(true);
        expect(new RegExp(contains, "i").test("nameetag@gmail.com")).toBe(false);
        expect(escapeRegex("a.b*(c)")).toBe(String.raw`a\.b\*\(c\)`);
    });
});

describe("password link email", () => {
    it("states the link lifetime from the configured duration", () => {
        expect(linkLifetimeText(60 * 60 * 1000)).toBe("1 hour");
        expect(linkLifetimeText(2 * 60 * 60 * 1000)).toBe("2 hours");
        expect(linkLifetimeText(3 * 24 * 60 * 60 * 1000)).toBe("3 days");
    });

    it("points staff at the admin host for the site", () => {
        expect(adminOrigin("https://contcave.com")).toBe("https://admin.contcave.com");
        expect(adminOrigin("https://www.contcave.com")).toBe("https://admin.contcave.com");
        expect(adminOrigin("https://staging.contcave.com")).toBe("https://staging.admin.contcave.com");
        expect(adminOrigin("http://localhost:3000")).toBe("http://admin.localhost:3000");
        expect(adminOrigin("https://admin.contcave.com")).toBe("https://admin.contcave.com");
    });

    it("has no admin host on Vercel preview deployments", () => {
        expect(adminOrigin("https://contcave-git-feature-team.vercel.app")).toBeNull();
    });
});

describe("admin host rule", () => {
    it("recognises admin hosts the way the proxy always has", () => {
        for (const host of ["admin.contcave.com", "staging.admin.contcave.com", "admin.localhost:3000", "pr-1.admin.contcave.com"]) {
            expect(isAdminDomainHost(host), host).toBe(true);
        }
        for (const host of ["contcave.com", "staging.contcave.com", "localhost:3000", "admin", "contcave.admin"]) {
            expect(isAdminDomainHost(host), host).toBe(false);
        }
    });

    it("maps public and admin hosts onto each other", () => {
        for (const host of ["contcave.com", "staging.contcave.com", "localhost"]) {
            const admin = adminHostname(host);
            expect(admin && isAdminDomainHost(admin), host).toBe(true);
            expect(publicHostname(admin ?? ""), host).toBe(host);
        }
    });
});
