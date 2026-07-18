export default function StatCard({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string | number;
  tone?: "default" | "profit" | "loss";
}) {
  const colorMap: Record<string, string> = {
    default: "text-foreground",
    profit: "text-profit-600 dark:text-profit-400",
    loss: "text-loss-600 dark:text-loss-400",
  };

  return (
    <div className="rounded-xl border border-border-subtle bg-surface p-5">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={`mt-2 text-2xl font-bold tabular ${colorMap[tone]}`}>{value}</p>
    </div>
  );
}
