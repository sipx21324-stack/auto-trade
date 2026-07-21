import { NextRequest, NextResponse } from "next/server";

const ADMIN_SESSION_COOKIE = "admin_session";
const USER_SESSION_COOKIE = "user_session";
const PUBLIC_ADMIN_ROUTES = ["/adminpanel/login"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // ── /api/* requests: inject Authorization header from cookie ──
    if (pathname.startsWith("/api/")) {
    const adminToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const userToken = req.cookies.get(USER_SESSION_COOKIE)?.value;
    // Prefer admin cookie so admin-panel API calls are not authenticated as a
    // regular user when both sessions exist (would 403 on @Roles('admin')).
    const token = adminToken ?? userToken;

    if (token) {
      const requestHeaders = new Headers(req.headers);
      requestHeaders.set("Authorization", `Bearer ${token}`);
      return NextResponse.next({ request: { headers: requestHeaders } });
    }
    return NextResponse.next();
  }

  // ── /adminpanel/* requests: guard with admin cookie ──
  if (!pathname.startsWith("/adminpanel")) return NextResponse.next();

  // Login page is public
  if (PUBLIC_ADMIN_ROUTES.includes(pathname)) return NextResponse.next();

  // Optimistic check: is the admin cookie present?
  const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) {
    const url = req.nextUrl.clone();
    url.pathname = "/adminpanel/login";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/adminpanel/:path*", "/api/:path*"],
};
