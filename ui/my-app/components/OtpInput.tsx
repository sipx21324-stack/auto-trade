"use client";

import { useRef, type ChangeEvent, type KeyboardEvent, type ClipboardEvent } from "react";

interface OtpInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  dir?: "ltr" | "rtl";
}

/** Minimal 6-box one-time-code input with auto-advance and paste support. */
export default function OtpInput({
  length = 6,
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  dir,
}: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  function setCharAt(index: number, char: string) {
    const chars = value.split("");
    chars[index] = char;
    // trim trailing undefined slots
    const next = chars.join("").slice(0, length);
    onChange(next);
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>, index: number) {
    const digit = e.target.value.replace(/\D/g, "").slice(-1);
    if (!digit) {
      setCharAt(index, "");
      return;
    }
    setCharAt(index, digit);
    if (index < length - 1) refs.current[index + 1]?.focus();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key === "Backspace") {
      if (value[index]) {
        setCharAt(index, "");
      } else if (index > 0) {
        refs.current[index - 1]?.focus();
        setCharAt(index - 1, "");
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < length - 1) {
      refs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    const focusIndex = Math.min(pasted.length, length - 1);
    refs.current[focusIndex]?.focus();
  }

  return (
    <div className="flex gap-2" dir={dir} onPaste={handlePaste}>
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={1}
          value={value[i] ?? ""}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          onChange={(e) => handleChange(e, i)}
          onKeyDown={(e) => handleKeyDown(e, i)}
          className="h-12 w-11 rounded-lg border border-border-strong bg-transparent text-center text-lg font-semibold text-foreground outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 disabled:opacity-50"
        />
      ))}
    </div>
  );
}