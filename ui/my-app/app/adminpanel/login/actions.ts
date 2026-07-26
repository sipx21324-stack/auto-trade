"use server";

import { redirect } from "next/navigation";
import { createAdminSession, destroyAdminSession } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type LoginState = { error?: string } | undefined;

export async function adminLogin(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email and password are required" };
  }

  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    return { error: "Cannot reach the server. Please try again." };
  }

  if (!res.ok) {
    return { error: "Invalid email or password" };
  }

  const data = (await res.json()) as {
    access_token: string;
    user?: { role?: { slug?: string } };
  };

  const slug = data.user?.role?.slug;
  if (slug !== "super_admin" && slug !== "admin" && slug !== "support") {
    return { error: "Access denied: staff accounts only" };
  }

  await createAdminSession(data.access_token);
  redirect("/adminpanel");
}

export async function logout() {
  await destroyAdminSession();
  redirect("/adminpanel/login");
}
