"use server";

import { getAdminToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export async function closeAllPositions(): Promise<{
  ok: boolean;
  closed?: number;
  cancelled?: number;
  error?: string;
}> {
  const token = await getAdminToken();
  if (!token) return { ok: false, error: "Not authenticated" };

  try {
    const res = await fetch(`${BACKEND_URL}/bets/close-all-everyone`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    });

    if (res.status === 401) return { ok: false, error: "Unauthorized" };
    if (res.status === 403) return { ok: false, error: "Admin access required" };
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      return { ok: false, error: body?.message ?? "Request failed" };
    }

    const data = (await res.json()) as {
      closed?: unknown[];
      cancelled?: unknown[];
    };
    return { ok: true, closed: data.closed?.length ?? 0, cancelled: data.cancelled?.length ?? 0 };
  } catch {
    return { ok: false, error: "Cannot reach the server" };
  }
}
