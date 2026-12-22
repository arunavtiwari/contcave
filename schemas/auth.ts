import { z } from "zod";

const withPasswordRules = (password: z.ZodString) =>
  password
    .max(128, "Password must be less than 128 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/\d/, "Password must contain at least one number");

const newPasswordSchema = withPasswordRules(
  z.string().min(1, "Password is required").min(8, "Password must be at least 8 characters")
);

const emailSchema = (invalidMessage: string) =>
  z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Email is required")
    .email(invalidMessage)
    .max(254, "Email address is too long");

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Token is required").max(128, "Invalid reset token"),
  password: withPasswordRules(z.string().min(8, "Password must be at least 8 characters long")),
});

export const loginSchema = z.object({
  email: emailSchema("Enter a valid email address"),
  password: z
    .string()
    .min(1, "Password is required")
    .min(6, "Password must be at least 6 characters")
    .max(128, "Password must be less than 128 characters"),
});

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Username is required")
    .min(3, "Username must be at least 3 characters")
    .max(20, "Username cannot exceed 20 characters"),
  email: emailSchema("Enter a valid email address"),
  password: newPasswordSchema,
});

export const ownerRegisterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .min(2, "Name must be at least 2 characters long")
    .max(50, "Name must be less than 50 characters"),
  email: emailSchema("Please enter a valid email"),
  phone: z
    .string()
    .min(1, "Phone number is required")
    .regex(/^[0-9]{10}$/, "Phone number must be exactly 10 digits"),
  password: newPasswordSchema,
});

export type LoginSchema = z.infer<typeof loginSchema>;
export type RegisterSchema = z.infer<typeof registerSchema>;
export type OwnerRegisterSchema = z.infer<typeof ownerRegisterSchema>;
