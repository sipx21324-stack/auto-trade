/** Staff who may enter the admin panel */
export const STAFF_SLUGS = ['super_admin', 'admin', 'support'] as const;

/** Privileged ops (accounts, wallets, trades, bots) — not Support */
export const ADMIN_SLUGS = ['super_admin', 'admin'] as const;

/** Can reply to support chats */
export const SUPPORT_SLUGS = ['super_admin', 'admin', 'support'] as const;

export type StaffSlug = (typeof STAFF_SLUGS)[number];
export type AdminSlug = (typeof ADMIN_SLUGS)[number];

export function isStaffSlug(slug?: string | null): boolean {
  return !!slug && (STAFF_SLUGS as readonly string[]).includes(slug);
}

export function isAdminSlug(slug?: string | null): boolean {
  return !!slug && (ADMIN_SLUGS as readonly string[]).includes(slug);
}

export function isSupportSlug(slug?: string | null): boolean {
  return !!slug && (SUPPORT_SLUGS as readonly string[]).includes(slug);
}

export function isSuperAdminSlug(slug?: string | null): boolean {
  return slug === 'super_admin';
}
