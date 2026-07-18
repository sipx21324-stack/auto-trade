import type { HTMLAttributes } from "react";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  padding?: "none" | "sm" | "md" | "lg";
  tone?: "default" | "sunken" | "profit" | "loss" | "brand";
};

const paddingMap: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
  lg: "p-5",
};

const toneMap: Record<NonNullable<CardProps["tone"]>, string> = {
  default: "bg-surface shadow-sm",
  sunken: "bg-surface-sunken",
  profit: "bg-profit-500/10",
  loss: "bg-loss-500/10",
  brand: "bg-brand-500/10",
};

export default function Card({
  padding = "md",
  tone = "default",
  className = "",
  ...props
}: CardProps) {
  return (
    <div
      className={`rounded-2xl ${toneMap[tone]} ${paddingMap[padding]} ${className}`}
      {...props}
    />
  );
}
