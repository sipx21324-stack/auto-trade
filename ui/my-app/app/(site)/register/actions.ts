"use server";

import {
  createVerifyToken,
  generateSixDigitCode,
  verifyToken,
} from "@/lib/verify-token";
import {
  storeVerification,
  consumeCode,
  getSessionByEmail,
  resendCooldownRemaining,
} from "@/lib/verify-store";
import { enqueueVerificationEmail, processEmailQueue } from "@/lib/email-queue";
import { completeRegistration } from "@/lib/complete-registration";
import { redirect } from "next/navigation";

export type RegisterState =
  | { error?: string; success?: string; email?: string; cooldownSec?: number }
  | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Enqueue then flush immediately; cron still drains leftovers / retries. */
async function queueAndFlushVerification(
  email: string,
  name: string,
  token: string,
  code: string,
): Promise<void> {
  await enqueueVerificationEmail(email, name, token, code);
  const result = await processEmailQueue();
  if (result.failed > 0 && result.processed === 0) {
    throw new Error("Email queue flush failed");
  }
}

export async function requestVerification(
  _prev: RegisterState,
  formData: FormData,
): Promise<RegisterState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!name || !email || !password) {
    return { error: "All fields are required." };
  }
  if (!EMAIL_RE.test(email)) {
    return { error: "Please enter a valid email address." };
  }
  if (password.length < 6) {
    return { error: "Password must be at least 6 characters." };
  }

  try {
    const token = createVerifyToken({ name, email, password });
    const code = generateSixDigitCode();
    await storeVerification(email, name, code, token);
    await queueAndFlushVerification(email, name, token, code);
  } catch (err) {
    console.error("[register] queue failed:", err);
    return {
      error:
        "Could not send verification email. Please check your email address and try again.",
    };
  }

  return {
    success:
      "We sent a 6-digit verification code to your email. Enter it below or click the link in the email.",
    email,
    cooldownSec: 60,
  };
}

/** Resend verification email (new code). Rate-limited via Redis. */
export async function resendVerification(
  email: string,
): Promise<RegisterState> {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_RE.test(normalized)) {
    return { error: "Please enter a valid email address.", email: normalized };
  }

  const session = await getSessionByEmail(normalized);
  if (!session) {
    return {
      error: "This code has expired. Please register again.",
      email: normalized,
    };
  }

  const wait = await resendCooldownRemaining(normalized);
  if (wait > 0) {
    return {
      error: "Please wait before requesting another email.",
      email: normalized,
      cooldownSec: wait,
    };
  }

  try {
    const payload = verifyToken(session.token);
    if (!payload) {
      return {
        error: "This code has expired. Please register again.",
        email: normalized,
      };
    }

    // Refresh JWT + code so both stay in sync for another 15m
    const token = createVerifyToken({
      name: payload.name,
      email: payload.email,
      password: payload.password,
    });
    const code = generateSixDigitCode();
    await storeVerification(normalized, payload.name, code, token);
    await queueAndFlushVerification(normalized, payload.name, token, code);
  } catch (err) {
    console.error("[register] resend failed:", err);
    return {
      error:
        "Could not send verification email. Please check your email address and try again.",
      email: normalized,
    };
  }

  return {
    success:
      "We sent a 6-digit verification code to your email. Enter it below or click the link in the email.",
    email: normalized,
    cooldownSec: 60,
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

  const token = await consumeCode(code);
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

  redirect("/dashboard");
}
