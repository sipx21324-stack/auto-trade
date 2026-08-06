export function pathMatches(href: string, pathname: string) {
  if (href === "/futures") return pathname === "/futures";
  if (href === "/dashboard") {
    return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
