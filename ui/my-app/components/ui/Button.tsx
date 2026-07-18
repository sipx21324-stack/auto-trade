import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "success";
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
  loading?: boolean;
};

const variantMap: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-brand-500 text-white hover:bg-brand-600 dark:bg-brand-500 dark:hover:bg-brand-600",
  secondary: "bg-surface-sunken text-foreground hover:bg-brand-500/5",
  outline:
    "bg-transparent text-foreground hover:bg-brand-500/5",
  ghost: "text-muted hover:bg-brand-500/5",
  danger: "bg-loss-500 text-white hover:bg-loss-600",
  success: "bg-profit-500 text-white hover:bg-profit-600",
};

const sizeMap: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
  lg: "px-6 py-3 text-base",
};

export default function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  className = "",
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center font-medium transition-colors rounded-lg ${variantMap[variant]} ${sizeMap[size]} ${fullWidth ? "w-full" : ""} ${disabled || loading ? "opacity-50 pointer-events-none" : ""} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? "..." : children}
    </button>
  );
}
