"use server";

import { createResetToken } from "@/lib/verify-token";
import { enqueuePasswordResetEmail } from "@/lib/email-queue";

export type ForgotState = { error?: string; success?: string } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function requestPasswordReset(
  _prev: ForgotState,
  formData: FormData,
): Promise<ForgotState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!email) return { error: "Email is required." };
  if (!EMAIL_RE.test(email)) return { error: "Please enter a valid email address." };

  try {
    const token = createResetToken(email);
    await enqueuePasswordResetEmail(email, token);
  } catch (err) {
    console.error("[forgot-password] queue failed:", err);
    return { error: "Could not send the reset email. Please try again." };
  }

  return {
    success:
      "If an account exists with this email, we've sent a password reset link. Please check your inbox (and spam folder).",
  };
}
