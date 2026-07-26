"use client";

import { useState } from "react";
import { KeyRound, ShieldCheck, Bell } from "lucide-react";
import { api } from "@/lib/api-client";

type Profile = {
  id: number;
  email: string;
  totpEnabled?: boolean;
  kycStatus?: string;
  notifyTelegram?: boolean;
  notifyEmail?: boolean;
  telegramId?: string | null;
  googleId?: string | null;
};

export default function ProfileSecurityPanel({
  profile,
}: {
  profile: Profile;
}) {
  const [p, setP] = useState(profile);
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(
    null,
  );
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const res = await api.get("/auth/profile");
    setP(res.data);
  }

  async function setupTotp() {
    setBusy(true);
    setErr("");
    try {
      const res = await api.post("/auth/totp/setup");
      setSetup(res.data);
      setMsg("Scan the QR / secret in Google Authenticator, then enter a code.");
    } catch {
      setErr("Failed to start Authenticator setup");
    } finally {
      setBusy(false);
    }
  }

  async function enableTotp() {
    setBusy(true);
    setErr("");
    try {
      await api.post("/auth/totp/enable", { code });
      setSetup(null);
      setCode("");
      setMsg("Google Authenticator enabled");
      await refresh();
    } catch {
      setErr("Invalid code");
    } finally {
      setBusy(false);
    }
  }

  async function disableTotp() {
    setBusy(true);
    setErr("");
    try {
      await api.post("/auth/totp/disable", { code });
      setCode("");
      setMsg("Authenticator disabled");
      await refresh();
    } catch {
      setErr("Could not disable — check code");
    } finally {
      setBusy(false);
    }
  }

  async function uploadKyc(file: File) {
    setBusy(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      await api.post("/auth/kyc", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setMsg("KYC submitted — waiting for review");
      await refresh();
    } catch {
      setErr("KYC upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function savePrefs(patch: {
    notifyTelegram?: boolean;
    notifyEmail?: boolean;
  }) {
    try {
      const res = await api.patch("/auth/notify-prefs", patch);
      setP((prev) => ({ ...prev, ...res.data }));
      setMsg("Notification prefs saved");
    } catch {
      setErr("Failed to save prefs");
    }
  }

  const qrUrl = setup
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(setup.otpauthUrl)}`
    : null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl border border-border-subtle bg-surface">
        <header className="flex items-start gap-3 border-b border-border-subtle px-5 py-4">
          <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-surface-sunken text-brand-400">
            <KeyRound size={16} />
          </span>
          <div>
            <h2 className="text-sm font-semibold">Google Authenticator</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              Required for real-account trading. Status:{" "}
              <strong>{p.totpEnabled ? "Enabled" : "Off"}</strong>
            </p>
          </div>
        </header>
        <div className="space-y-3 px-5 py-5">
          {!p.totpEnabled && !setup && (
            <button
              type="button"
              disabled={busy}
              onClick={setupTotp}
              className="rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-[#09090b]"
            >
              Set up Authenticator
            </button>
          )}
          {setup && (
            <div className="space-y-2">
              {qrUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrUrl} alt="TOTP QR" className="rounded-lg" width={180} height={180} />
              )}
              <p className="break-all font-mono text-[11px] text-muted">{setup.secret}</p>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="6-digit code"
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={enableTotp}
                className="rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-[#09090b]"
              >
                Enable
              </button>
            </div>
          )}
          {p.totpEnabled && (
            <div className="space-y-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Code to disable"
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={disableTotp}
                className="rounded-lg border border-loss-500/40 px-3 py-2 text-xs font-semibold text-loss-500"
              >
                Disable
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border-subtle bg-surface">
        <header className="flex items-start gap-3 border-b border-border-subtle px-5 py-4">
          <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-surface-sunken text-brand-400">
            <ShieldCheck size={16} />
          </span>
          <div>
            <h2 className="text-sm font-semibold">KYC</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              Required for real accounts. Status:{" "}
              <strong className="capitalize">{p.kycStatus ?? "none"}</strong>
            </p>
          </div>
        </header>
        <div className="space-y-3 px-5 py-5">
          <p className="text-[11px] text-muted">
            Upload a clear photo of your ID / passport. An admin will review it.
          </p>
          <input
            type="file"
            accept="image/*,.pdf"
            disabled={busy || p.kycStatus === "approved"}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadKyc(f);
            }}
            className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500/20 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-brand-400"
          />
          <div className="text-[11px] text-muted">
            Telegram: {p.telegramId ? "linked" : "not linked"} · Google:{" "}
            {p.googleId ? "linked" : "not linked"}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border-subtle bg-surface lg:col-span-2">
        <header className="flex items-start gap-3 border-b border-border-subtle px-5 py-4">
          <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-surface-sunken text-brand-400">
            <Bell size={16} />
          </span>
          <div>
            <h2 className="text-sm font-semibold">Alert channels</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              Telegram bot + email for signals and trade open/close.
            </p>
          </div>
        </header>
        <div className="flex flex-wrap gap-4 px-5 py-5 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={!!p.notifyTelegram}
              onChange={(e) => savePrefs({ notifyTelegram: e.target.checked })}
            />
            Telegram
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={!!p.notifyEmail}
              onChange={(e) => savePrefs({ notifyEmail: e.target.checked })}
            />
            Email
          </label>
        </div>
      </section>

      {(msg || err) && (
        <p
          className={`text-xs lg:col-span-2 ${err ? "text-loss-500" : "text-profit-500"}`}
        >
          {err || msg}
        </p>
      )}
    </div>
  );
}
