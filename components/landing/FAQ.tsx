import FAQSection, { type FAQProps } from "@/components/landing/FAQSection";
import JsonLd from "@/components/seo/JsonLd";
import { faqJsonLd } from "@/lib/seo";

export default function FAQ(props: FAQProps) {
  return (
    <>
      <JsonLd id="faq-jsonld" data={faqJsonLd(props.items)} />
      <FAQSection {...props} />
    </>
  );
}
