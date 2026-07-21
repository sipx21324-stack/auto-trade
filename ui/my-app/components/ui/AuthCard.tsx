import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/ui";

/** Shared shell for login/register — keeps auth screens visually identical. */
export default function AuthCard({
  title,
  subtitle,
  children,
  footer,
  dir,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: { text: string; linkHref: string; linkLabel: string };
  dir?: "ltr" | "rtl";
}) {
  return (
    <main className="relative flex flex-1 items-center justify-center overflow-hidden px-6 py-16">
      <div className="ambient-glow pointer-events-none absolute left-1/2 top-0 h-96 w-96 -translate-x-1/2 rounded-full bg-gradient-to-br from-brand-500/20 to-accent-400/10 blur-3xl" />

      <div dir={dir} className="relative z-10 w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-8 shadow-elevated">
        <Link href="/" className="mb-6 flex items-center gap-2.5">
          <Logo size={32} />
          <span className="text-base font-bold tracking-tight text-foreground">
            AutoTrade
          </span>
        </Link>

        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted">{subtitle}</p>

        <div className="mt-6">{children}</div>

        <p className="mt-6 text-center text-sm text-muted">
          {footer.text}{" "}
          <Link
            href={footer.linkHref}
            className="font-medium text-brand-600 hover:underline dark:text-brand-300"
          >
            {footer.linkLabel}
          </Link>
        </p>
      </div>
    </main>
  );
}

export function FormField({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <input
        className="rounded-lg border border-border-strong bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
        {...props}
      />
    </label>
  );
}
