"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { FiCreditCard, FiUser } from "react-icons/fi";
import { toast } from "sonner";

import {
  getAdminOwnerDetailAction,
  updateOwnerContactAction,
  updateOwnerPaymentDetailsAction,
} from "@/app/actions/adminOwnerActions";
import Modal from "@/components/modals/Modal";
import PaymentDetails from "@/components/profile/ManagePayments/PaymentDetails";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Skeleton from "@/components/ui/Skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { paymentFormFields } from "@/lib/payout/paymentForm";
import type { PaymentProfile } from "@/types/payment";

type OwnerDetail = NonNullable<Awaited<ReturnType<typeof getAdminOwnerDetailAction>>["data"]>;
type Contact = { name: string; phone: string; location: string };

const toPaymentProfile = (owner: OwnerDetail): PaymentProfile | null =>
  owner.paymentDetails
    ? {
        id: owner.id,
        accountHolderName: owner.paymentDetails.accountHolderName,
        bankName: owner.paymentDetails.bankName,
        accountNumber: owner.paymentDetails.accountNumberMasked,
        ifscCode: owner.paymentDetails.ifscCode,
        companyName: owner.paymentDetails.companyName,
        companyAddress: owner.paymentDetails.companyAddress,
        gstin: owner.paymentDetails.gstin,
      }
    : null;

function ContactForm({ owner, onSaved }: { owner: OwnerDetail; onSaved: () => void }) {
  const [contact, setContact] = useState<Contact>({ name: owner.name, phone: owner.phone, location: owner.location });
  const [isSaving, startSaving] = useTransition();
  const isDirty = contact.name !== owner.name || contact.phone !== owner.phone || contact.location !== owner.location;

  const save = () =>
    startSaving(async () => {
      const result = await updateOwnerContactAction({
        ownerId: owner.id,
        name: contact.name.trim(),
        phone: contact.phone,
        location: contact.location.trim(),
      });
      if (!result.success) {
        toast.error(result.error || "Contact details could not be saved");
        return;
      }
      toast.success("Contact details saved");
      onSaved();
    });

  return (
    <div className="flex flex-col gap-4">
      <Input id="ownerName" label="Name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} autoComplete="off" />
      <Input id="ownerEmail" label="Email" value={owner.email} disabled hint="Email is the owner's sign-in and can't be changed here" />
      <Input
        id="ownerPhone"
        label="Phone"
        type="tel"
        inputMode="numeric"
        customLeftContent="+91"
        maxLength={10}
        value={contact.phone}
        onChange={(e) => setContact({ ...contact, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
        hint={contact.phone !== owner.phone ? "The owner will need to verify the new number" : undefined}
      />
      <Input id="ownerLocation" label="Location" value={contact.location} onChange={(e) => setContact({ ...contact, location: e.target.value })} />
      <Button label="Save contact details" onClick={save} loading={isSaving} disabled={!isDirty || isSaving} className="sm:w-fit" />
    </div>
  );
}

export default function EditOwnerModal({ ownerId, onClose }: { ownerId: string | null; onClose: () => void }) {
  const router = useRouter();
  const [owner, setOwner] = useState<OwnerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    setOwner(null);
    setError(null);
    void getAdminOwnerDetailAction({ ownerId }).then((result) => {
      if (cancelled) return;
      if (result.success && result.data) setOwner(result.data);
      else setError(result.error || "Owner details could not be loaded");
    });
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  const refresh = () => router.refresh();

  const savePayout = async (form: FormData, isEditing?: boolean) => {
    if (!owner) return;
    const result = await updateOwnerPaymentDetailsAction({ ownerId: owner.id, fields: paymentFormFields(form, Boolean(isEditing)) });
    if (!result.success) throw new Error(result.error || "Payout details could not be saved");
    refresh();
  };

  const body = error ? (
    <p className="py-8 text-center text-sm text-danger-text">{error}</p>
  ) : !owner ? (
    <div className="flex flex-col gap-4" aria-busy="true">
      <Skeleton className="h-10 w-56 rounded-xl" />
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-1.5">
          <Skeleton className="h-5 w-20 rounded-md" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      ))}
    </div>
  ) : (
    <Tabs defaultValue="contact" className="w-full gap-5">
      <TabsList>
        <TabsTrigger value="contact" icon={FiUser}>Contact</TabsTrigger>
        <TabsTrigger value="payout" icon={FiCreditCard}>Payout</TabsTrigger>
      </TabsList>
      <TabsContent value="contact" className="w-full">
        <ContactForm key={owner.id} owner={owner} onSaved={refresh} />
      </TabsContent>
      <TabsContent value="payout" className="w-full">
        <PaymentDetails profile={{ id: owner.id }} paymentDetails={toPaymentProfile(owner)} onSave={savePayout} />
      </TabsContent>
    </Tabs>
  );

  return (
    <Modal
      isOpen={Boolean(ownerId)}
      onCloseAction={onClose}
      title={owner ? `Edit ${owner.name}` : "Edit owner"}
      customWidth="max-w-2xl"
      body={body}
    />
  );
}
