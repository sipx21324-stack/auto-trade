"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";

type KycUser = {
  id: number;
  name: string;
  email: string;
  kycStatus: string;
  kycDocumentPath?: string | null;
  kycNote?: string | null;
  totpEnabled?: boolean;
  telegramId?: string | null;
};

export default function AdminKycPage() {
  const [users, setUsers] = useState<KycUser[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<KycUser[]>("/auth/kyc/pending");
      setUsers(Array.isArray(res.data) ? res.data : []);
      setError("");
    } catch {
      setError("Failed to load pending KYC");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function review(userId: number, status: "approved" | "rejected") {
    setBusyId(userId);
    try {
      await api.post(`/auth/kyc/${userId}/review`, { status });
      await load();
    } catch {
      setError("Review failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold">KYC review</h1>
        <p className="text-sm text-muted">
          Approve or reject identity documents for real-account access.
        </p>
      </div>
      {error && <p className="text-sm text-loss-500">{error}</p>}
      {users.length === 0 ? (
        <p className="rounded-xl border border-border-subtle bg-surface px-4 py-8 text-center text-sm text-muted">
          No pending KYC submissions.
        </p>
      ) : (
        <ul className="space-y-3">
          {users.map((u) => (
            <li
              key={u.id}
              className="rounded-xl border border-border-subtle bg-surface p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{u.name}</p>
                  <p className="text-xs text-muted">{u.email}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    2FA: {u.totpEnabled ? "on" : "off"} · TG:{" "}
                    {u.telegramId ?? "—"}
                  </p>
                  {u.kycDocumentPath && (
                    <p className="mt-1 break-all font-mono text-[10px] text-muted">
                      {u.kycDocumentPath}
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => review(u.id, "approved")}
                    className="rounded-lg bg-profit-500/20 px-3 py-1.5 text-xs font-semibold text-profit-500"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => review(u.id, "rejected")}
                    className="rounded-lg bg-loss-500/20 px-3 py-1.5 text-xs font-semibold text-loss-500"
                  >
                    Reject
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
