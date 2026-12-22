"use client";

import React from "react";

import SpaceVerification, { VerificationPayload } from "@/components/inputs/SpaceVerification";
import Heading from "@/components/ui/Heading";

import StepError from "./StepError";

interface VerificationStepProps {
  verifications: VerificationPayload;
  verificationError: string;
  handleVerificationChange: (v: VerificationPayload) => void;
}

const VerificationStep: React.FC<VerificationStepProps> = ({
  verifications,
  verificationError,
  handleVerificationChange,
}) => {
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Verify your space" subtitle="Upload documents to verify your space ownership" variant="h5" />
      <SpaceVerification
        onVerification={handleVerificationChange}
        initialDocuments={verifications?.documents || []}
      />
      <StepError message={verificationError} />
    </div>
  );
};

export default VerificationStep;
