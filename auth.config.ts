import type { NextAuthConfig } from "next-auth";

import { UserRole } from "@/types/user";

export const authConfig = {
    providers: [],
    pages: {
        signIn: "/",
        error: "/",
        newUser: "/auth/new-user",
    },
    debug: false,
    session: {
        strategy: "jwt",
        maxAge: 30 * 24 * 60 * 60,
    },
    callbacks: {
        async jwt({ token, account, user, trigger }) {
            if (trigger === "signUp") {
                token.ccSignupEventId = globalThis.crypto.randomUUID();
                token.ccSignupEventCreatedAt = Date.now();
            }

            if (account && user) {
                token.id = user.id;
                token.signedInAt = Date.now();

                if ('role' in user) {
                    token.role = user.role;
                }
                if ('phone' in user) {
                    token.phone = user.phone;
                }
                if ('is_verified' in user) {
                    token.is_verified = user.is_verified;
                }

                return token;
            }

            return token;
        },
        async session({ session, token }) {
            if (token.id) {
                session.user.id = token.id as string;
            }

            session.signedInAt = typeof token.signedInAt === "number" ? token.signedInAt : 0;

            if (token.role !== undefined) {
                session.user.role = token.role as UserRole;
            }
            if (token.phone !== undefined) {
                session.user.phone = token.phone as string | null;
            }
            if (token.is_verified !== undefined) {
                session.user.is_verified = token.is_verified as boolean;
            }
            if (typeof token.ccSignupEventId === "string") {
                session.signupEventId = token.ccSignupEventId;
            }
            if (typeof token.ccSignupEventCreatedAt === "number") {
                session.signupEventCreatedAt = token.ccSignupEventCreatedAt;
            }

            return session;
        },
    },
    trustHost: true,
} satisfies NextAuthConfig;
