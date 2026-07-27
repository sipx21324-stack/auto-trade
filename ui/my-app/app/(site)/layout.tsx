import Navbar from "@/components/Navbar";
import { getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

type NavbarUser = { name: string } | null;

async function getNavbarUser(): Promise<NavbarUser> {
  const token = await getUserToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { name?: string };
    return data?.name ? { name: data.name } : null;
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
    <div className="flex h-dvh w-full min-w-0 flex-col overflow-hidden">
      <Navbar user={user} />
      <div
        data-site-main="1"
        className="min-h-0 w-full min-w-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        {children}
      </div>
    </div>
  );
}
