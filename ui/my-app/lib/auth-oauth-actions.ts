"use server";

import { redirect } from "next/navigation";
import { createUserSession, getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

export type OAuthResult =
  | { ok: true }
  | { ok: false; error: string }
  | { ok: false; requiresTotp: true; pendingToken: string };

async function persistToken(data: {
  access_token?: string;
  requiresTotp?: boolean;
  pendingToken?: string;
}): Promise<OAuthResult> {
  if (data.requiresTotp && data.pendingToken) {
    return { ok: false, requiresTotp: true, pendingToken: data.pendingToken };
  }
  if (!data.access_token) {
    return { ok: false, error: "No access token" };
  }
  await createUserSession(data.access_token);
  return { ok: true };
}

export async function telegramAuthAction(
  initData: string,
  totpCode?: string,
): Promise<OAuthResult> {
  if (!initData) return { ok: false, error: "Missing Telegram initData" };
  try {
    const res = await fetch(`${BACKEND_URL}/auth/telegram`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData, totpCode }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: (body as { message?: string }).message ?? "Telegram login failed",
      };
    }
    return persistToken(await res.json());
  } catch {
    return { ok: false, error: "Cannot reach server" };
  }
}

export async function telegramLinkAction(initData: string): Promise<OAuthResult> {
  const token = await getUserToken();
  if (!token) return { ok: false, error: "Not signed in" };
  try {
    const res = await fetch(`${BACKEND_URL}/auth/link/telegram`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ initData }),
    });
    if (!res.ok) {
      return { ok: false, error: "Failed to link Telegram" };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Cannot reach server" };
  }
}

export async function googleCodeAuthAction(
  code: string,
  redirectUri: string,
  totpCode?: string,
): Promise<OAuthResult> {
  try {
    const res = await fetch(`${BACKEND_URL}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, redirectUri, totpCode }),
    });
    if (!res.ok) {
      return { ok: false, error: "Google login failed" };
    }
    return persistToken(await res.json());
  } catch {
    return { ok: false, error: "Cannot reach server" };
  }
}

export async function completeTotpAction(
  pendingToken: string,
  code: string,
): Promise<OAuthResult> {
  try {
    const res = await fetch(`${BACKEND_URL}/auth/login/totp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pendingToken, code }),
    });
    if (!res.ok) return { ok: false, error: "Invalid authenticator code" };
    return persistToken(await res.json());
  } catch {
    return { ok: false, error: "Cannot reach server" };
  }
}

export async function passwordLoginAction(
  email: string,
  password: string,
  totpCode?: string,
): Promise<OAuthResult> {
  try {
    const res = await fetch(`${BACKEND_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, totpCode }),
    });
    if (!res.ok) return { ok: false, error: "Invalid email or password" };
    return persistToken(await res.json());
  } catch {
    return { ok: false, error: "Cannot reach server" };
  }
}

/** Start Google OAuth — redirects browser to Google. */
export async function startGoogleOAuth(returnTo = "/dashboard") {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const redirectUri = `${appUrl}/auth/google/callback`;
  const state = encodeURIComponent(returnTo);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId) {
    redirect(`/login?error=google_not_configured`);
  }
  const params = new URLSearchParams({
    client_id: clientId!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
  });
  redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}
