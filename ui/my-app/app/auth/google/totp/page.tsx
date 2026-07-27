import { redirect } from "next/navigation";
import GoogleTotpClient from "../callback/GoogleTotpClient";

export default async function GoogleTotpPage({
  searchParams,
}: {
  searchParams: Promise<{ pendingToken?: string; returnTo?: string }>;
}) {
  const sp = await searchParams;
  if (!sp.pendingToken) redirect("/login?error=missing_totp_session");

  return (
    <GoogleTotpClient
      pendingToken={sp.pendingToken}
      returnTo={sp.returnTo?.startsWith("/") ? sp.returnTo : "/dashboard"}
    />
  );
}
