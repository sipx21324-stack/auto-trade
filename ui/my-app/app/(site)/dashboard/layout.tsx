import DashboardMobileNav from "@/components/dashboard/DashboardMobileNav";
import HideSiteNavOnMobile from "@/components/dashboard/HideSiteNavOnMobile";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
      <HideSiteNavOnMobile />
      <div className="min-h-0 w-full min-w-0 flex-1 overflow-hidden">
        {children}
      </div>
      <DashboardMobileNav />
    </div>
  );
}
