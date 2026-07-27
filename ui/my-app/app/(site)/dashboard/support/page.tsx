import { getUserToken } from "@/lib/session";
import SupportChatWidget from "@/components/SupportChatWidget";
import MobileAppScaffold from "@/components/dashboard/MobileAppScaffold";

async function isLoggedIn() {
  return Boolean(await getUserToken());
}

export default async function DashboardSupportPage() {
  const loggedIn = await isLoggedIn();
  return (
    <MobileAppScaffold
      titleKey="dashNav.support"
      loggedIn={loggedIn}
      scroll={false}
      padded={false}
    >
      <SupportChatWidget loggedIn={loggedIn} variant="page" />
    </MobileAppScaffold>
  );
}
