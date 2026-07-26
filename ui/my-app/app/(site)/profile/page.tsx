import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import ProfileClient from "./ProfileClient";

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
      role?: { name: string; slug: string } | null;
      totpEnabled?: boolean;
      kycStatus?: string;
      notifyTelegram?: boolean;
      notifyEmail?: boolean;
      telegramId?: string | null;
      googleId?: string | null;
    };
  } catch {
    return null;
  }
}

export default async function ProfilePage() {
  const profile = await getProfile();
  if (!profile) redirect("/login");

  const accounts = await getUserAccounts();

  return <ProfileClient profile={profile} accounts={accounts} />;
}
