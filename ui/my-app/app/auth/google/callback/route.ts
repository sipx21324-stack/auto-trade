import { NextRequest, NextResponse } from "next/server";
import { createUserSession } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

function appOrigin() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

function redirectTo(path: string) {
  return NextResponse.redirect(new URL(path, appOrigin()));
}

/**
 * Google OAuth callback must run in a Route Handler so the session cookie
 * can be written (Pages / RSC cannot call cookies().set).
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const error = sp.get("error");
  const code = sp.get("code");
  const state = sp.get("state");

  if (error) {
    return redirectTo(`/login?error=${encodeURIComponent(error)}`);
  }
  if (!code) {
    return redirectTo("/login?error=missing_code");
  }

  const redirectUri = `${appOrigin()}/auth/google/callback`;
  const returnTo = state ? decodeURIComponent(state) : "/dashboard";

  try {
    const res = await fetch(`${BACKEND_URL}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, redirectUri }),
    });

    if (!res.ok) {
      return redirectTo("/login?error=google_failed");
    }

    const data = (await res.json()) as {
      access_token?: string;
      requiresTotp?: boolean;
      pendingToken?: string;
    };

    if (data.requiresTotp && data.pendingToken) {
      const totpUrl = new URL("/auth/google/totp", appOrigin());
      totpUrl.searchParams.set("pendingToken", data.pendingToken);
      totpUrl.searchParams.set("returnTo", returnTo);
      return NextResponse.redirect(totpUrl);
    }

    if (!data.access_token) {
      return redirectTo("/login?error=no_access_token");
    }

    await createUserSession(data.access_token);
    return redirectTo(returnTo.startsWith("/") ? returnTo : "/dashboard");
  } catch {
    return redirectTo("/login?error=google_unreachable");
  }
}
