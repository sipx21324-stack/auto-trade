import { Suspense } from "react";
import MarketplaceClient from "./MarketplaceClient";

export default function Page() {
  return (
    <Suspense fallback={<div className="p-8 text-zinc-500">Loading…</div>}>
      <MarketplaceClient />
    </Suspense>
  );
}
