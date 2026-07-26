import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import MiniHomeClient from "@/components/mini/MiniHomeClient";
import Link from "next/link";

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
      kycStatus?: string;
      totpEnabled?: boolean;
      telegramId?: string | null;
    };
  } catch {
    return null;
  }
}

export default async function MiniHomePage() {
  const profile = await getProfile();
  if (!profile) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 px-6 py-20 text-center">
        <p className="text-lg font-semibold">Welcome to CELORAX</p>
        <p className="text-sm text-white/50">
          Open from Telegram or sign in to see your balance.
        </p>
        <Link
          href="/login?next=/m"
          className="rounded-xl bg-[#3dd68c] px-5 py-2.5 text-sm font-bold text-[#0b0d12]"
        >
          Sign in
        </Link>
      </div>
    );
  }

  const accounts = (await getUserAccounts()).filter(
    (a) => a.userId === profile.id,
  );

  return <MiniHomeClient profile={profile} accounts={accounts} />;
}
