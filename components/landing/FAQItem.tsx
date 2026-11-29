"use client";

import { HiChevronDown } from "react-icons/hi";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/Collapsible";

type Props = {
  question: string;
  answer: string;
  isOpen: boolean;
  onToggle: () => void;
};

const FAQItem = ({ question, answer, isOpen, onToggle }: Props) => (
  <Collapsible open={isOpen} onOpenChange={onToggle} className="border-b border-border last-of-type:border-none">
    <h3>
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-base font-medium text-foreground transition-colors hover:bg-muted/40">
        {question}
        <HiChevronDown aria-hidden="true" size={20} className="shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
    </h3>

    <CollapsibleContent forceMount className="data-[state=closed]:hidden">
      <p className="px-6 pb-5 text-base leading-relaxed text-foreground/80">{answer}</p>
    </CollapsibleContent>
  </Collapsible>
);

export default FAQItem;
