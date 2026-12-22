import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert";

/** Tells staff before they refund that the invoice is too old for a GST credit note (CGST Act section 34(2)). */
export default function CreditNoteLimitAlert() {
  return (
    <Alert variant="warning" role="note">
      <AlertTitle>This invoice is past the GST credit note deadline</AlertTitle>
      <AlertDescription>
        <p>The deadline is 30 November after the invoice&apos;s financial year, or the annual return if it was filed earlier. The credit note won&apos;t reduce the GST already paid.</p>
      </AlertDescription>
    </Alert>
  );
}
