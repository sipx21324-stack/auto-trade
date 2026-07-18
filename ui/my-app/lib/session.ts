import "server-only";
import { cookies } from "next/headers";

export const ADMIN_SESSION_COOKIE = "admin_session";
export const USER_SESSION_COOKIE = "user_session";

/**
 * Stores the backend JWT in an HttpOnly, Secure, SameSite cookie.
 * Server-only — never expose the token to client-side JS.
 */
async function createSession(cookieName: string, token: string) {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const cookieStore = await cookies();
  cookieStore.set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    sameSite: "lax",
    path: "/",
  });
}

async function getToken(cookieName: string): Promise<string | undefined> {
  const cookieStore = await cookies();
  return cookieStore.get(cookieName)?.value;
}

async function destroySession(cookieName: string) {
  const cookieStore = await cookies();
  cookieStore.delete(cookieName);
}

export const createAdminSession = (t: string) => createSession(ADMIN_SESSION_COOKIE, t);
export const getAdminToken = () => getToken(ADMIN_SESSION_COOKIE);
export const destroyAdminSession = () => destroySession(ADMIN_SESSION_COOKIE);

export const createUserSession = (t: string) => createSession(USER_SESSION_COOKIE, t);
export const getUserToken = () => getToken(USER_SESSION_COOKIE);
export const destroyUserSession = () => destroySession(USER_SESSION_COOKIE);

