"use client";

import { HiChevronDown } from "react-icons/hi";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/Collapsible";
import Heading from "@/components/ui/Heading";

type Props = {
  question: string;
  answer: string;
  isOpen: boolean;
  onToggle: () => void;
};

const FAQItem = ({ question, answer, isOpen, onToggle }: Props) => (
  <Collapsible open={isOpen} onOpenChange={onToggle} className="flex flex-col border-b border-border last-of-type:border-none">
    <Heading
      as="h3"
      variant="h6"
      className="text-base!"
      title={
        <CollapsibleTrigger className="flex w-full items-center justify-between px-6 py-5 text-left text-base font-medium text-foreground/70 duration-200 hover:bg-muted/20 hover:text-foreground data-[state=open]:bg-muted/40 data-[state=open]:text-foreground">
          <span className="pr-4 font-bold text-foreground">{question}</span>
          <HiChevronDown aria-hidden="true" size={20} className="shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
      }
    />

    <CollapsibleContent forceMount className="data-[state=closed]:hidden">
      <div className="border-t border-border px-6 py-5 lg:px-9 lg:py-8 bg-muted/10">
        <p className="text-sm leading-relaxed text-muted-foreground">{answer}</p>
      </div>
    </CollapsibleContent>
  </Collapsible>
);

export default FAQItem;
