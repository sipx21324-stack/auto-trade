/**
 * AutoTrade brand mark — a candlestick "A" monogram. Used in the Navbar,
 * sidebar header and auth screens so the identity stays consistent
 * everywhere instead of the plain "A" letter tile used before.
 */
export default function Logo({ size = 36 }: { size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-accent-500 text-white shadow-sm"
      style={{ width: size, height: size }}
    >
      <svg
        width={size * 0.55}
        height={size * 0.55}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 17l5-6 4 3 5-8" />
        <path d="M14 6h4v4" />
      </svg>
    </span>
  );
}
