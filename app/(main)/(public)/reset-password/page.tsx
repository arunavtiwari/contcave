"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FieldValues, SubmitHandler, useForm } from "react-hook-form";
import { toast } from "sonner";

import { resetPasswordAction } from "@/app/actions/authActions";
import AuthFormScreen from "@/components/auth/AuthFormScreen";
import PasswordInput from "@/components/ui/PasswordInput";
import Skeleton from "@/components/ui/Skeleton";
import useUIStore from "@/hooks/useUIStore";
import { resetPasswordSchema } from "@/schemas/auth";

const ResetPasswordContent = () => {
    const router = useRouter();
    const searchParams = useSearchParams();
    const token = searchParams?.get("token");
    const [isLoading, setIsLoading] = useState(false);
    const uiStore = useUIStore();

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<FieldValues>({
        defaultValues: {
            password: "",
            confirmPassword: "",
        },
    });

    useEffect(() => {
        if (!token) {
            toast.error("Invalid or missing token");
            router.push("/");
        }
    }, [token, router]);

    const onSubmit: SubmitHandler<FieldValues> = async (data) => {
        if (data.password !== data.confirmPassword) {
            toast.error("Passwords do not match");
            return;
        }

        setIsLoading(true);

        try {
            const response = await resetPasswordAction({
                token: token as string,
                password: data.password,
            });

            if (response.success) {
                toast.success("Password reset successfully");
                const staffSignInUrl = response.data?.staffSignInUrl;
                if (staffSignInUrl) {
                    window.location.assign(staffSignInUrl);
                    return;
                }
                uiStore.onOpen("login");
                router.push("/");
            } else {
                toast.error(response.error || "Something went wrong");
            }
        } catch (_error) {
            toast.error("Something went wrong");
        } finally {
            setIsLoading(false);
        }
    };

    if (!token) return null;

    return (
        <AuthFormScreen
            title="Reset password"
            subtitle="Enter your new password"
            submitLabel="Reset password"
            isLoading={isLoading}
            onSubmit={handleSubmit(onSubmit)}
        >
                        <PasswordInput
                            id="password" placeholder="Enter a new password"
                            label="New password"
                            autoComplete="new-password"
                            disabled={isLoading}
                            register={register("password", {
                                required: "Password is required",
                                validate: (value: string) => {
                                    const result = resetPasswordSchema.shape.password.safeParse(value);
                                    return result.success || result.error.issues[0].message;
                                },
                            })}
                            errors={errors}
                        />
                        <PasswordInput
                            id="confirmPassword" placeholder="Re-enter the new password"
                            label="Confirm password"
                            autoComplete="new-password"
                            disabled={isLoading}
                            register={register("confirmPassword", {
                                required: "Please confirm your password",
                            })}
                            errors={errors}
                        />
        </AuthFormScreen>
    );
};

const ResetPasswordPage = () => {
    return (
        <Suspense fallback={<div className="flex items-center justify-center min-h-[50vh]"><Skeleton className="h-80 w-full max-w-md rounded-lg" /></div>}>
            <ResetPasswordContent />
        </Suspense>
    );
};

export default ResetPasswordPage;
