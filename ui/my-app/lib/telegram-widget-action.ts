"use server";

import { createUserSession } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

export type WidgetAuthResult =
  | { ok: true }
  | { ok: false; error: string }
  | { ok: false; requiresTotp: true; pendingToken: string };

export async function telegramWidgetAuthAction(user: {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}): Promise<WidgetAuthResult> {
  try {
    const res = await fetch(`${BACKEND_URL}/auth/telegram`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(user),
    });
    if (!res.ok) {
      return { ok: false, error: "Telegram login failed" };
    }
    const data = (await res.json()) as {
      access_token?: string;
      requiresTotp?: boolean;
      pendingToken?: string;
    };
    if (data.requiresTotp && data.pendingToken) {
      return {
        ok: false,
        requiresTotp: true,
        pendingToken: data.pendingToken,
      };
    }
    if (!data.access_token) return { ok: false, error: "No access token" };
    await createUserSession(data.access_token);
    return { ok: true };
  } catch {
    return { ok: false, error: "Cannot reach server" };
  }
}
