import type { ReactNode } from "react";
import type { IconType } from "react-icons";

type Props = { icon: IconType; title: string; subtitle: string; children: ReactNode };

export default function FormCard({ icon: Icon, title, subtitle, children }: Props) {
  return (
    <section className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon size={15} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
