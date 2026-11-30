"use client"
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useCallback, useState } from "react";
import { SubmitHandler, useForm } from "react-hook-form";
import { toast } from "sonner";

import AuthFooter from "@/components/modals/AuthFooter";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import Input from "@/components/ui/Input";
import PasswordInput from "@/components/ui/PasswordInput";
import useUIStore from "@/hooks/useUIStore";
import { trackLogin } from "@/lib/analytics/tracking";
import { getAuthErrorMessage } from "@/lib/errors";
import { type LoginSchema, loginSchema } from "@/schemas/auth";

function LoginModal() {
  const router = useRouter();
  const uiStore = useUIStore();
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginSchema>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit: SubmitHandler<LoginSchema> = async (data) => {
    setIsLoading(true);

    try {
      const callback = await signIn("credentials", {
        ...data,
        redirect: false,
      });

      if (callback?.error) {
        const friendlyMessage = getAuthErrorMessage(callback.error);
        toast.error(friendlyMessage, { id: "Login_Error_1" });
      } else if (callback?.ok) {
        trackLogin("email");
        toast.success("Login successful", { id: "Login_Successfully" });
        router.refresh();
        uiStore.onClose("login");
      }
    } catch {
      toast.error("Something went wrong. Please try again.", {
        id: "Login_Error_Unexpected",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const toggle = useCallback(() => {
    uiStore.onClose("login");
    uiStore.onOpen("register");
  }, [uiStore]);

  return (
    <Modal
      disabled={isLoading}
      isOpen={uiStore.modals.login}
      testId="login-modal"
      title="Login"
      actionLabel="Continue"
      onCloseAction={() => uiStore.onClose("login")}
      onSubmitAction={handleSubmit(onSubmit)}
      body={
        <div className="flex flex-col gap-4">
          <Heading title="Welcome back" subtitle="Log in to your account" center />

          <Input
            id="email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="Enter your email"
            disabled={isLoading}
            register={register("email")}
            errors={errors}
          />

          <PasswordInput
            id="password"
            label="Password"
            placeholder="Enter your password"
            disabled={isLoading}
            register={register("password")}
            errors={errors}
            autoComplete="current-password"
          />

          <div className="flex justify-end">
            <Button
              variant="link"
              tone="muted"
              href="/forgot-password"
              label="Forgot password?"
              onClick={() => uiStore.onClose("login")}
              className="font-normal"
            />
          </div>
        </div>
      }
      footer={
        <AuthFooter links={[{ prompt: "Don't have an account?", label: "Create account", onClick: toggle }]} />
      }
      customHeight="h-auto"
    />
  );
}

export default LoginModal;
