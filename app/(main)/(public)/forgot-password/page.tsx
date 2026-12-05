"use client";

import { useState } from "react";
import { FieldValues, SubmitHandler, useForm } from "react-hook-form";
import { toast } from "sonner";

import { requestPasswordResetAction } from "@/app/actions/authActions";
import AuthFormScreen from "@/components/auth/AuthFormScreen";
import Input from "@/components/ui/Input";

const ForgotPasswordPage = () => {
    const [isLoading, setIsLoading] = useState(false);

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<FieldValues>({
        defaultValues: {
            email: "",
        },
    });

    const onSubmit: SubmitHandler<FieldValues> = async (data) => {
        setIsLoading(true);

        try {
            const response = await requestPasswordResetAction({ email: data.email });
            if (response.success) {
                toast.success(response.data?.message || "If an account exists, a reset email has been sent.");
            } else {
                toast.error(response.error || "Something went wrong.");
            }
        } catch (_error) {
            toast.error("Something went wrong.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthFormScreen
            title="Forgot password"
            subtitle="Enter your email to reset your password"
            submitLabel="Send reset link"
            isLoading={isLoading}
            onSubmit={handleSubmit(onSubmit)}
        >
                        <Input
                            id="email" placeholder="you@example.com"
                            label="Email address"
                            type="email"
                            autoComplete="email"
                            disabled={isLoading}
                            register={register("email", {
                                required: "Email is required",
                                pattern: {
                                    value: /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/,
                                    message: "Enter a valid email address",
                                },
                            })}
                            errors={errors}
                        />
        </AuthFormScreen>
    );
};

export default ForgotPasswordPage;
