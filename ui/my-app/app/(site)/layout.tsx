import Navbar from "@/components/Navbar";

export default function SiteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Navbar />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
