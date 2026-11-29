"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";

import { signIn } from "@/auth";
import { adminHomeFor } from "@/constants/adminNav";
import { getClientIp } from "@/lib/http/requestMeta";
import prisma from "@/lib/prismadb";
import { verifyPassword } from "@/lib/security/password";
import { rateLimit } from "@/lib/security/rateLimit";
import { isStaff } from "@/lib/user/permissions";

const INVALID = { error: "Invalid email or password." };
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export async function loginAdmin(prevState: unknown, formData: FormData) {
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");

    if (!email || !password) {
        return { error: "Email and password are required." };
    }

    const ip = getClientIp(await headers());
    const ipLimit = rateLimit({ key: `admin-login:ip:${ip}`, limit: 20, windowMs: LOGIN_WINDOW_MS });
    const identityLimit = rateLimit({ key: `admin-login:identity:${ip}:${email}`, limit: 8, windowMs: LOGIN_WINDOW_MS });
    const accountLimit = rateLimit({ key: `admin-login:account:${email}`, limit: 20, windowMs: LOGIN_WINDOW_MS });
    if (!ipLimit.allowed || !identityLimit.allowed || !accountLimit.allowed) {
        return { error: "Too many sign-in attempts. Try again in a few minutes." };
    }

    const dbUser = await prisma.user.findUnique({
        where: { email },
        select: { role: true, hashedPassword: true },
    });

    if (!dbUser?.hashedPassword || !isStaff(dbUser.role)) {
        await verifyPassword(password, null);
        return INVALID;
    }

    try {
        await signIn("credentials", {
            email,
            password,
            redirect: false,
        });
    } catch (error) {
        if (error instanceof AuthError) {
            if (error.type === "CredentialsSignin" || error.type === "CallbackRouteError") return INVALID;
            return { error: "Authentication failed. Please try again." };
        }
        throw error;
    }

    redirect(adminHomeFor(dbUser.role));
}
