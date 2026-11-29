import FloatingActions from "@/components/layout/FloatingActions";
import PublicPageShell from "@/components/layout/PublicPageShell";
import { spotEnabled } from "@/lib/spot/config";

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <PublicPageShell>{children}</PublicPageShell>
      <FloatingActions spot={await spotEnabled()} />
    </>
  );
}
