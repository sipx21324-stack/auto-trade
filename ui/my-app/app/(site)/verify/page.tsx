import { Suspense } from "react";
import VerifyContent from "./VerifyContent";
import { LoaderCircle } from "lucide-react";

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <LoaderCircle size={40} className="animate-spin text-brand-500" />
          <p className="text-sm text-muted">Loading…</p>
        </div>
      }
    >
      <VerifyContent />
    </Suspense>
  );
}
