"use client";

import NextTopLoader from "nextjs-toploader";

/**
 * Thin animated progress bar at the top of the viewport during route
 * transitions.  Uses NProgress under the hood via nextjs-toploader.
 */
export default function RouteLoader() {
  return (
    <NextTopLoader
      color="var(--brand-500)"
      height={3}
      showSpinner={false}
      shadow="0 0 10px var(--brand-500), 0 0 5px var(--brand-500)"
      zIndex={9999}
    />
  );
}