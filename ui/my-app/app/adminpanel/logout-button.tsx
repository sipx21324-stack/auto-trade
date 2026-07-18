"use client";

import { logout } from "./login/actions";

export function LogoutButton() {
  return (
    <form action={logout}>
      <button
        type="submit"
        className="h-10 rounded-lg border border-white/[.15] px-4 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[.08]"
      >
        Sign out
      </button>
    </form>
  );
}
