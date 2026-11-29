import FloatingActions from "@/components/layout/FloatingActions";
import PublicPageShell from "@/components/layout/PublicPageShell";
import { conciergeEnabled } from "@/lib/concierge/config";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <PublicPageShell>{children}</PublicPageShell>
      <FloatingActions spot={conciergeEnabled()} />
    </>
  );
}
