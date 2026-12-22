"use client";

import { useState } from "react";

import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import SafeHtml from "@/components/ui/SafeHtml";

export default function HostTerms({ html: termsHtml }: { html: string }) {
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <Heading as="h2" title="Terms & conditions by host" variant="h5" />
      <div className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
        <SafeHtml html={termsHtml} />
      </div>
      <Button variant="link" size="sm" onClick={() => setIsTermsModalOpen(true)} label="Show all host rules" />

      <Modal
        isOpen={isTermsModalOpen}
        onCloseAction={() => setIsTermsModalOpen(false)}
        title="Terms & conditions by host"
        body={
          <div className="max-h-[60vh] overflow-y-auto pr-2 text-sm leading-relaxed text-foreground space-y-3">
            <SafeHtml html={termsHtml} />
          </div>
        }
        customWidth="max-w-2xl"
      />
    </div>
  );
}
