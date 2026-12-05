import type { ReactNode } from "react";

import Container from "@/components/layout/Container";
import PageBanner from "@/components/ui/PageBanner";

export const LEGAL_BODY = "text-muted-foreground text-base leading-relaxed md:text-sm";
export const LEGAL_LIST = "pl-6 space-y-1 text-muted-foreground text-base md:text-sm";
export const LEGAL_CARD = "bg-muted rounded-2xl p-4 text-base text-foreground space-y-1 border border-border md:rounded-lg md:text-sm";
export const LEGAL_META = "text-sm text-muted-foreground md:text-xs";

export function SectionTitle({ number, title }: { number: number; title: string }) {
  return (
    <h3 className="text-xl font-semibold text-foreground pt-4">
      {number}. {title}
    </h3>
  );
}

export function Clause({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p className={LEGAL_BODY}>
      {id && <span className="font-medium text-foreground">{id}</span>} {children}
    </p>
  );
}

export function LegalUpdated({ date }: { date: string }) {
  return (
    <div className={`flex items-center gap-2 ${LEGAL_META}`}>
      <span>Last updated: {date}</span>
    </div>
  );
}

export function LegalFootnote({ children }: { children: ReactNode }) {
  return (
    <div className="border-t border-border pt-4 mt-6">
      <p className={`${LEGAL_META} text-center`}>{children}</p>
    </div>
  );
}

export default function LegalDocument({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main>
      <PageBanner title={title} />

      <Container>
        <div className="max-w-3xl mx-auto py-8 md:py-10">
          <div className="bg-background space-y-5 md:rounded-2xl md:border md:border-border md:p-8">
            {children}
          </div>
        </div>
      </Container>
    </main>
  );
}
