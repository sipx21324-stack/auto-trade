import type { ComponentType } from "react";

export type NavbarUser = {
  name: string;
  email?: string | null;
  id?: number | null;
  kycStatus?: string | null;
} | null;

export type MegaPanelKind =
  | "markets"
  | "earn"
  | "ai"
  | "autotrade"
  | "copytrade"
  | "company";

export type MegaChild = {
  href: string;
  label: string;
  desc: string;
  icon: ComponentType<{ size?: number; className?: string; strokeWidth?: number }>;
  badge?: "new" | "soon";
};

export type NavItem =
  | { type: "link"; href: string; label: string }
  | {
      type: "mega";
      id: string;
      label: string;
      children: MegaChild[];
      panel: MegaPanelKind;
    };
