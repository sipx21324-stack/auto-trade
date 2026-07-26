"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  KeyRound,
  Shield,
  Trash2,
  UserRound,
  Wallet,
} from "lucide-react";
import {
  changePasswordAction,
  deleteAccountAction,
  updateProfileAction,
  type ProfileActionState,
} from "./actions";
import type { Account } from "@/lib/types";
import ProfileSecurityPanel from "@/components/ProfileSecurityPanel";

type Profile = {
  id: number;
  name: string;
  email: string;
  role?: { name: string; slug: string } | null;
  totpEnabled?: boolean;
  kycStatus?: string;
  notifyTelegram?: boolean;
  notifyEmail?: boolean;
  telegramId?: string | null;
  googleId?: string | null;
};

const field =
  "w-full rounded-lg border border-border-subtle bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition placeholder:text-muted/60 focus:border-brand-500/60";
const label = "mb-1.5 block text-[11px] font-medium tracking-wide text-muted";
const sectionTitle = "text-sm font-semibold text-foreground";
const sectionHint = "mt-0.5 text-[11px] leading-relaxed text-muted";

function FormAlert({ state }: { state: ProfileActionState | undefined }) {
  if (!state?.error && !state?.ok) return null;
  return (
    <p
      role="status"
      className={`rounded-lg px-3 py-2 text-xs ${
        state.error
          ? "bg-loss-500/10 text-loss-500"
          : "bg-profit-500/10 text-profit-500"
      }`}
    >
      {state.error ?? state.message}
    </p>
  );
}

function WirePanel({
  icon,
  title,
  hint,
  children,
  danger,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <section
      className={`flex h-full flex-col rounded-2xl border bg-surface ${
        danger
          ? "border-loss-500/35"
          : "border-border-subtle"
      }`}
    >
      <header
        className={`flex items-start gap-3 border-b px-5 py-4 sm:px-6 ${
          danger ? "border-loss-500/20" : "border-border-subtle"
        }`}
      >
        <span
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            danger
              ? "bg-loss-500/10 text-loss-500"
              : "bg-surface-sunken text-brand-400"
          }`}
        >
          {icon}
        </span>
        <div>
          <h2 className={sectionTitle}>{title}</h2>
          <p className={sectionHint}>{hint}</p>
        </div>
      </header>
      <div className="flex flex-1 flex-col gap-4 px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}

export default function ProfileClient({
  profile,
  accounts,
}: {
  profile: Profile;
  accounts: Account[];
}) {
  const [profileState, profileAction, profilePending] = useActionState(
    updateProfileAction,
    undefined as ProfileActionState | undefined,
  );
  const [passState, passAction, passPending] = useActionState(
    changePasswordAction,
    undefined as ProfileActionState | undefined,
  );
  const [delState, delAction, delPending] = useActionState(
    deleteAccountAction,
    undefined as ProfileActionState | undefined,
  );

  const passFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (passState?.ok) passFormRef.current?.reset();
  }, [passState]);

  return (
    <main className="min-h-full bg-background" dir="rtl">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-400">
              Account settings
            </p>
            <h1 className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">
              ویرایش حساب کاربری
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-muted">
              نام و ایمیل را به‌روز کنید، رمز را عوض کنید، یا در صورت نیاز حساب را
              برای همیشه حذف کنید.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs font-medium text-foreground transition hover:bg-surface-sunken"
          >
            بازگشت به داشبورد
          </Link>
        </div>

        <div className="mb-6">
          <ProfileSecurityPanel profile={profile} />
        </div>

        {/* Meta strip */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { k: "شناسه", v: `#${profile.id}` },
            { k: "نقش", v: profile.role?.name ?? "کاربر" },
            { k: "ایمیل", v: profile.email, ltr: true },
            { k: "حساب‌ها", v: String(accounts.length) },
          ].map((item) => (
            <div
              key={item.k}
              className="rounded-xl border border-dashed border-border-subtle bg-surface/60 px-3 py-3"
            >
              <p className="text-[10px] uppercase tracking-wider text-muted">
                {item.k}
              </p>
              <p
                className="mt-1 truncate text-sm font-semibold text-foreground"
                dir={item.ltr ? "ltr" : undefined}
              >
                {item.v}
              </p>
            </div>
          ))}
        </div>

        {/* Desktop 2-col wire forms */}
        <div className="grid gap-5 lg:grid-cols-2 lg:items-stretch">
          <WirePanel
            icon={<UserRound size={16} />}
            title="اطلاعات پروفایل"
            hint="نام نمایشی و ایمیل ورود را ویرایش کنید."
          >
            <form action={profileAction} className="flex flex-1 flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="name" className={label}>
                    نام کامل
                  </label>
                  <input
                    id="name"
                    name="name"
                    required
                    minLength={2}
                    defaultValue={profile.name}
                    autoComplete="name"
                    className={field}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="email" className={label}>
                    ایمیل
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    defaultValue={profile.email}
                    autoComplete="email"
                    dir="ltr"
                    className={`${field} font-mono`}
                  />
                </div>
              </div>
              <FormAlert state={profileState} />
              <div className="mt-auto flex justify-end border-t border-border-subtle pt-4">
                <button
                  type="submit"
                  disabled={profilePending}
                  className="rounded-lg bg-foreground px-4 py-2.5 text-sm font-semibold text-background transition hover:opacity-90 disabled:opacity-50"
                >
                  {profilePending ? "در حال ذخیره…" : "ذخیره تغییرات"}
                </button>
              </div>
            </form>
          </WirePanel>

          <WirePanel
            icon={<KeyRound size={16} />}
            title="تغییر رمز عبور"
            hint="برای امنیت بیشتر، رمز فعلی را وارد کنید."
          >
            <form
              ref={passFormRef}
              action={passAction}
              className="flex flex-1 flex-col gap-4"
            >
              <div className="grid gap-4">
                <div>
                  <label htmlFor="currentPassword" className={label}>
                    رمز فعلی
                  </label>
                  <input
                    id="currentPassword"
                    name="currentPassword"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="current-password"
                    className={field}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="newPassword" className={label}>
                      رمز جدید
                    </label>
                    <input
                      id="newPassword"
                      name="newPassword"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      className={field}
                    />
                  </div>
                  <div>
                    <label htmlFor="confirmPassword" className={label}>
                      تکرار رمز جدید
                    </label>
                    <input
                      id="confirmPassword"
                      name="confirmPassword"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      className={field}
                    />
                  </div>
                </div>
              </div>
              <FormAlert state={passState} />
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-border-subtle pt-4">
                <p className="flex items-center gap-1.5 text-[11px] text-muted">
                  <Shield size={12} />
                  حداقل ۶ کاراکتر
                </p>
                <button
                  type="submit"
                  disabled={passPending}
                  className="rounded-lg border border-border-subtle bg-surface-sunken px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-brand-500/10 disabled:opacity-50"
                >
                  {passPending ? "در حال تغییر…" : "تغییر رمز"}
                </button>
              </div>
            </form>
          </WirePanel>
        </div>

        {/* Accounts */}
        <div className="mt-5">
          <WirePanel
            icon={<Wallet size={16} />}
            title="حساب‌های معاملاتی"
            hint="خلاصه حساب‌های دمو و واقعی متصل به این کاربر."
          >
            {accounts.length === 0 ? (
              <p className="text-sm text-muted">هنوز حسابی ندارید.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {accounts.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border-subtle px-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {a.label}
                      </p>
                      <p className="text-[11px] text-muted">
                        {a.type === "real" ? "واقعی" : "دمو"} · #{a.id}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="text-sm font-bold tabular-nums text-foreground">
                        {Number(a.balance).toLocaleString()}
                      </p>
                      <p className="text-[10px] text-muted">{a.currency}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end border-t border-border-subtle pt-4">
              <Link
                href="/withdraw"
                className="text-xs font-medium text-brand-400 hover:underline"
              >
                درخواست برداشت
              </Link>
            </div>
          </WirePanel>
        </div>

        {/* Danger zone */}
        <div className="mt-5">
          <WirePanel
            danger
            icon={<Trash2 size={16} />}
            title="حذف حساب"
            hint="این کار غیرقابل بازگشت است. تمام داده‌های مرتبط حذف می‌شوند."
          >
            <div className="mb-1 flex items-start gap-2 rounded-lg bg-loss-500/5 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-loss-500" />
              <span>
                قبل از حذف، موجودی واقعی را برداشت کنید. پس از حذف، ورود مجدد ممکن
                نیست مگر با ثبت‌نام دوباره.
              </span>
            </div>
            <form action={delAction} className="grid gap-4 lg:grid-cols-3">
              <div>
                <label htmlFor="confirmText" className={label}>
                  عبارت تأیید{" "}
                  <span className="font-mono text-loss-500">DELETE</span>
                </label>
                <input
                  id="confirmText"
                  name="confirmText"
                  required
                  placeholder="DELETE"
                  autoComplete="off"
                  dir="ltr"
                  className={`${field} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="deletePassword" className={label}>
                  رمز عبور فعلی
                </label>
                <input
                  id="deletePassword"
                  name="password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="current-password"
                  className={field}
                />
              </div>
              <div className="flex flex-col justify-end gap-3">
                <FormAlert state={delState} />
                <button
                  type="submit"
                  disabled={delPending}
                  className="w-full rounded-lg bg-loss-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 lg:w-auto lg:self-end"
                >
                  {delPending ? "در حال حذف…" : "حذف دائمی حساب"}
                </button>
              </div>
            </form>
          </WirePanel>
        </div>
      </div>
    </main>
  );
}
