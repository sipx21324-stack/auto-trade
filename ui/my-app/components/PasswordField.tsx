"use client";

import { useState, useMemo } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Returns a score 0-4 and a human-readable label. */
function evaluateStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: "", color: "" };

  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  const capped = Math.min(score, 4) as 0 | 1 | 2 | 3 | 4;

  const map: Record<number, { label: string; color: string }> = {
    0: { label: "Too short", color: "var(--loss-500)" },
    1: { label: "Weak", color: "var(--loss-500)" },
    2: { label: "Fair", color: "var(--warn-500)" },
    3: { label: "Good", color: "var(--brand-500)" },
    4: { label: "Strong", color: "var(--profit-500)" },
  };

  return { score: capped, ...map[capped] };
}

export default function PasswordField({
  name = "password",
  required,
  minLength = 6,
  label,
}: {
  name?: string;
  required?: boolean;
  minLength?: number;
  label?: string;
}) {
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const strength = useMemo(() => evaluateStrength(value), [value]);

  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label ?? "Password"}</span>

      <div className="relative">
        <input
          name={name}
          type={visible ? "text" : "password"}
          required={required}
          minLength={minLength}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="••••••••"
          autoComplete="new-password"
          className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2.5 pr-10 text-sm text-foreground outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition-colors"
          tabIndex={-1}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>

      {/* Strength meter */}
      {value.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-1">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-1 flex-1 rounded-full transition-colors"
                style={{
                  backgroundColor:
                    i <= strength.score ? strength.color : "var(--border-subtle)",
                }}
              />
            ))}
          </div>
          <p className="text-xs font-medium" style={{ color: strength.color }}>
            {strength.label}
          </p>
        </div>
      )}

      {/* Hints */}
      {value.length > 0 && value.length < 6 && (
        <p className="text-xs text-muted">At least 6 characters</p>
      )}
    </label>
  );
}