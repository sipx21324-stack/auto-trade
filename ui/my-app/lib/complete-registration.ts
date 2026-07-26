import "server-only";
import { createUserSession } from "@/lib/session";
import type { VerifyPayload } from "@/lib/verify-token";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type CompleteResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Registers the user in the backend using the verified payload and opens a
 * session. Shared by the email-link path and the 6-digit code path so both
 * behave identically.  Caller is responsible for `redirect("/dashboard")` on success.
 */
export async function completeRegistration(
  payload: VerifyPayload,
): Promise<CompleteResult> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: payload.name,
        email: payload.email,
        password: payload.password,
      }),
    });
  } catch {
    return { ok: false, error: "Cannot reach the server. Please try again later." };
  }

  if (res.status === 409) {
    return {
      ok: false,
      error: "An account with this email already exists. Try signing in.",
    };
  }
  if (!res.ok) {
    return { ok: false, error: "Registration failed. Please try again." };
  }

  const data = (await res.json()) as { access_token: string };
  await createUserSession(data.access_token);
  return { ok: true };
}