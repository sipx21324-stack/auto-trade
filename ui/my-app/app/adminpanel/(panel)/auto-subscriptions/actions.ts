"use server";

import {
  getAdminAutoSubscriptions,
  type AutoSubscriptionView,
} from "@/lib/dal";
import { getAdminToken } from "@/lib/session";

export type AutoSubRow = AutoSubscriptionView;

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

export async function fetchAutoSubscriptions(): Promise<{
  data: AutoSubRow[];
  error?: string;
}> {
  try {
    // Real accounts only — demo paper auto-subs stay off this report.
    const data = await getAdminAutoSubscriptions("real");
    return { data };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch auto subscriptions.";
    return { data: [], error: message };
  }
}

async function adminFetch(path: string, init?: RequestInit) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };

  try {
    const res = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (res.status === 401) return { ok: false as const, error: "Unauthorized" };
    if (res.status === 403)
      return { ok: false as const, error: "Admin access required" };
    if (!res.ok) {
      const msg =
        body?.message ??
        body?.error ??
        (Array.isArray(body?.message) ? body.message.join(", ") : null) ??
        `Request failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data: body };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

/** Admin: Start Auto (or update risk%) for a real/demo account as the owner. */
export async function adminStartAuto(input: {
  accountId: number;
  resolution: string;
  riskPercent: number;
}): Promise<{ ok: boolean; error?: string; message?: string }> {
  const risk = Number(input.riskPercent);
  if (!(risk > 0) || risk > 10) {
    return { ok: false, error: "Risk percent must be between 0.1 and 10" };
  }
  const res = await adminFetch("/auto-subscriptions/admin/start", {
    method: "POST",
    body: JSON.stringify({
      accountId: input.accountId,
      resolution: String(input.resolution),
      riskPercent: risk,
    }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  const message =
    typeof res.data?.message === "string" ? res.data.message : undefined;
  return { ok: true, message };
}

/** Admin: Pause Start Auto for a subscription. */
export async function adminStopAuto(input: {
  subscriptionId: number;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await adminFetch("/auto-subscriptions/admin/stop", {
    method: "POST",
    body: JSON.stringify({
      subscriptionId: input.subscriptionId,
    }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true };
}
