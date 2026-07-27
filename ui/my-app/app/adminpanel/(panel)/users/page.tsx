import { redirect } from "next/navigation";
import {
  verifyAdminSession,
  getAdminUsers,
  getAdminRoles,
  canManageUsers,
  type AdminUsersQuery,
} from "@/lib/dal";
import { CreateUserForm } from "./user-form";
import { UserRowActions } from "./user-row-actions";
import {
  UsersFilters,
  UsersPagination,
  type UsersFilterValues,
} from "./users-filters";

const ROLE_BADGE: Record<string, string> = {
  super_admin: "bg-amber-500/15 text-amber-300",
  admin: "bg-sky-500/15 text-sky-300",
  support: "bg-violet-500/15 text-violet-300",
  user: "bg-zinc-500/15 text-zinc-300",
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

function parseQuery(sp: SearchParams): {
  query: AdminUsersQuery;
  filters: UsersFilterValues;
} {
  const q = first(sp.q)?.trim() ?? "";
  const role = first(sp.role) || "all";
  const status = (first(sp.status) || "all") as UsersFilterValues["status"];
  const auth = (first(sp.auth) || "all") as UsersFilterValues["auth"];
  const kyc = (first(sp.kyc) || "all") as UsersFilterValues["kyc"];
  const createdFrom = first(sp.createdFrom) || "";
  const createdTo = first(sp.createdTo) || "";
  const lastLoginFrom = first(sp.lastLoginFrom) || "";
  const lastLoginTo = first(sp.lastLoginTo) || "";
  const neverLoggedIn =
    first(sp.neverLoggedIn) === "true" || first(sp.neverLoggedIn) === "1";
  const sort = (first(sp.sort) || "createdAt") as NonNullable<
    AdminUsersQuery["sort"]
  >;
  const order = (first(sp.order) || "desc") as "asc" | "desc";
  const page = Math.max(1, Number(first(sp.page) || 1) || 1);
  const limitRaw = Number(first(sp.limit) || 25) || 25;
  const limit = [10, 25, 50, 100].includes(limitRaw) ? limitRaw : 25;

  const filters: UsersFilterValues = {
    q,
    role,
    status,
    auth,
    kyc,
    createdFrom,
    createdTo,
    lastLoginFrom,
    lastLoginTo,
    neverLoggedIn,
    sort,
    order,
    limit: String(limit),
  };

  const query: AdminUsersQuery = {
    page,
    limit,
    sort,
    order,
  };
  if (q) query.q = q;
  if (role !== "all") query.role = role;
  if (status === "active" || status === "inactive") query.status = status;
  if (
    auth === "google" ||
    auth === "telegram" ||
    auth === "password" ||
    auth === "oauth"
  ) {
    query.auth = auth;
  }
  if (
    kyc === "none" ||
    kyc === "pending" ||
    kyc === "approved" ||
    kyc === "rejected"
  ) {
    query.kyc = kyc;
  }
  if (createdFrom) query.createdFrom = createdFrom;
  if (createdTo) query.createdTo = createdTo;
  if (neverLoggedIn) {
    query.neverLoggedIn = true;
  } else {
    if (lastLoginFrom) query.lastLoginFrom = lastLoginFrom;
    if (lastLoginTo) query.lastLoginTo = lastLoginTo;
  }

  return { query, filters };
}

function formatDateTime(ts?: string | null) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return (
    <span className="inline-flex flex-col leading-tight">
      <span>
        {d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}
      </span>
      <span className="text-[11px] text-zinc-500">
        {d.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })}
      </span>
    </span>
  );
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams> | SearchParams;
}) {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");
  if (!canManageUsers(admin.role?.slug)) redirect("/adminpanel/support");

  const sp = await Promise.resolve(searchParams);
  const { query, filters } = parseQuery(sp);

  const [result, roles] = await Promise.all([
    getAdminUsers(query),
    getAdminRoles(),
  ]);

  const actorSlug = admin.role?.slug ?? "admin";
  const users = result.items;

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">Users</h1>
        <p className="text-sm text-zinc-400">
          {result.total} user{result.total === 1 ? "" : "s"} matched — change
          role or activate / deactivate
        </p>
      </header>

      <div className="mb-8">
        <CreateUserForm roles={roles} actorSlug={actorSlug} />
      </div>

      <UsersFilters roles={roles} initial={filters} />

      <div className="overflow-x-auto rounded-xl border border-white/[.1]">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="bg-white/[.04] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Created</th>
              <th className="px-4 py-3 font-medium">Updated</th>
              <th className="px-4 py-3 font-medium">Last login</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                  No users match these filters.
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
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                    {formatDateTime(u.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                    {formatDateTime(u.updatedAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                    {formatDateTime(u.lastLoginAt)}
                  </td>
                  <td className="px-4 py-3">
                    <UserRowActions
                      userId={u.id}
                      userName={u.name}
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

      <UsersPagination
        page={result.page}
        totalPages={result.totalPages}
        total={result.total}
        limit={result.limit}
        values={filters}
      />
    </main>
  );
}
