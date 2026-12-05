export default function PageOffset({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen pt-(--nav-h)">{children}</div>;
}
