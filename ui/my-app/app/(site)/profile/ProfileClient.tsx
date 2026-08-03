"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  KeyRound,
  Shield,
  ShieldCheck,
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

type TabId =
  | "profile"
  | "security"
  | "verification"
  | "notifications"
  | "accounts"
  | "danger";

const TABS: {
  id: TabId;
  label: string;
  hint: string;
  icon: typeof UserRound;
  danger?: boolean;
}[] = [
  {
    id: "profile",
    label: "اطلاعات کاربری",
    hint: "نام و ایمیل",
    icon: UserRound,
  },
  {
    id: "security",
    label: "امنیت",
    hint: "رمز و ۲FA",
    icon: KeyRound,
  },
  {
    id: "verification",
    label: "احراز هویت",
    hint: "KYC",
    icon: ShieldCheck,
  },
  {
    id: "notifications",
    label: "اعلان‌ها",
    hint: "تلگرام و ایمیل",
    icon: Bell,
  },
  {
    id: "accounts",
    label: "حساب‌های معاملاتی",
    hint: "دمو و واقعی",
    icon: Wallet,
  },
  {
    id: "danger",
    label: "حذف حساب",
    hint: "منطقه خطر",
    icon: Trash2,
    danger: true,
  },
];

const field =
  "w-full rounded-xl border border-border-subtle bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition placeholder:text-muted/60 focus:border-brand-500/50";
const labelCls =
  "mb-1.5 block text-[11px] font-medium tracking-wide text-muted";

function FormAlert({ state }: { state: ProfileActionState | undefined }) {
  if (!state?.error && !state?.ok) return null;
  return (
    <p
      role="status"
      className={`rounded-xl px-3 py-2 text-xs ${
        state.error
          ? "bg-loss-500/10 text-loss-500"
          : "bg-profit-500/10 text-profit-500"
      }`}
    >
      {state.error ?? state.message}
    </p>
  );
}

function Panel({
  title,
  hint,
  children,
  danger,
}: {
  title: string;
  hint: string;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <section
      className={`rounded-2xl border bg-surface ${
        danger ? "border-loss-500/35" : "border-border-subtle"
      }`}
    >
      <header
        className={`border-b px-5 py-4 sm:px-6 ${
          danger ? "border-loss-500/20" : "border-border-subtle"
        }`}
      >
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">{hint}</p>
      </header>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}

function readTabFromHash(): TabId {
  if (typeof window === "undefined") return "profile";
  const raw = window.location.hash.replace(/^#/, "");
  if (TABS.some((t) => t.id === raw)) return raw as TabId;
  return "profile";
}

export default function ProfileClient({
  profile,
  accounts,
}: {
  profile: Profile;
  accounts: Account[];
}) {
  const [tab, setTab] = useState<TabId>("profile");

  useEffect(() => {
    setTab(readTabFromHash());
    const onHash = () => setTab(readTabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function selectTab(id: TabId) {
    setTab(id);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${id}`);
    }
  }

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

  const active = useMemo(
    () => TABS.find((t) => t.id === tab) ?? TABS[0],
    [tab],
  );

  const initials =
    profile.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?";

  return (
    <main className="min-h-full bg-background" dir="rtl">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:py-8">
        {/* Page header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-500/15 text-sm font-bold text-brand-400 ring-1 ring-brand-500/25">
              {initials}
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                تنظیمات حساب
              </h1>
              <p className="mt-0.5 text-sm text-muted">
                {profile.name}
                <span className="mx-1.5 text-border-strong">·</span>
                <span dir="ltr" className="font-mono text-[12px]">
                  {profile.email}
                </span>
              </p>
            </div>
          </div>
          <Link
            href="/dashboard"
            className="rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition hover:bg-surface-sunken"
          >
            بازگشت به داشبورد
          </Link>
        </div>

        <div className="flex min-h-0 flex-col gap-5 lg:flex-row lg:items-start">
          {/* Sidebar */}
          <aside className="w-full shrink-0 lg:sticky lg:top-4 lg:w-64">
            <nav
              aria-label="بخش‌های تنظیمات"
              className="rounded-2xl border border-border-subtle bg-surface p-2"
            >
              <div className="mb-2 flex items-center gap-3 border-b border-border-subtle px-3 pb-3 pt-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-foreground">
                    {profile.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {profile.role?.name ?? "کاربر"} · #{profile.id}
                  </p>
                </div>
              </div>

              {/* Mobile horizontal tabs */}
              <div className="flex gap-1 overflow-x-auto pb-1 lg:hidden">
                {TABS.map((item) => {
                  const Icon = item.icon;
                  const on = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium transition ${
                        on
                          ? item.danger
                            ? "bg-loss-500/15 text-loss-500"
                            : "bg-brand-500/15 text-brand-400"
                          : item.danger
                            ? "text-loss-500/80 hover:bg-loss-500/10"
                            : "text-muted hover:bg-surface-sunken hover:text-foreground"
                      }`}
                    >
                      <Icon size={14} />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Desktop vertical nav */}
              <ul className="hidden space-y-0.5 lg:block">
                {TABS.map((item) => {
                  const Icon = item.icon;
                  const on = tab === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => selectTab(item.id)}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition ${
                          on
                            ? item.danger
                              ? "bg-loss-500/12 text-loss-500"
                              : "bg-brand-500/12 text-brand-400"
                            : item.danger
                              ? "text-loss-500/75 hover:bg-loss-500/10"
                              : "text-muted hover:bg-surface-sunken hover:text-foreground"
                        }`}
                      >
                        <span
                          className={`grid h-8 w-8 place-items-center rounded-lg ${
                            on
                              ? item.danger
                                ? "bg-loss-500/15"
                                : "bg-brand-500/15"
                              : "bg-surface-sunken"
                          }`}
                        >
                          <Icon size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold">
                            {item.label}
                          </span>
                          <span className="block text-[11px] opacity-70">
                            {item.hint}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="mt-3 hidden rounded-2xl border border-dashed border-border-subtle px-4 py-3 text-[11px] text-muted lg:block">
              <p>
                ۲FA:{" "}
                <span className="text-foreground">
                  {profile.totpEnabled ? "فعال" : "خاموش"}
                </span>
              </p>
              <p className="mt-1">
                KYC:{" "}
                <span className="capitalize text-foreground">
                  {profile.kycStatus ?? "none"}
                </span>
              </p>
              <p className="mt-1">حساب‌ها: {accounts.length}</p>
            </div>
          </aside>

          {/* Content */}
          <div className="min-w-0 flex-1 space-y-5">
            <div className="lg:hidden">
              <h2 className="text-lg font-semibold text-foreground">
                {active.label}
              </h2>
              <p className="mt-0.5 text-[12px] text-muted">{active.hint}</p>
            </div>

            {tab === "profile" ? (
              <Panel
                title="اطلاعات پروفایل"
                hint="نام نمایشی و ایمیل ورود را ویرایش کنید."
              >
                <form action={profileAction} className="flex flex-col gap-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label htmlFor="name" className={labelCls}>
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
                      <label htmlFor="email" className={labelCls}>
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
                  <div className="flex justify-end border-t border-border-subtle pt-4">
                    <button
                      type="submit"
                      disabled={profilePending}
                      className="rounded-xl bg-foreground px-4 py-2.5 text-sm font-semibold text-background transition hover:opacity-90 disabled:opacity-50"
                    >
                      {profilePending ? "در حال ذخیره…" : "ذخیره تغییرات"}
                    </button>
                  </div>
                </form>
              </Panel>
            ) : null}

            {tab === "security" ? (
              <div className="space-y-5">
                <Panel
                  title="تغییر رمز عبور"
                  hint="برای امنیت بیشتر، رمز فعلی را وارد کنید."
                >
                  <form
                    ref={passFormRef}
                    action={passAction}
                    className="flex flex-col gap-4"
                  >
                    <div>
                      <label htmlFor="currentPassword" className={labelCls}>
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
                        <label htmlFor="newPassword" className={labelCls}>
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
                        <label htmlFor="confirmPassword" className={labelCls}>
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
                    <FormAlert state={passState} />
                    <div className="flex items-center justify-between gap-3 border-t border-border-subtle pt-4">
                      <p className="flex items-center gap-1.5 text-[11px] text-muted">
                        <Shield size={12} />
                        حداقل ۶ کاراکتر
                      </p>
                      <button
                        type="submit"
                        disabled={passPending}
                        className="rounded-xl border border-border-subtle bg-surface-sunken px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-brand-500/10 disabled:opacity-50"
                      >
                        {passPending ? "در حال تغییر…" : "تغییر رمز"}
                      </button>
                    </div>
                  </form>
                </Panel>
                <ProfileSecurityPanel profile={profile} section="totp" />
              </div>
            ) : null}

            {tab === "verification" ? (
              <ProfileSecurityPanel profile={profile} section="kyc" />
            ) : null}

            {tab === "notifications" ? (
              <ProfileSecurityPanel profile={profile} section="notify" />
            ) : null}

            {tab === "accounts" ? (
              <Panel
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
                        className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-sunken/40 px-3.5 py-3"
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
                <div className="mt-4 flex justify-end border-t border-border-subtle pt-4">
                  <Link
                    href="/withdraw"
                    className="text-xs font-medium text-brand-400 hover:underline"
                  >
                    درخواست برداشت
                  </Link>
                </div>
              </Panel>
            ) : null}

            {tab === "danger" ? (
              <Panel
                danger
                title="حذف حساب"
                hint="این کار غیرقابل بازگشت است. تمام داده‌های مرتبط حذف می‌شوند."
              >
                <div className="mb-4 flex items-start gap-2 rounded-xl bg-loss-500/5 px-3 py-2.5 text-[12px] leading-relaxed text-muted">
                  <AlertTriangle
                    size={14}
                    className="mt-0.5 shrink-0 text-loss-500"
                  />
                  <span>
                    قبل از حذف، موجودی واقعی را برداشت کنید. پس از حذف، ورود مجدد
                    ممکن نیست مگر با ثبت‌نام دوباره.
                  </span>
                </div>
                <form action={delAction} className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="confirmText" className={labelCls}>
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
                    <label htmlFor="deletePassword" className={labelCls}>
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
                  <div className="flex flex-col gap-3 sm:col-span-2">
                    <FormAlert state={delState} />
                    <button
                      type="submit"
                      disabled={delPending}
                      className="w-full rounded-xl bg-loss-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 sm:w-auto sm:self-end"
                    >
                      {delPending ? "در حال حذف…" : "حذف دائمی حساب"}
                    </button>
                  </div>
                </form>
              </Panel>
            ) : null}
          </div>
        </div>
      </div>
    </main>
  );
}
