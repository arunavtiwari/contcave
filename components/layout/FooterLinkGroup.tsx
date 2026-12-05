import type { ReactNode } from "react";
import { FiChevronDown } from "react-icons/fi";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/Collapsible";

export default function FooterLinkGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Collapsible className="flex flex-col space-y-3 max-md:space-y-0 max-md:border-b max-md:border-border">
      <p className="hidden text-lg font-bold text-foreground md:block">{title}</p>
      <CollapsibleTrigger className="flex h-14 w-full items-center justify-between rounded-lg text-left text-base font-semibold text-foreground md:hidden">
        {title}
        <FiChevronDown size={20} aria-hidden className="text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent forceMount className="flex flex-col space-y-3 max-md:space-y-0 max-md:pb-3 max-md:data-[state=closed]:hidden max-md:*:flex max-md:*:min-h-11 max-md:*:items-center max-md:*:text-base">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
