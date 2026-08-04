"use client";

export default function EquityCurve({
  points,
  valueKey = "equity",
  height = 220,
  color = "#04ac79",
  empty = "—",
}: {
  points: Array<Record<string, number | string>>;
  valueKey?: string;
  height?: number;
  color?: string;
  empty?: string;
}) {
  const w = 640;
  const h = height;
  const pad = 16;
  const vals = points
    .map((p) => Number(p[valueKey]))
    .filter((v) => Number.isFinite(v));

  if (vals.length < 2) {
    return (
      <div
        className="grid place-items-center text-[13px] text-zinc-500"
        style={{ height }}
      >
        {empty}
      </div>
    );
  }

  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const coords = vals.map((v, i) => {
    const x = pad + (i / (vals.length - 1)) * (w - pad * 2);
    const y = pad + (1 - (v - min) / span) * (h - pad * 2);
    return `${x},${y}`;
  });
  const gid = `eq-${valueKey}-${color.replace("#", "")}`;
  const area = `M ${coords[0]} L ${coords.join(" L ")} L ${pad + (w - pad * 2)},${h - pad} L ${pad},${h - pad} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gid})`} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        points={coords.join(" ")}
      />
    </svg>
  );
}
