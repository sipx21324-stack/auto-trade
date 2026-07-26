import { Suspense } from "react";
import SignalsHistoryContent from "../signals/SignalsHistoryContent";

export default function HistoryPage() {
  return (
    <Suspense
      fallback={
        <main className="h-full min-h-0 overflow-y-auto p-6">
          <p className="text-sm text-muted">Loading signal history…</p>
        </main>
      }
    >
      <SignalsHistoryContent defaultRange="year" />
    </Suspense>
  );
}
