"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { FiCalendar, FiCreditCard, FiUser } from "react-icons/fi";
import { toast } from "sonner";

import {
  getAdminOwnerDetailAction,
  updateOwnerContactAction,
  updateOwnerPaymentDetailsAction,
} from "@/app/actions/adminOwnerActions";
import AnnualReturnsForm from "@/components/admin/AnnualReturnsForm";
import type { AdminOwnerDetail as OwnerDetail } from "@/components/admin/owners/useOwnerDetail";
import CitySelect from "@/components/inputs/CitySelect";
import Modal from "@/components/modals/Modal";
import PaymentDetails from "@/components/profile/ManagePayments/PaymentDetails";
import { FORM_LABEL_WIDTH, FormActions, FormSection } from "@/components/ui/FormSection";
import Input from "@/components/ui/Input";
import Skeleton from "@/components/ui/Skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { paymentFormFields, TURNOVER_ABOVE_5CR_FIELD } from "@/lib/payout/paymentForm";
import type { PaymentProfile } from "@/types/payment";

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
        pan: owner.paymentDetails.pan,
        turnoverAbove5Cr: owner.paymentDetails.turnoverAbove5Cr,
      }
    : null;

function ContactForm({ owner, onSaved }: { owner: OwnerDetail; onSaved: () => void }) {
  const [saved, setSaved] = useState<Contact>({ name: owner.name, phone: owner.phone, location: owner.location });
  const [contact, setContact] = useState<Contact>(saved);
  const [isSaving, startSaving] = useTransition();
  const next: Contact = { name: contact.name.trim(), phone: contact.phone, location: contact.location.trim() };
  const changes = Object.fromEntries(
    (Object.keys(next) as (keyof Contact)[]).filter((key) => next[key] !== saved[key]).map((key) => [key, next[key]])
  ) as Partial<Contact>;
  const isDirty = Object.keys(changes).length > 0;
  const fieldProps = { variant: "horizontal" as const, labelWidth: FORM_LABEL_WIDTH, size: "md" as const, disabled: isSaving };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    startSaving(async () => {
      const result = await updateOwnerContactAction({ ownerId: owner.id, ...changes });
      if (!result.success) {
        toast.error(result.error || "Contact details could not be saved");
        return;
      }
      setSaved(next);
      setContact(next);
      toast.success("Contact details saved");
      onSaved();
    });
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <FormSection title="Contact information" subtitle="How guests and the ContCave team reach this owner.">
        <Input
          {...fieldProps}
          id="ownerName"
          label="Name"
          placeholder="e.g. Priya Sharma"
          autoComplete="off"
          value={contact.name}
          onChange={(e) => setContact({ ...contact, name: e.target.value })}
        />
        <Input
          {...fieldProps}
          id="ownerEmail"
          label="Email"
          value={owner.email}
          disabled
          hint="The owner signs in with this email, so it can't be changed here"
        />
        <Input
          {...fieldProps}
          id="ownerPhone"
          label="Phone"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          customLeftContent="+91"
          placeholder="10-digit mobile number"
          maxLength={10}
          value={contact.phone}
          onChange={(e) => setContact({ ...contact, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
          hint={contact.phone !== saved.phone ? "The owner will need to verify the new number" : undefined}
        />
        <CitySelect
          label="Location"
          variant="horizontal"
          labelWidth={FORM_LABEL_WIDTH}
          size="md"
          locationValue={contact.location}
          onChange={(city) => setContact({ ...contact, location: city.label })}
        />
      </FormSection>
      <FormActions isDirty={isDirty} isSaving={isSaving} onDiscard={() => setContact(saved)} />
    </form>
  );
}

const FormSkeleton = () => (
  <div className="flex flex-col gap-5" aria-busy="true">
    <Skeleton className="h-10 w-48 rounded-xl" />
    <div className="flex flex-col gap-1.5">
      <Skeleton className="h-6 w-48 rounded-lg" />
      <Skeleton className="h-4 w-64 rounded-md" />
    </div>
    <div className="space-y-4 rounded-xl border border-border p-6">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-10">
          <Skeleton className={`h-4 w-24 rounded-md ${FORM_LABEL_WIDTH}`} />
          <Skeleton className="h-11 w-full flex-1 rounded-xl" />
        </div>
      ))}
    </div>
  </div>
);

export default function EditOwnerModal({ ownerId, onClose }: { ownerId: string | null; onClose: () => void }) {
  const router = useRouter();
  const [owner, setOwner] = useState<OwnerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    setOwner(null);
    setError(null);
    void getAdminOwnerDetailAction({ ownerId })
      .catch(() => null)
      .then((result) => {
        if (cancelled) return;
        if (result?.success && result.data) setOwner(result.data);
        else setError(result?.error || "Owner details could not be loaded");
      });
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  const openOwnerId = useRef(ownerId);
  useEffect(() => {
    openOwnerId.current = ownerId;
  }, [ownerId]);

  const refresh = async () => {
    router.refresh();
    if (!ownerId) return;
    const result = await getAdminOwnerDetailAction({ ownerId }).catch(() => null);
    if (result?.success && result.data && openOwnerId.current === ownerId) setOwner(result.data);
  };
  const paymentProfile = useMemo(() => (owner ? toPaymentProfile(owner) : null), [owner]);

  const savePayout = async (form: FormData, isUpdate: boolean) => {
    if (!owner) return;
    const turnoverAbove5Cr = form.get(TURNOVER_ABOVE_5CR_FIELD) === "true";
    form.delete(TURNOVER_ABOVE_5CR_FIELD);
    const result = await updateOwnerPaymentDetailsAction({
      ownerId: owner.id,
      fields: paymentFormFields(form, isUpdate),
      turnoverAbove5Cr,
    });
    if (!result.success) throw new Error(result.error || "Payout details could not be saved");
    await refresh();
  };

  const body = error ? (
    <p className="py-8 text-center text-sm text-danger-text">{error}</p>
  ) : !owner ? (
    <FormSkeleton />
  ) : (
    <Tabs defaultValue="contact" className="w-full gap-5">
      <TabsList>
        <TabsTrigger value="contact" icon={FiUser}>Contact</TabsTrigger>
        <TabsTrigger value="payout" icon={FiCreditCard}>Payout</TabsTrigger>
        {owner.paymentDetails?.gstin ? <TabsTrigger value="annualReturns" icon={FiCalendar}>Annual returns</TabsTrigger> : null}
      </TabsList>
      <TabsContent value="contact" className="w-full">
        <ContactForm key={owner.id} owner={owner} onSaved={() => void refresh()} />
      </TabsContent>
      <TabsContent value="payout" className="w-full">
        <PaymentDetails paymentDetails={paymentProfile} onSave={savePayout} showTurnoverSwitch />
      </TabsContent>
      {owner.paymentDetails?.gstin ? (
        <TabsContent value="annualReturns" className="w-full">
          <AnnualReturnsForm ownerId={owner.id} />
        </TabsContent>
      ) : null}
    </Tabs>
  );

  return (
    <Modal
      isOpen={Boolean(ownerId)}
      onCloseAction={onClose}
      title={owner ? `Edit ${owner.name}` : "Edit owner"}
      customWidth="max-w-3xl"
      body={body}
    />
  );
}
