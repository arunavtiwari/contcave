"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FieldValues, SubmitHandler, useForm } from "react-hook-form";
import { toast } from "sonner";

import { resetPasswordAction } from "@/app/actions/authActions";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import PasswordInput from "@/components/ui/PasswordInput";
import Skeleton from "@/components/ui/Skeleton";
import useUIStore from "@/hooks/useUIStore";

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
        <div className="flex flex-col items-center justify-center min-h-[calc(100vh-80px)] bg-muted py-12 sm:px-6 lg:px-8">
            <div className="sm:mx-auto sm:w-full sm:max-w-md">
                <div className="bg-background py-8 px-4 border border-border sm:rounded-lg sm:px-10">
                    <div className="mb-6">
                        <Heading
                            title="Reset password"
                            subtitle="Enter your new password"
                            center
                        />
                    </div>
                    <form className="space-y-6" onSubmit={handleSubmit(onSubmit)}>
                        <PasswordInput
                            id="password" placeholder="Enter a new password"
                            label="New password"
                            autoComplete="new-password"
                            disabled={isLoading}
                            register={register("password", {
                                required: "Password is required",
                                minLength: {
                                    value: 6,
                                    message: "Password must be at least 6 characters",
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

                        <Button
                            type="submit"
                            disabled={isLoading}
                            label="Reset password"
                        />
                    </form>
                </div>
            </div>
        </div>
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
