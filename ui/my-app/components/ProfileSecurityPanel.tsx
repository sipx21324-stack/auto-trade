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

type SecuritySection = "totp" | "kyc" | "notify" | "all";

const field =
  "w-full rounded-xl border border-border-subtle bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition placeholder:text-muted/60 focus:border-brand-500/50";

export default function ProfileSecurityPanel({
  profile,
  section = "all",
}: {
  profile: Profile;
  section?: SecuritySection;
}) {
  const [p, setP] = useState(profile);
  const [setup, setSetup] = useState<{
    secret: string;
    otpauthUrl: string;
  } | null>(null);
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
      setMsg(
        "کد QR را در Google Authenticator اسکن کنید، سپس کد ۶ رقمی را وارد کنید.",
      );
    } catch {
      setErr("راه‌اندازی Authenticator ناموفق بود");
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
      setMsg("Google Authenticator فعال شد");
      await refresh();
    } catch {
      setErr("کد نامعتبر است");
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
      setMsg("Authenticator غیرفعال شد");
      await refresh();
    } catch {
      setErr("غیرفعال‌سازی ناموفق — کد را بررسی کنید");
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
      setMsg("مدارک ارسال شد — در انتظار بررسی");
      await refresh();
    } catch {
      setErr("آپلود KYC ناموفق بود");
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
      setMsg("تنظیمات اعلان ذخیره شد");
    } catch {
      setErr("ذخیره تنظیمات ناموفق بود");
    }
  }

  const qrUrl = setup
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(setup.otpauthUrl)}`
    : null;

  const showTotp = section === "all" || section === "totp";
  const showKyc = section === "all" || section === "kyc";
  const showNotify = section === "all" || section === "notify";

  return (
    <div className="space-y-5">
      {showTotp ? (
        <section className="rounded-2xl border border-border-subtle bg-surface">
          <header className="flex items-start gap-3 border-b border-border-subtle px-5 py-4 sm:px-6">
            <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-surface-sunken text-brand-400">
              <KeyRound size={16} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Google Authenticator
              </h2>
              <p className="mt-0.5 text-[12px] text-muted">
                برای معامله با حساب واقعی لازم است. وضعیت:{" "}
                <strong className="text-foreground">
                  {p.totpEnabled ? "فعال" : "غیرفعال"}
                </strong>
              </p>
            </div>
          </header>
          <div className="space-y-3 px-5 py-5 sm:px-6">
            {!p.totpEnabled && !setup && (
              <button
                type="button"
                disabled={busy}
                onClick={setupTotp}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-50"
              >
                راه‌اندازی Authenticator
              </button>
            )}
            {setup && (
              <div className="space-y-3">
                {qrUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrUrl}
                    alt="TOTP QR"
                    className="rounded-xl border border-border-subtle"
                    width={180}
                    height={180}
                  />
                ) : null}
                <p className="break-all font-mono text-[11px] text-muted">
                  {setup.secret}
                </p>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="کد ۶ رقمی"
                  dir="ltr"
                  className={field}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={enableTotp}
                  className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-[#09090b] disabled:opacity-50"
                >
                  فعال‌سازی
                </button>
              </div>
            )}
            {p.totpEnabled ? (
              <div className="space-y-3">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="کد برای غیرفعال‌سازی"
                  dir="ltr"
                  className={field}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={disableTotp}
                  className="rounded-xl border border-loss-500/40 px-4 py-2.5 text-sm font-semibold text-loss-500 disabled:opacity-50"
                >
                  غیرفعال‌سازی
                </button>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {showKyc ? (
        <section className="rounded-2xl border border-border-subtle bg-surface">
          <header className="flex items-start gap-3 border-b border-border-subtle px-5 py-4 sm:px-6">
            <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-surface-sunken text-brand-400">
              <ShieldCheck size={16} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                احراز هویت (KYC)
              </h2>
              <p className="mt-0.5 text-[12px] text-muted">
                برای حساب واقعی لازم است. وضعیت:{" "}
                <strong className="capitalize text-foreground">
                  {p.kycStatus ?? "none"}
                </strong>
              </p>
            </div>
          </header>
          <div className="space-y-3 px-5 py-5 sm:px-6">
            <p className="text-[12px] leading-relaxed text-muted">
              تصویر واضح کارت شناسایی یا پاسپورت را آپلود کنید. پس از بررسی توسط
              ادمین، وضعیت به‌روز می‌شود.
            </p>
            <input
              type="file"
              accept="image/*,.pdf"
              disabled={busy || p.kycStatus === "approved"}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadKyc(f);
              }}
              className="block w-full text-xs text-muted file:me-3 file:rounded-lg file:border-0 file:bg-brand-500/20 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-brand-400"
            />
            <div className="rounded-xl border border-dashed border-border-subtle px-3 py-2.5 text-[12px] text-muted">
              تلگرام: {p.telegramId ? "متصل" : "متصل نیست"} · گوگل:{" "}
              {p.googleId ? "متصل" : "متصل نیست"}
            </div>
          </div>
        </section>
      ) : null}

      {showNotify ? (
        <section className="rounded-2xl border border-border-subtle bg-surface">
          <header className="flex items-start gap-3 border-b border-border-subtle px-5 py-4 sm:px-6">
            <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-surface-sunken text-brand-400">
              <Bell size={16} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                کانال‌های اعلان
              </h2>
              <p className="mt-0.5 text-[12px] text-muted">
                اعلان سیگنال و باز/بسته شدن معاملات.
              </p>
            </div>
          </header>
          <div className="flex flex-wrap gap-5 px-5 py-5 text-sm sm:px-6">
            <label className="flex items-center gap-2.5 text-foreground">
              <input
                type="checkbox"
                checked={!!p.notifyTelegram}
                onChange={(e) =>
                  void savePrefs({ notifyTelegram: e.target.checked })
                }
                className="h-4 w-4 rounded border-border-subtle"
              />
              تلگرام
            </label>
            <label className="flex items-center gap-2.5 text-foreground">
              <input
                type="checkbox"
                checked={!!p.notifyEmail}
                onChange={(e) =>
                  void savePrefs({ notifyEmail: e.target.checked })
                }
                className="h-4 w-4 rounded border-border-subtle"
              />
              ایمیل
            </label>
          </div>
        </section>
      ) : null}

      {msg || err ? (
        <p
          role="status"
          className={`rounded-xl px-3 py-2 text-xs ${
            err
              ? "bg-loss-500/10 text-loss-500"
              : "bg-profit-500/10 text-profit-500"
          }`}
        >
          {err || msg}
        </p>
      ) : null}
    </div>
  );
}
