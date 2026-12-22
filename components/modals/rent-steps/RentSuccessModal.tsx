"use client";

import { useRouter } from "next/navigation";

import Modal from "@/components/modals/Modal";

interface RentSuccessModalProps {
  isOpen: boolean;
  onCloseAction: () => void;
  needsVerification: boolean;
  isCurated: boolean;
}

const RentSuccessModal = ({ isOpen, onCloseAction, needsVerification, isCurated }: RentSuccessModalProps) => {
  const router = useRouter();

  return (
    <Modal
      isOpen={isOpen}
      testId="rent-modal-success"
      onCloseAction={onCloseAction}
      onSubmitAction={() => {
        onCloseAction();
        router.push("/dashboard/profile");
      }}
      title={needsVerification ? "Details submitted successfully 🎉" : isCurated ? "Curated space submitted 🎉" : "Listing submitted 🎉"}
      customHeight="h-auto"
      actionLabel={needsVerification ? "Verify your profile" : undefined}
      secondaryActionLabel={needsVerification ? "Later" : undefined}
      secondaryActionAction={needsVerification ? onCloseAction : undefined}
      body={
        needsVerification ? (
          <div className="flex flex-col gap-3 text-muted-foreground text-center">
            <p>Your listing details have been submitted successfully.</p>
            <p>To make your listing live, kindly verify your profile.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-muted-foreground text-center">
            <p>{isCurated ? "Thank you for submitting your curated space!" : "Thank you for submitting your studio!"}</p>
            <p>Our team will review and verify your listing shortly.</p>
            <p>We&apos;ll notify you once it&apos;s live on ContCave.</p>
          </div>
        )
      }
    />
  );
};

export default RentSuccessModal;
