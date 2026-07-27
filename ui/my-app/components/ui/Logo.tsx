import Image from "next/image";

/**
 * CELORAX brand mark — mascot + optional wordmark (2026 crypto terminal).
 */
export default function Logo({
  size = 40,
  showWordmark = false,
  wordmarkClassName,
}: {
  size?: number;
  showWordmark?: boolean;
  /** Extra classes on the wordmark column (e.g. hide on mobile). */
  wordmarkClassName?: string;
}) {
  const mark = (
    <span
      className="relative shrink-0 overflow-hidden rounded-xl bg-surface-sunken ring-1 ring-white/[0.08]"
      style={{ width: size, height: size }}
    >
      <Image
        src="/brand/celorax-mascot.jpg"
        alt="CELORAX"
        width={size * 2}
        height={size * 2}
        className="h-full w-full object-contain object-center"
        priority
      />
    </span>
  );

  if (!showWordmark) return mark;

  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {mark}
      <span
        className={`flex flex-col leading-none ${wordmarkClassName ?? ""}`}
      >
        <span className="font-[family-name:var(--font-display)] text-[15px] font-semibold tracking-[0.18em] text-foreground">
          CELORAX
        </span>
        <span className="mt-1 text-[8px] font-medium tracking-[0.24em] text-brand-400/80">
          BUILD BEYOND LIMITS
        </span>
      </span>
    </span>
  );
}
