import { redirect } from "next/navigation";
import { googleCodeAuthAction } from "@/lib/auth-oauth-actions";
import GoogleTotpClient from "./GoogleTotpClient";

export default async function GoogleCallbackPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; state?: string; error?: string }>;
}) {
  const sp = await searchParams;
  if (sp.error) redirect(`/login?error=${encodeURIComponent(sp.error)}`);
  if (!sp.code) redirect("/login?error=missing_code");

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const redirectUri = `${appUrl}/auth/google/callback`;
  const returnTo = sp.state ? decodeURIComponent(sp.state) : "/dashboard";

  const result = await googleCodeAuthAction(sp.code, redirectUri);
  if (result.ok) redirect(returnTo);
  if ("requiresTotp" in result && result.requiresTotp) {
    return (
      <GoogleTotpClient pendingToken={result.pendingToken} returnTo={returnTo} />
    );
  }
  redirect(
    `/login?error=${encodeURIComponent("error" in result ? result.error : "google_failed")}`,
  );
}
