"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useCallback, useState } from "react";
import { SubmitHandler, useForm } from "react-hook-form";
import { toast } from "sonner";

import { registerUserAction } from "@/app/actions/authActions";
import AuthFooter from "@/components/modals/AuthFooter";
import Modal from "@/components/modals/Modal";
import Heading from "@/components/ui/Heading";
import Input from "@/components/ui/Input";
import PasswordInput from "@/components/ui/PasswordInput";
import useUIStore from "@/hooks/useUIStore";
import { trackSignup } from "@/lib/analytics/tracking";
import { getAuthErrorMessage } from "@/lib/errors";
import { RegisterSchema, registerSchema } from "@/schemas/auth";

function RegisterModal() {
  const router = useRouter();
  const uiStore = useUIStore();
  const [isLoading, setIsLoading] = useState(false);

  const {
    register: formRegister,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterSchema>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
  });

  const onSubmit: SubmitHandler<RegisterSchema> = async (data) => {
    setIsLoading(true);

    try {
      const response = await registerUserAction(data);

      if (!response.success) {
        toast.error(response.error || "Registration failed", {
          id: "Registration_Error_Action"
        });
        return;
      }

      trackSignup({ method: "email", accountType: "customer" });
      const callback = await signIn("credentials", {
        email: data.email,
        password: data.password,
        redirect: false,
      });

      if (callback?.error) {
        toast.error(getAuthErrorMessage(callback.error), {
          id: "Login_Error_1"
        });
      } else if (callback?.ok) {
        toast.success("Successfully registered and logged in!", {
          id: "Registered"
        });
        router.refresh();
        uiStore.onClose("register");
      }
    } catch (_err: unknown) {
      toast.error("Something went wrong during registration.", {
        id: "Registration_Error_Unknown"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const toggle = useCallback(() => {
    uiStore.onOpen("login");
    uiStore.onClose("register");
  }, [uiStore]);

  const ownertoggle = useCallback(() => {
    uiStore.onOpen("ownerRegister");
    uiStore.onClose("register");
  }, [uiStore]);

  return (
    <Modal
      disabled={isLoading}
      isOpen={uiStore.modals.register}
      testId="register-modal"
      title="Register"
      actionLabel="Continue"
      onCloseAction={() => uiStore.onClose("register")}
      onSubmitAction={handleSubmit(onSubmit)}
      body={
        <div className="flex flex-col gap-6">
          <Heading title="Welcome to ContCave" subtitle="Create an Account!" center />

          <Input
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="Enter your email"
            disabled={isLoading}
            register={formRegister("email")}
            errors={errors}
          />

          <Input
            id="name"
            label="User Name"
            placeholder="Enter your name"
            disabled={isLoading}
            register={formRegister("name")}
            errors={errors}
          />

          <PasswordInput
            id="password"
            label="Password"
            placeholder="Create a password"
            disabled={isLoading}
            register={formRegister("password")}
            errors={errors}
            autoComplete="new-password"
          />
        </div>
      }
      footer={
        <AuthFooter
          links={[
            { prompt: "Already have an account?", label: "Log in", onClick: toggle },
            { prompt: "Are you a space owner?", label: "Register here", onClick: ownertoggle },
          ]}
        />
      }
      customHeight="h-auto"
    />
  );
}

export default RegisterModal;

