import { useState } from "react";

import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";

interface DraftNoticeProps {
  message: string;
  onStartOver: () => Promise<void>;
}

const DraftNotice = ({ message, onStartOver }: DraftNoticeProps) => {
  const [isConfirming, setIsConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const startOver = async () => {
    setIsDeleting(true);
    await onStartOver();
    setIsDeleting(false);
  };

  return (
    <div className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
      <p role="status" className="text-sm text-muted-foreground">{message}</p>
      <Button variant="link" size="sm" label="Start over" onClick={() => setIsConfirming(true)} className="shrink-0" />
      <Modal
        nestedModal
        isOpen={isConfirming}
        onCloseAction={() => setIsConfirming(false)}
        onSubmitAction={startOver}
        disabled={isDeleting}
        isLoading={isDeleting}
        title="Start over?"
        actionLabel="Start over"
        primaryActionVariant="destructive"
        secondaryActionLabel="Keep draft"
        secondaryActionAction={() => setIsConfirming(false)}
        customWidth="md:w-[480px]"
        customHeight="h-fit"
        testId="start-over"
        body={<p className="text-base text-foreground">This deletes everything you&apos;ve added to this draft.</p>}
      />
    </div>
  );
};

export default DraftNotice;
