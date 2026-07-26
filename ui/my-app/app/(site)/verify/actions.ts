"use server";

import { verifyToken } from "@/lib/verify-token";
import { completeRegistration } from "@/lib/complete-registration";
import { redirect } from "next/navigation";

export type VerifyResult =
  | { ok: true }
  | { ok: false; error: string };

export async function verifyEmail(token: string): Promise<VerifyResult> {
  if (!token) {
    return { ok: false, error: "No verification token provided." };
  }

  const payload = verifyToken(token);
  if (!payload) {
    return {
      ok: false,
      error: "This verification link is invalid or has expired. Please register again.",
    };
  }

  const result = await completeRegistration(payload);
  if (!result.ok) return result;

  redirect("/dashboard");
}