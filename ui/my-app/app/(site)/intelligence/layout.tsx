import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function requireUser() {
  const token = await getUserToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as { id: number; name?: string };
  } catch {
    return null;
  }
}

export default async function IntelligenceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  if (!user) redirect("/login?next=/intelligence");
  return (
    <main className="flex min-h-0 w-full flex-1 flex-col bg-[#09090b]">
      {children}
    </main>
  );
}
