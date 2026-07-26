import { redirect } from "next/navigation";
import {
  verifyAdminSession,
  getAdminUsers,
  getAdminRoles,
  canManageUsers,
} from "@/lib/dal";
import { CreateUserForm } from "./user-form";
import { UserRowActions } from "./user-row-actions";

const ROLE_BADGE: Record<string, string> = {
  super_admin: "bg-amber-500/15 text-amber-300",
  admin: "bg-sky-500/15 text-sky-300",
  support: "bg-violet-500/15 text-violet-300",
  user: "bg-zinc-500/15 text-zinc-300",
};

export default async function AdminUsersPage() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");
  if (!canManageUsers(admin.role?.slug)) redirect("/adminpanel/support");

  const [users, roles] = await Promise.all([
    getAdminUsers(),
    getAdminRoles(),
  ]);

  const actorSlug = admin.role?.slug ?? "admin";

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">Users</h1>
        <p className="text-sm text-zinc-400">
          {users.length} user{users.length === 1 ? "" : "s"} — change role or
          activate / deactivate
        </p>
      </header>

      <div className="mb-8">
        <CreateUserForm roles={roles} actorSlug={actorSlug} />
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/[.04] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                  No users found.
                </td>
              </tr>
            )}
            {users.map((u) => {
              const slug = u.role?.slug ?? "";
              const active = u.isActive !== false;
              return (
                <tr
                  key={u.id}
                  className={`border-t border-white/[.06] text-zinc-200 ${
                    active ? "" : "opacity-60"
                  }`}
                >
                  <td className="px-4 py-3">{u.id}</td>
                  <td className="px-4 py-3 font-medium text-zinc-50">{u.name}</td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">
                    {u.role ? (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGE[slug] ?? ROLE_BADGE.user}`}
                      >
                        {u.role.name}
                      </span>
                    ) : (
                      <span className="text-zinc-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        active
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <UserRowActions
                      userId={u.id}
                      currentRoleId={u.roleId}
                      currentRoleSlug={u.role?.slug ?? null}
                      isActive={active}
                      isSelf={u.id === admin.id}
                      actorSlug={actorSlug}
                      roles={roles}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
