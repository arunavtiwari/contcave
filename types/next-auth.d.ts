import { DefaultSession } from "next-auth";

import { UserRole } from "@/types/user";

declare module "next-auth" {
  interface Session extends DefaultSession {
    signedInAt: number;
    signupEventId?: string;
    signupEventCreatedAt?: number;
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role?: UserRole;
      phone?: string | null;
      is_verified?: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    id: string;
    role?: UserRole;
    phone?: string | null;
    is_verified?: boolean;
  }
}
