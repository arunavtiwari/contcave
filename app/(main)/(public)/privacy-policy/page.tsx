import type { Metadata } from "next";

import LegalLayout, { LegalClause, LegalSection } from "@/components/legal/LegalLayout";
import { socialMetadata } from "@/lib/seo";

const DESCRIPTION =
  "Learn how ContCave handles your personal information, data security, and privacy across our platform and services." as const;

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: DESCRIPTION,
  alternates: { canonical: "/privacy-policy" },
  ...socialMetadata({ title: "Privacy Policy", description: DESCRIPTION, path: "/privacy-policy", article: {} }),
};

const PrivacyPolicy = () => {
  return (
<LegalLayout
  eyebrow="Privacy"
  title="Privacy policy"
  summary="What we collect, why, and how we keep it safe."
  dates={["Last updated 22 December 2026"]}
>

            {/* Preamble */}
            <div className="space-y-3 rounded-2xl bg-muted/60 p-6">
              <p className="text-muted-foreground text-sm leading-relaxed">
                This Privacy Policy applies to <strong>ContCave</strong>, a platform operated by <strong>Arkanet Ventures LLP</strong>. We are committed to protecting your personal information and your right to privacy.
              </p>
            </div>

            {/* 1. Information We Collect */}
            <LegalSection number={1} title="Information we collect" />
            <div className="space-y-2">
              <LegalClause>
                We collect personal information that you voluntarily provide to us when you register on the platform, express an interest in obtaining information about us or our products and services, when you participate in activities on the platform, or otherwise when you contact us.
              </LegalClause>
              <ul className="pl-6 space-y-1 list-disc text-muted-foreground text-sm">
                <li>Your name, email address, phone number, and booking and billing details, including your GSTIN if you give one.</li>
                <li>For hosts, Aadhaar verification, bank account, PAN, and GSTIN details, and your signature on the host agreement.</li>
                <li>Messages you send in booking chat, AI search, and Spot.</li>
              </ul>
            </div>

            {/* 2. How We Use Information */}
            <LegalSection number={2} title="How we use your information" />
            <div className="space-y-2">
              <LegalClause>
                We use personal information collected via our platform for a variety of business purposes:
              </LegalClause>
              <ul className="pl-6 space-y-1 list-disc text-muted-foreground text-sm">
                <li>To facilitate account creation and logon process.</li>
                <li>To send administrative information to you.</li>
                <li>To fulfill and manage your bookings.</li>
                <li>To protect our platform and services.</li>
              </ul>
            </div>

            {/* 3. Sharing Information */}
            <LegalSection number={3} title="Sharing your information" />
            <div className="space-y-2">
              <LegalClause>
                We only share information with your consent, to comply with laws, to provide you with services, to protect your rights, or to fulfill business obligations.
              </LegalClause>
              <ul className="pl-6 space-y-1 list-disc text-muted-foreground text-sm">
                <li>Once a booking is confirmed, the host and the customer can contact each other about it.</li>
                <li>Cashfree processes payments, payouts, and identity and bank checks.</li>
                <li>MailerSend and WhatsApp deliver our messages, and Ably runs booking chat.</li>
                <li>Vercel and Cloudflare host the platform and its files.</li>
                <li>Google provides sign-in, maps, calendar sync, analytics, and advertising, and Meta provides advertising.</li>
                <li>Anthropic processes what you type in AI search and Spot.</li>
              </ul>
            </div>

            {/* 4. Cookie Policy */}
            <LegalSection number={4} title="Cookie policy" />
            <div className="space-y-2">
              <LegalClause>
                We may use cookies and similar tracking technologies to access or store information. We use them for analytics and advertising unless you turn them off. You can change your choice at any time from &quot;Cookie settings&quot; at the bottom of the site.
              </LegalClause>
            </div>

            {/* 5. Data Security */}
            <LegalSection number={5} title="Data security" />
            <div className="space-y-2">
              <LegalClause>
                We aim to protect your personal information through a system of organizational and technical security measures. However, no electronic transmission over the internet or information storage technology can be guaranteed to be 100% secure.
              </LegalClause>
            </div>

            {/* 6. Information About Third-Party Studios */}
            <LegalSection number={6} title="Information about third-party studios" />
            <div className="space-y-2">
              <LegalClause>
                ContCave may collect and publish publicly available information about studios that have not registered with our platform, for the purpose of enabling brand discovery. This information is sourced from public directories, Google Maps, studio websites, and social media profiles.
              </LegalClause>
              <LegalClause>
                Studio owners who wish to exercise their right to remove or correct their studio&apos;s information may contact us at <strong>info@contcave.com</strong>. We will action such requests within a reasonable timeframe.
              </LegalClause>
            </div>

            {/* 7. Contact Us */}
            <LegalSection number={7} title="Contact us" />
            <div className="space-y-2">
              <LegalClause>
                If you have questions or comments about this policy, you may email us at:
              </LegalClause>
              <div className="bg-muted rounded-lg p-4 text-sm text-foreground space-y-1 border border-border">
                <p><strong>Email:</strong> <a href="mailto:info@contcave.com" className="text-foreground hover:underline">info@contcave.com</a></p>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-border pt-4 mt-6">
              <p className="text-xs text-muted-foreground text-center">
                Your privacy is important to us. These policies describe how your data is handled.
              </p>
            </div>
</LegalLayout>
  );
};

export default PrivacyPolicy;
