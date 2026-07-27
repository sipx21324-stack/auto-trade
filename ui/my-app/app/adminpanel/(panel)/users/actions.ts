"use server";

import { revalidatePath } from "next/cache";
import {
  canManageUsers,
  createAdminUser,
  updateAdminUser,
  verifyAdminSession,
} from "@/lib/dal";

export type AdminUserState = { error?: string; ok?: boolean } | undefined;

export async function adminCreateUser(
  _prev: AdminUserState,
  formData: FormData,
): Promise<AdminUserState> {
  const session = await verifyAdminSession();
  if (!session || !canManageUsers(session.role?.slug)) {
    return { error: "Access denied" };
  }

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const roleId = Number(formData.get("roleId"));

  if (!name) return { error: "Name is required" };
  if (!email || !email.includes("@")) return { error: "Valid email is required" };
  if (password.length < 6) return { error: "Password must be at least 6 characters" };
  if (!Number.isInteger(roleId) || roleId <= 0) {
    return { error: "Select a role" };
  }

  // Admin cannot create Super Admin
  if (session.role?.slug !== "super_admin") {
    const roleSlug = String(formData.get("roleSlug") ?? "");
    if (roleSlug === "super_admin") {
      return { error: "Only Super Admin can create Super Admin users" };
    }
  }

  try {
    await createAdminUser({ name, email, password, roleId });
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Something went wrong",
    };
  }

  revalidatePath("/adminpanel/users");
  return { ok: true };
}

export async function adminChangeUserRole(
  userId: number,
  roleId: number,
): Promise<AdminUserState> {
  const session = await verifyAdminSession();
  if (!session || !canManageUsers(session.role?.slug)) {
    return { error: "Access denied" };
  }
  if (!Number.isInteger(userId) || userId <= 0) return { error: "Invalid user" };
  if (!Number.isInteger(roleId) || roleId <= 0) return { error: "Invalid role" };

  try {
    await updateAdminUser(userId, { roleId });
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to change role",
    };
  }

  revalidatePath("/adminpanel/users");
  return { ok: true };
}

export async function adminSetUserActive(
  userId: number,
  isActive: boolean,
): Promise<AdminUserState> {
  const session = await verifyAdminSession();
  if (!session || !canManageUsers(session.role?.slug)) {
    return { error: "Access denied" };
  }
  if (!Number.isInteger(userId) || userId <= 0) return { error: "Invalid user" };

  try {
    await updateAdminUser(userId, { isActive });
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to update status",
    };
  }

  revalidatePath("/adminpanel/users");
  return { ok: true };
}

export async function adminResetUserPassword(
  userId: number,
  password: string,
): Promise<AdminUserState> {
  const session = await verifyAdminSession();
  if (!session || session.role?.slug !== "super_admin") {
    return { error: "Only Super Admin can reset passwords" };
  }
  if (!Number.isInteger(userId) || userId <= 0) return { error: "Invalid user" };
  if (password.length < 6) {
    return { error: "Password must be at least 6 characters" };
  }

  try {
    await updateAdminUser(userId, { password });
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to reset password",
    };
  }

  revalidatePath("/adminpanel/users");
  return { ok: true };
}
