import Image from "next/image";

/**
 * CELORAX mark — official logo asset. Used in Navbar, auth screens, etc.
 */
export default function Logo({
  size = 36,
  showWordmark = false,
}: {
  size?: number;
  /** When true, render logo + CELORAX text side by side */
  showWordmark?: boolean;
}) {
  const mark = (
    <span
      className="relative shrink-0 overflow-hidden rounded-lg bg-[#020617] ring-1 ring-[color:var(--brand-500)]/25"
      style={{ width: size, height: size }}
    >
      <Image
        src="/brand/celorax-logo.jpeg"
        alt="CELORAX"
        width={size * 2}
        height={size * 2}
        className="h-full w-full object-cover object-center"
        priority
      />
    </span>
  );

  if (!showWordmark) return mark;

  return (
    <span className="flex items-center gap-2.5">
      {mark}
      <span className="flex flex-col leading-none">
        <span className="font-[family-name:var(--font-display)] text-[15px] font-semibold tracking-[0.22em] text-foreground">
          CELORAX
        </span>
        <span className="mt-0.5 text-[8px] font-medium tracking-[0.28em] text-brand-400/90">
          BUILD BEYOND LIMITS
        </span>
      </span>
    </span>
  );
}
