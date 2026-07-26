"use client";

import { useEffect } from "react";

/** Hides the site top Navbar on mobile while inside /dashboard (PWA shell). */
export default function HideSiteNavOnMobile() {
  useEffect(() => {
    document.body.dataset.dashMobile = "1";
    return () => {
      delete document.body.dataset.dashMobile;
    };
  }, []);
  return null;
}
