"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { destroyUserSession, getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function authHeaders() {
  const token = await getUserToken();
  if (!token) return null;
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

function errMessage(body: unknown, fallback: string) {
  if (body && typeof body === "object") {
    const m = (body as { message?: string | string[] }).message;
    if (Array.isArray(m)) return m.join(" · ");
    if (typeof m === "string" && m.trim()) return m;
  }
  return fallback;
}

export type ProfileActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
};

export async function updateProfileAction(
  _prev: ProfileActionState | undefined,
  formData: FormData,
): Promise<ProfileActionState> {
  const headers = await authHeaders();
  if (!headers) return { error: "وارد حساب شوید." };

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();

  if (name.length < 2) return { error: "نام باید حداقل ۲ کاراکتر باشد." };
  if (!email.includes("@")) return { error: "ایمیل معتبر وارد کنید." };

  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name, email }),
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: errMessage(body, "ذخیره پروفایل ناموفق بود.") };
    }
    revalidatePath("/profile");
    revalidatePath("/");
    return { ok: true, message: "پروفایل ذخیره شد." };
  } catch {
    return { error: "اتصال به سرور برقرار نشد." };
  }
}

export async function changePasswordAction(
  _prev: ProfileActionState | undefined,
  formData: FormData,
): Promise<ProfileActionState> {
  const headers = await authHeaders();
  if (!headers) return { error: "وارد حساب شوید." };

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (currentPassword.length < 6) {
    return { error: "رمز فعلی را وارد کنید." };
  }
  if (newPassword.length < 6) {
    return { error: "رمز جدید باید حداقل ۶ کاراکتر باشد." };
  }
  if (newPassword !== confirmPassword) {
    return { error: "تکرار رمز جدید یکسان نیست." };
  }

  try {
    const res = await fetch(`${BACKEND_URL}/auth/change-password`, {
      method: "POST",
      headers,
      body: JSON.stringify({ currentPassword, newPassword }),
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: errMessage(body, "تغییر رمز ناموفق بود.") };
    }
    return { ok: true, message: "رمز عبور با موفقیت تغییر کرد." };
  } catch {
    return { error: "اتصال به سرور برقرار نشد." };
  }
}

export async function deleteAccountAction(
  _prev: ProfileActionState | undefined,
  formData: FormData,
): Promise<ProfileActionState> {
  const headers = await authHeaders();
  if (!headers) return { error: "وارد حساب شوید." };

  const password = String(formData.get("password") ?? "");
  const confirmText = String(formData.get("confirmText") ?? "").trim();

  if (confirmText !== "DELETE") {
    return { error: 'برای تأیید، عبارت DELETE را وارد کنید.' };
  }
  if (password.length < 6) {
    return { error: "رمز عبور را وارد کنید." };
  }

  try {
    const res = await fetch(`${BACKEND_URL}/auth/account`, {
      method: "DELETE",
      headers,
      body: JSON.stringify({ password }),
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: errMessage(body, "حذف حساب ناموفق بود.") };
    }
  } catch {
    return { error: "اتصال به سرور برقرار نشد." };
  }

  await destroyUserSession();
  redirect("/login");
}
