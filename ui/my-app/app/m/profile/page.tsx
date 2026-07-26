import { getUserToken } from "@/lib/session";
import { redirect } from "next/navigation";
import MiniProfileClient from "@/components/mini/MiniProfileClient";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function getProfile() {
  const token = await getUserToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      id: number;
      name: string;
      email: string;
      telegramId?: string | null;
      telegramUsername?: string | null;
      googleId?: string | null;
      totpEnabled?: boolean;
      kycStatus?: string;
      notifyTelegram?: boolean;
      notifyEmail?: boolean;
    };
  } catch {
    return null;
  }
}

export default async function MiniProfilePage() {
  const profile = await getProfile();
  if (!profile) redirect("/login?next=/m/profile");
  return <MiniProfileClient profile={profile} />;
}
