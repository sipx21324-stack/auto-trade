import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import SupportChatWidget from "@/components/SupportChatWidget";
import AiCopilotPanel from "@/components/AiCopilotPanel";
import { getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

type NavbarUser = {
  name: string;
  email?: string | null;
  id?: number | null;
  kycStatus?: string | null;
} | null;

async function getNavbarUser(): Promise<NavbarUser> {
  const token = await getUserToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      email?: string;
      id?: number;
      kycStatus?: string;
    };
    if (!data?.name) return null;
    return {
      name: data.name,
      email: data.email ?? null,
      id: data.id ?? null,
      kycStatus: data.kycStatus ?? null,
    };
  } catch {
    return null;
  }
}

export default async function SiteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getNavbarUser();

  return (
    <div className="flex h-dvh w-full min-w-0 flex-col">
      <Navbar user={user} />
      <div
        data-site-main="1"
        className="relative z-0 isolate min-h-0 w-full min-w-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        {children}
        <SiteFooter />
      </div>
      <SupportChatWidget loggedIn={Boolean(user)} variant="fab" />
      <AiCopilotPanel />
    </div>
  );
}
