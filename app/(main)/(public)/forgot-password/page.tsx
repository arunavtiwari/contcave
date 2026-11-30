"use client";

import { useState } from "react";
import { FieldValues, SubmitHandler, useForm } from "react-hook-form";
import { toast } from "sonner";

import { requestPasswordResetAction } from "@/app/actions/authActions";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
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
        <div className="flex flex-col items-center justify-center min-h-[calc(100vh-80px)] bg-muted py-12 sm:px-6 lg:px-8">
            <div className="sm:mx-auto sm:w-full sm:max-w-md">
                <div className="bg-background py-8 px-4 border border-border sm:rounded-lg sm:px-10">
                    <div className="mb-6">
                        <Heading
                            title="Forgot Password"
                            subtitle="Enter your email to reset your password"
                            center
                        />
                    </div>
                    <form className="space-y-6" onSubmit={handleSubmit(onSubmit)}>
                        <Input
                            id="email" placeholder="you@example.com"
                            label="Email Address"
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

                        <Button
                            type="submit"
                            disabled={isLoading}
                            label="Send Reset Link"
                        />
                    </form>
                </div>
            </div>
        </div>
    );
};

export default ForgotPasswordPage;
