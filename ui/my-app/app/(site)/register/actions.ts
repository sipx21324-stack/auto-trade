"use server";

import { createVerifyToken, generateSixDigitCode, verifyToken } from "@/lib/verify-token";
import { storeCode } from "@/lib/verify-store";
import { sendVerificationEmail } from "@/lib/send-email";
import { completeRegistration } from "@/lib/complete-registration";
import { redirect } from "next/navigation";

export type RegisterState =
  | { error?: string; success?: string; email?: string }
  | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function requestVerification(
  _prev: RegisterState,
  formData: FormData,
): Promise<RegisterState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  // --- validation ---
  if (!name || !email || !password) {
    return { error: "All fields are required." };
  }
  if (!EMAIL_RE.test(email)) {
    return { error: "Please enter a valid email address." };
  }
  if (password.length < 6) {
    return { error: "Password must be at least 6 characters." };
  }

  // --- create token + code, send email ---
  try {
    const token = createVerifyToken({ name, email, password });
    const code = generateSixDigitCode();
    storeCode(code, token);
    await sendVerificationEmail(email, name, token, code);
  } catch (err) {
    console.error("[register] email send failed:", err);
    return {
      error:
        "Could not send verification email. Please check your email address and try again.",
    };
  }

  return {
    success:
      "We sent a 6-digit verification code to your email. Enter it below or click the link in the email.",
    email,
  };
}

/** Verifies a 6-digit code entered on the register page and completes signup. */
export async function verifyWithCode(
  _prev: RegisterState,
  formData: FormData,
): Promise<RegisterState> {
  const code = String(formData.get("code") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!/^\d{6}$/.test(code)) {
    return { error: "Enter the 6-digit code from your email.", email };
  }

  // Look up the code in the in-memory store to recover its JWT.
  const { consumeCode } = await import("@/lib/verify-store");
  const token = consumeCode(code);
  if (!token) {
    return {
      error: "Invalid or expired code. Please request a new email.",
      email,
    };
  }

  const payload = verifyToken(token);
  if (!payload) {
    return { error: "This code has expired. Please register again.", email };
  }

  const result = await completeRegistration(payload);
  if (!result.ok) return { error: result.error, email };

  redirect("/");
}