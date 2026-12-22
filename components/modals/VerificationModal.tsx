"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import React, { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { FaCheckCircle, FaShieldAlt } from "react-icons/fa";
import { toast } from "sonner";

import {
  confirmEmailVerificationAction,
  requestEmailVerificationAction,
  updateVerificationStepAction,
  verifyBankAction
} from "@/app/actions/verificationActions";
import GstSchemeField from "@/components/inputs/GstSchemeField";
import ImageUpload from "@/components/inputs/ImageUpload";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import Input from "@/components/ui/Input";
import {
  unifiedVerificationSchema,
  type UnifiedVerificationValues
} from "@/schemas/verification";
import { SafeUser } from "@/types/user";

type Props = {
  isOpen: boolean;
  onCloseAction: () => void;
  currentUser: SafeUser | null;
  onUserChange?: (user: SafeUser) => void;
  onComplete?: () => void;
};

const steps = [
  { id: 1, title: "Contact", description: "Verify email and save your phone number" },
  { id: 2, title: "Aadhaar KYC", description: "Complete identity verification" },
  { id: 3, title: "Bank details", description: "Add payment information" },
];

const digitsOnly = (value: string, maxLength: number) =>
  value.replace(/\D/g, "").slice(0, maxLength);

const getInitialStep = (user: SafeUser | null): number => {
  if (!user) return 1;
  if (!user.email_verified || !user.phone_verified) return 1;
  if (!user.aadhaar_verified) return 2;
  if (!user.bank_verified) return 3;
  return 4;
};

const mergeUserState = (previous: SafeUser | null, updated: Partial<SafeUser>): SafeUser => ({
  ...(previous ?? ({} as SafeUser)),
  ...updated,
} as SafeUser);

const VerificationModal: React.FC<Props> = ({
  isOpen,
  onCloseAction,
  currentUser,
  onUserChange,
  onComplete,
}) => {
  const startedRef = useRef(false);
  const [userState, setUserState] = useState<SafeUser | null>(currentUser);
  const [step, setStep] = useState(getInitialStep(currentUser));
  const [busyAction, setBusyAction] = useState<"email" | "phone" | "aadhaar" | "bank" | null>(null);
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [aadhaarPreview, setAadhaarPreview] = useState<string[]>([]);
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailCode, setEmailCode] = useState("");

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, submitCount }
  } = useForm<UnifiedVerificationValues>({
    resolver: zodResolver(unifiedVerificationSchema),
    defaultValues: {
      email: currentUser?.email || "",
      phone: currentUser?.phone || "",
      accountHolderName: currentUser?.bank_verified_name || "",
      accountNumber: "",
      bankName: "",
      ifscCode: "",
      gstNumber: "",
      companyName: "",
      companyAddress: "",
    },
    mode: "onBlur"
  });

  const emailValue = watch("email");
  const phoneValue = watch("phone");
  const gstNumberValue = watch("gstNumber");
  const hasGst = Boolean(gstNumberValue && gstNumberValue.trim().length > 0);
  const isBusy = busyAction !== null;

  useEffect(() => {
    if (!isOpen) {
      startedRef.current = false;
      return;
    }
    if (currentUser && !startedRef.current) {
      startedRef.current = true;
      setUserState(currentUser);
      setStep(getInitialStep(currentUser));
      setAadhaarFile(null);
      setAadhaarPreview([]);
      setEmailCodeSent(false);
      setEmailCode("");
      reset({
        email: currentUser.email || "",
        phone: currentUser.phone || "",
        accountHolderName: currentUser.bank_verified_name || "",
        accountNumber: "",
        bankName: "",
        ifscCode: "",
        gstNumber: "",
        companyName: "",
        companyAddress: "",
      });
    }
  }, [isOpen, currentUser, reset]);

  const requestEmailCode = async () => {
    if (busyAction) return;
    setBusyAction("email");
    try {
      const resp = await requestEmailVerificationAction(emailValue);
      if (!resp.success) {
        toast.error(resp.error || "Could not send the verification code");
        return;
      }
      if (resp.data?.alreadyVerified && resp.data.user) {
        const nextUser = mergeUserState(userState, resp.data.user as Partial<SafeUser>);
        setUserState(nextUser);
        onUserChange?.(nextUser);
        toast.success("Email is already verified");
        return;
      }
      setEmailCodeSent(true);
      setEmailCode("");
      const developmentCode = resp.data && "developmentCode" in resp.data ? resp.data.developmentCode : undefined;
      toast.success(developmentCode ? `Development verification code: ${developmentCode}` : "Verification code sent to your email");
    } catch (_err: unknown) {
      toast.error("Could not send the verification code");
    } finally {
      setBusyAction(null);
    }
  };

  const confirmEmailCode = async () => {
    if (busyAction || !/^\d{6}$/.test(emailCode)) return;
    setBusyAction("email");
    try {
      const resp = await confirmEmailVerificationAction({ code: emailCode });
      if (!resp.success || !resp.data) {
        toast.error(resp.error || "Email verification failed");
        return;
      }
      const nextUser = mergeUserState(userState, resp.data as Partial<SafeUser>);
      setUserState(nextUser);
      onUserChange?.(nextUser);
      setEmailCodeSent(false);
      setEmailCode("");
      toast.success("Email verified successfully");
    } catch {
      toast.error("Email verification failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyAadhaarDocument = async () => {
    if (!aadhaarFile) {
      toast.error("Please upload your Aadhaar document");
      return;
    }

    if (busyAction) return;
    setBusyAction("aadhaar");
    try {
      const formData = new FormData();
      formData.append("aadhaarDocument", aadhaarFile);
      const response = await fetch("/api/user/verify/aadhaar", { method: "POST", body: formData });
      const resp = await response.json().catch(() => null) as { success: boolean; data?: { user?: Partial<SafeUser> }; error?: string } | null;
      if (!resp) throw new Error(response.status === 413 ? "Aadhaar document is too large. Upload a file up to 5 MB" : "Verification server returned an invalid response. Please try again");
      if (response.ok && resp.success && resp.data?.user) {
        const nextUser = mergeUserState(userState, resp.data.user);
        setUserState(nextUser);
        onUserChange?.(nextUser);
        setAadhaarFile(null);
        setAadhaarPreview([]);
        toast.success("Aadhaar identity confirmed");
        setStep(3);
      } else {
        toast.error(resp.error || "Aadhaar verification failed");
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to connect to verification server");
    } finally {
      setBusyAction(null);
    }
  };

  const onFinalSubmit = async (data: UnifiedVerificationValues) => {
    if (busyAction) return;
    setBusyAction("bank");
    try {
      const accountNumber = digitsOnly(data.accountNumber, 20);
      const ifscCode = data.ifscCode.trim().toUpperCase();
      const gstin = data.gstNumber?.trim().toUpperCase();

      const vendorPayload = {
        display_name: userState?.name || data.accountHolderName,
        email: userState?.email || data.email,
        phone: data.phone,
        account_holder: data.accountHolderName,
        account_number: accountNumber,
        ifsc: ifscCode,
      };
      const bankResult = await verifyBankAction({
        ...vendorPayload,
        ...(gstin ? { gstin, gstScheme: data.gstScheme } : {}),
        bankName: data.bankName,
        companyName: data.companyName?.trim() || undefined,
        companyAddress: data.companyAddress?.trim() || undefined,
      });
      if (!bankResult.success || !bankResult.data?.user) {
        throw new Error(bankResult.error || "Bank verification failed");
      }
      const nextUser = mergeUserState(userState, bankResult.data.user as Partial<SafeUser>);
      setUserState(nextUser);
      onUserChange?.(nextUser);
      toast.success("Profile verification completed.");
      onComplete?.();
      onCloseAction();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Bank verification failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleNextClick = async () => {
    if (step === 1) {
      if (!userState?.email_verified) return toast.error("Please verify email first");
      if (!/^\d{10}$/.test(phoneValue)) return toast.error("Enter a valid 10-digit phone number");
      setBusyAction("phone");
      try {
        const result = await updateVerificationStepAction({ step: "phone", phone: phoneValue });
        if (!result.success || !result.data) {
          toast.error(result.error || "Unable to save phone number");
          return;
        }
        const nextUser = mergeUserState(userState, result.data as Partial<SafeUser>);
        setUserState(nextUser);
        onUserChange?.(nextUser);
        setStep(2);
      } catch {
        toast.error("Unable to save phone number");
      } finally {
        setBusyAction(null);
      }
    } else if (step === 2) {
      if (userState?.aadhaar_verified) {
        setStep(3);
      } else {
        handleVerifyAadhaarDocument();
      }
    } else if (step === 3) {
      handleSubmit(onFinalSubmit)();
    }
  };

  const renderStep = () => {
    if (step === 1) {
      return (
        <div className="space-y-6">
          <div className="space-y-1">
            <Heading title="Contact info" variant="h5" />
            <p className="text-sm text-muted-foreground">Verify your email and save a contact phone number to continue.</p>
          </div>

          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <Input
                id="email"
                placeholder="you@example.com"
                label="Email"
                type="email"
                required
                register={register("email")}
                errors={errors}
                disabled={!!userState?.email_verified || isBusy}
                className={userState?.email_verified ? "border-success bg-success/10 text-success-text" : ""}
              />
            </div>
            <div className="min-w-30">
              <Button
                label={userState?.email_verified ? "Verified" : emailCodeSent ? "Resend code" : "Send code"}
                variant={userState?.email_verified ? "success" : "default"}
                onClick={requestEmailCode}
                loading={busyAction === "email"}
                disabled={!!userState?.email_verified || !emailValue || isBusy}
              />
            </div>
          </div>

          {emailCodeSent && !userState?.email_verified && (
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <Input id="emailVerificationCode" placeholder="6-digit code" label="Email verification code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={emailCode} onChange={(event) => setEmailCode(digitsOnly(event.target.value, 6))} disabled={isBusy} />
              </div>
              <div className="min-w-30">
                <Button label="Confirm" onClick={confirmEmailCode} loading={busyAction === "email"} disabled={!/^\d{6}$/.test(emailCode) || isBusy} />
              </div>
            </div>
          )}

          <div>
            <Input
              id="phone"
              placeholder="10-digit mobile number"
              label="Phone number"
              type="number"
              required
              onNumberChange={(value) => setValue("phone", value.toString().slice(0, 10), { shouldValidate: true })}
              register={register("phone")}
              errors={errors}
              disabled={isBusy}
            />
            <p className="mt-1 text-xs text-muted-foreground">Saved as your contact number. No mobile OTP is required.</p>
          </div>

        </div>
      );
    }

    if (step === 2) {
      return (
        <div className="space-y-6">
          <div className="space-y-1">
            <Heading title="Aadhaar KYC" variant="h5" />
            <p className="text-sm text-muted-foreground">Secure identity verification.</p>
          </div>

          {userState?.aadhaar_verified ? (
            <div className="bg-success/10 border border-success/20 rounded-2xl p-6 flex items-center gap-4">
              <FaCheckCircle className="text-success text-2xl" />
              <div>
                <Heading title="Aadhaar verified" variant="h6" className="text-success-text" />
                <p className="text-sm text-success-text font-medium">Identity confirmed securely.</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <ImageUpload
                uid="aadhaar-ocr-upload"
                label="Aadhaar document"
                description="Upload JPG, PNG, or PDF (maximum 5 MB)"
                required
                values={aadhaarPreview}
                onChange={(values) => setAadhaarPreview(values.slice(-1))}
                onFilesChange={(files) => setAadhaarFile(files.at(-1) || null)}
                multiple={false}
                allowedTypes={["image/jpeg", "image/jpg", "image/png", "application/pdf"]}
                maxSize={5 * 1024 * 1024}
                uploadLabel="Upload Aadhaar"
                className="w-full min-h-40 p-6 border border-border"
              />
              {aadhaarFile ? (
                <p className="text-xs font-medium text-foreground">
                  Selected: {aadhaarFile.name}
                </p>
              ) : null}
              <p className="mt-2 text-xs text-muted-foreground/60 flex items-center gap-1">
                <FaShieldAlt /> We verify the document securely and store only masked Aadhaar metadata.
              </p>
            </div>
          )}
        </div>
      );
    }

    if (step === 3) {
      return (
        <div className="space-y-6">
          <div className="space-y-1">
            <Heading title="Bank details" variant="h5" />
            <p className="text-sm text-muted-foreground">For secure payouts directly to your account.</p>
          </div>

          {userState?.bank_verified ? (
            <div className="bg-success/10 border border-success/20 rounded-2xl p-6">
              <div className="flex items-center gap-3">
                <FaCheckCircle className="text-success text-2xl" />
                <Heading title="Bank verified" variant="h6" className="text-success-text" />
              </div>
              <p className="ml-9 text-sm text-success-text font-medium mt-1">Holder: {userState.bank_verified_name}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <Input
                  id="accountHolderName"
                  label="Account holder name"
                  placeholder="As per bank records"
                  required
                  register={register("accountHolderName")}
                  errors={errors}
                  disabled={isBusy}
                />
              </div>
              <Input
                id="accountNumber"
                label="Account number"
                type="text"
                inputMode="numeric"
                maxLength={20}
                required
                onChange={(event) => {
                  event.target.value = digitsOnly(event.target.value, 20);
                }}
                register={register("accountNumber")}
                errors={errors}
                disabled={isBusy}
                placeholder="Enter account number"
              />
              <Input
                id="ifscCode"
                label="IFSC code"
                required
                maxLength={11}
                onChange={(event) => {
                  event.target.value = event.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 11);
                }}
                register={register("ifscCode")}
                errors={errors}
                disabled={isBusy}
                placeholder="BANK0000001"
              />
              <Input
                id="bankName"
                label="Bank name"
                required
                register={register("bankName")}
                errors={errors}
                disabled={isBusy}
                placeholder="e.g. HDFC Bank"
              />
              <Input
                id="gstNumber"
                label="GSTIN"
                register={register("gstNumber")}
                errors={errors}
                disabled={isBusy}
                placeholder="07AAAAA0000A1Z5"
                maxLength={15}
                onChange={(event) => {
                  event.target.value = event.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 15);
                }}
              />
              {hasGst && (
                <div className="md:col-span-2">
                  <GstSchemeField
                    value={watch("gstScheme")}
                    onChange={(scheme) => setValue("gstScheme", scheme, { shouldDirty: true })}
                    showMissing={submitCount > 0}
                    disabled={isBusy}
                  />
                </div>
              )}
              <div className="md:col-span-2">
                <Input
                  id="companyName"
                  label="Company name"
                  required={hasGst}
                  register={register("companyName")}
                  errors={errors}
                  disabled={isBusy}
                  placeholder="e.g. Acme Studios Pvt Ltd"
                />
              </div>
              <div className="md:col-span-2">
                <Input
                  id="companyAddress"
                  label="Registered address"
                  required={hasGst}
                  register={register("companyAddress")}
                  errors={errors}
                  disabled={isBusy}
                  placeholder="Official address as registered under GST for invoices"
                />
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center py-12 text-center">
        <div className="bg-success/10 p-5 rounded-full mb-6">
          <FaCheckCircle className="text-5xl text-success" />
        </div>
        <Heading title="All set!" variant="h4" className="mb-2" />
        <p className="text-muted-foreground font-medium">You have successfully verified your profile.</p>
      </div>
    );
  };

  const renderStepProgress = () => (
    <div className="mb-8 px-4 flex justify-between relative">
      <div className="absolute top-1/2 left-0 w-full h-0.5 bg-muted -z-10 -translate-y-1/2" />
      {steps.map((s) => {
        const isComplete = step > s.id;
        const isActive = step === s.id;
        return (
          <div key={s.id} className={`flex flex-col items-center bg-background px-2 ${isActive ? 'scale-110 transition-transform' : ''}`}>
            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all duration-300
                 ${isComplete ? "bg-success border-success text-success-foreground" : isActive ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground bg-background"}`}>
              {isComplete ? <FaCheckCircle size={18} /> : s.id}
            </div>
            <span className={`text-xs mt-1 font-medium ${isActive ? "text-foreground" : "text-muted-foreground"}`}>{s.title}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      testId="verification-modal"
      onCloseAction={onCloseAction}
      title="Verification center"
      actionLabel={step === 3 ? "Complete" : step === 4 ? undefined : step === 2 && !userState?.aadhaar_verified ? "Verify Document" : "Continue"}
      onSubmitAction={step === 4 ? undefined : handleNextClick}
      disabled={isBusy}
      isLoading={busyAction === "aadhaar" || busyAction === "bank"}
      body={
        <div className="pt-2">
          {renderStepProgress()}
          <div data-testid={`verification-step-${step}`}>
            {renderStep()}
          </div>
        </div>
      }
    />
  );
};

export default VerificationModal;
