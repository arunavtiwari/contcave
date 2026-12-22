import type { Metadata } from "next";

import LegalLayout, { LegalClause, LegalSection } from "@/components/legal/LegalLayout";
import EmailShield from "@/components/ui/EmailShield";
import { CANCELLATION_FEE_PERCENT } from "@/constants/cancellation";
import { socialMetadata } from "@/lib/seo";

const DESCRIPTION =
  "Understand ContCave's cancellation windows, refund rules, and how to manage changes to your booking with confidence." as const;

export const metadata: Metadata = {
  title: "Cancellation Policy",
  description: DESCRIPTION,
  alternates: { canonical: "/cancellation" },
  ...socialMetadata({ title: "Cancellation Policy", description: DESCRIPTION, path: "/cancellation", article: {} }),
};

const CancellationPolicy = () => {
  return (
    <LegalLayout
      eyebrow="Cancellations"
      title="Cancellation policy"
      summary="When you can cancel, what you get back, and how refunds reach you."
      dates={["Last updated 22 December 2026"]}
    >
      <div className="space-y-3 rounded-2xl bg-muted/60 p-6">
        <p className="text-muted-foreground text-sm leading-relaxed">
          We understand that plans can change. To ensure transparency and fairness, we have outlined our cancellation policy below. Please read carefully to understand how cancellations are managed on our platform.
        </p>
      </div>

      <LegalSection number={1} title="Cancellation timeframes" />
      <div className="space-y-2">
        <ul className="pl-6 space-y-1 list-disc text-muted-foreground text-sm">
          <li>
            <strong className="text-foreground">Full refund less the cancellation fee</strong> — Cancellations made within 24 hours of your booking being confirmed, if it starts at least 48 hours later.
          </li>
          <li>
            <strong className="text-foreground">Full refund less the cancellation fee</strong> — Cancellations made at least 72 hours before the scheduled booking.
          </li>
          <li>
            <strong className="text-foreground">Partial refund (50%)</strong> — Cancellations made between 24 and 72 hours before the scheduled booking.
          </li>
          <li>
            <strong className="text-foreground">No refund (0%)</strong> — Cancellations made within 24 hours of the scheduled booking, and no-shows.
          </li>
        </ul>
        <LegalClause>
          The cancellation fee is {CANCELLATION_FEE_PERCENT}% of the amount you paid, GST included. It applies only when you cancel a confirmed booking and would otherwise get a full refund. You see it before you pay and again before you cancel, and you receive a tax invoice for it.
        </LegalClause>
        <LegalClause>
          You always get a full refund with no cancellation fee if the host cancels, declines your request or doesn&apos;t reply in time, or if you withdraw a request before it is approved.
        </LegalClause>
      </div>

      <LegalSection number={2} title="Special considerations" />
      <div className="space-y-2">
        <LegalClause>
          In exceptional circumstances such as emergencies or unforeseen events, we may evaluate refund requests on a case-by-case basis. Documentation may be required for such requests.
        </LegalClause>
      </div>

      <LegalSection number={3} title="How to cancel a booking" />
      <div className="space-y-2">
        <ol className="pl-6 space-y-1 list-decimal text-muted-foreground text-sm">
          <li>Log in to your account on our platform.</li>
          <li>Navigate to &quot;My bookings&quot; in your dashboard.</li>
          <li>Select the booking you wish to cancel.</li>
          <li>Click the &quot;Cancel booking&quot; button and follow the prompts.</li>
          <li>You will receive an email confirmation once the cancellation is processed.</li>
        </ol>
      </div>

      <LegalSection number={4} title="Refund process" />
      <div className="space-y-2">
        <LegalClause>
          Refunds, if applicable, will be processed back to the original payment method within <strong>5–7 business days</strong>. Please note that additional processing time may be required depending on your bank or payment provider.
        </LegalClause>
        <LegalClause>
          Refunds are worked out on the full amount you paid, including GST. Nothing is deducted from a refund except the cancellation fee above.
        </LegalClause>
      </div>

      <LegalSection number={5} title="Contact us" />
      <div className="space-y-2">
        <LegalClause>
          If you have questions or concerns about cancellations or refunds, please contact our support team at:
        </LegalClause>
        <div className="bg-muted rounded-lg p-4 text-sm text-foreground space-y-1 border border-border">
          <p><strong>Email:</strong> <EmailShield email="info@contcave.com" className="text-foreground hover:underline" /></p>
        </div>
      </div>

      <div className="border-t border-border pt-4 mt-6">
        <p className="text-xs text-muted-foreground text-center">
          Cancellation and refund policies are designed to be fair to both Hosts and Clients.
        </p>
      </div>
    </LegalLayout>
  );
};

export default CancellationPolicy;
