"use server";

import { redirect } from "next/navigation";
import { destroyUserSession } from "@/lib/session";

export async function userLogout() {
  await destroyUserSession();
  redirect("/login");
}
