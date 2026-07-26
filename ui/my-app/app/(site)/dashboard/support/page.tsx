import { getUserToken } from "@/lib/session";
import SupportChatWidget from "@/components/SupportChatWidget";

async function isLoggedIn() {
  return Boolean(await getUserToken());
}

export default async function DashboardSupportPage() {
  const loggedIn = await isLoggedIn();
  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <h1 className="shrink-0 border-b border-border-subtle px-4 py-3 text-lg font-semibold lg:hidden">
        Support
      </h1>
      <div className="min-h-0 flex-1 overflow-hidden">
        <SupportChatWidget loggedIn={loggedIn} variant="page" />
      </div>
    </main>
  );
}
