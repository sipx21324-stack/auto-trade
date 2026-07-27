import AIChatSidebar from "@/components/AIChatSidebar";
import MobileAppScaffold from "@/components/dashboard/MobileAppScaffold";

export default function DashboardAiPage() {
  return (
    <MobileAppScaffold titleKey="dashNav.ai" scroll={false} padded={false}>
      <AIChatSidebar embedded />
    </MobileAppScaffold>
  );
}
