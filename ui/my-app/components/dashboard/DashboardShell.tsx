"use client";

import { useEffect, useState } from "react";
import ChartWithSignals from "@/components/ChartWithSignals";
import MobileDeskHome from "@/components/dashboard/MobileDeskHome";
import MobileAppScaffold from "@/components/dashboard/MobileAppScaffold";
import PositionsDesk from "@/components/dashboard/PositionsDesk";
import type { Account, ProfileUser } from "@/lib/types";

/**
 * Renders either the desktop chart desk or the mobile home — never both.
 * Avoids hydration mismatches from dual SSR trees + CSS-only visibility.
 */
export default function DashboardShell({
  profile,
  accounts,
  demoOnly = false,
}: {
  profile?: ProfileUser | null;
  accounts: Account[];
  demoOnly?: boolean;
}) {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Identical on server + first client paint
  if (isDesktop === null) {
    return (
      <main
        className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-background"
        aria-busy="true"
      />
    );
  }

  if (isDesktop) {
    return (
      <main className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-background">
        <ChartWithSignals
          profile={profile}
          accounts={accounts}
          demoOnly={demoOnly}
        />
      </main>
    );
  }

  if (demoOnly && profile) {
    return (
      <main className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-background">
        <MobileAppScaffold
          titleKey="nav.practice"
          loggedIn
          scroll={false}
          padded
        >
          <PositionsDesk
            profile={profile}
            accounts={accounts}
            demoOnly
          />
        </MobileAppScaffold>
      </main>
    );
  }

  return (
    <main className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-background">
      <MobileDeskHome profile={profile} accounts={accounts} />
    </main>
  );
}
