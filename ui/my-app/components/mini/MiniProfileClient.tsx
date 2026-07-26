"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { telegramAuthAction } from "@/lib/auth-oauth-actions";

type Profile = {
  id: number;
  name: string;
  email: string;
  telegramId?: string | null;
  telegramUsername?: string | null;
  googleId?: string | null;
  totpEnabled?: boolean;
  kycStatus?: string;
  notifyTelegram?: boolean;
  notifyEmail?: boolean;
};

export default function MiniProfileClient({ profile }: { profile: Profile }) {
  const [p, setP] = useState(profile);
  const [msg, setMsg] = useState("");

  async function toggleNotify(key: "notifyTelegram" | "notifyEmail", value: boolean) {
    try {
      const res = await api.patch("/auth/notify-prefs", { [key]: value });
      setP((prev) => ({ ...prev, ...res.data }));
      setMsg("Saved");
    } catch {
      setMsg("Failed to save prefs");
    }
  }

  async function linkTelegram() {
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData) {
      setMsg("Open inside Telegram to link");
      return;
    }
    const res = await telegramAuthAction(initData);
    // link endpoint is better — try API
    try {
      await api.post("/auth/link/telegram", { initData });
      const me = await api.get("/auth/profile");
      setP(me.data);
      setMsg("Telegram linked");
    } catch {
      setMsg(res.ok ? "Linked via login" : "Link failed");
    }
  }

  return (
    <div className="space-y-4 px-4 py-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">
          Profile
        </p>
        <h1 className="mt-1 text-xl font-semibold">{p.name}</h1>
        <p className="text-xs text-white/45">{p.email}</p>
      </div>

      <section className="space-y-2 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
        <Row label="Telegram" value={p.telegramUsername || p.telegramId || "Not linked"} />
        <Row label="Google" value={p.googleId ? "Linked" : "Not linked"} />
        <Row label="Authenticator" value={p.totpEnabled ? "On" : "Off"} />
        <Row label="KYC" value={p.kycStatus ?? "none"} />
      </section>

      <section className="space-y-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
        <p className="text-xs font-medium text-white/50">Notifications</p>
        <Toggle
          label="Telegram alerts"
          checked={!!p.notifyTelegram}
          onChange={(v) => toggleNotify("notifyTelegram", v)}
        />
        <Toggle
          label="Email alerts"
          checked={!!p.notifyEmail}
          onChange={(v) => toggleNotify("notifyEmail", v)}
        />
      </section>

      {!p.telegramId && (
        <button
          type="button"
          onClick={linkTelegram}
          className="w-full rounded-xl bg-[#2AABEE] py-3 text-sm font-semibold text-white"
        >
          Link Telegram
        </button>
      )}

      <Link
        href="/profile"
        className="flex w-full items-center justify-center rounded-xl bg-white/10 py-3 text-sm font-semibold"
      >
        Security & KYC (full site)
      </Link>
      <Link
        href="/dashboard"
        className="flex w-full items-center justify-center rounded-xl border border-white/15 py-3 text-sm font-medium text-white/70"
      >
        Open pro desk
      </Link>

      {msg && <p className="text-center text-xs text-[#3dd68c]">{msg}</p>}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-white/45">{label}</span>
      <span className="font-medium capitalize">{value}</span>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between text-sm">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 rounded-full transition ${
          checked ? "bg-[#3dd68c]" : "bg-white/15"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
            checked ? "left-5" : "left-0.5"
          }`}
        />
      </button>
    </label>
  );
}
