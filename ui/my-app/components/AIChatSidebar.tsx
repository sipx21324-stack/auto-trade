"use client";

import { useState, useRef, useEffect, FormEvent } from "react";
import QuantLogs from "./QuantLogs";
import SignalForecast from "./SignalForecast";
import { useSignalEvents, type SignalAlarm } from "@/lib/useSignalEvents";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
};

export default function AIChatSidebar() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content: "سلام! من دستیار هوش مصنوعی Auto Trade هستم. چطور می‌تونم کمکتون کنم؟",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { alarms } = useSignalEvents();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    // Simulated AI response — replace with actual API call
    setTimeout(() => {
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: getAIResponse(userMessage.content),
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, aiMessage]);
      setIsLoading(false);
      inputRef.current?.focus();
    }, 1000);
  };

  return (
    <aside className="order-3 flex flex-col bg-surface shadow-sm sm:w-80 lg:w-96 overflow-hidden">

      {/* Alarm Banner — forming candle HA color change detected */}
      {alarms.length > 0 && (
        <div className="shrink-0 space-y-1.5 border-b border-border px-4 pt-3 pb-2">
          {alarms.map((alarm) => (
            <AlarmCard key={alarm.resolution} alarm={alarm} />
          ))}
        </div>
      )}

      {/* Quant Logs */}
      <div className="flex-1 min-h-0">
        <QuantLogs />
      </div>

      {/* Signal Forecast — per-timeframe prediction */}
      <SignalForecast />

      {/* Header */}
      <div className="flex items-center gap-3 border-b border-border px-5 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500 text-white">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <path d="M12 2a7 7 0 0 1 7 7c0 2.4-1.2 4.5-3 5.7V17a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-2.3C6.2 13.5 5 11.4 5 9a7 7 0 0 1 7-7z" />
            <path d="M9 21h6" />
            <path d="M10 17v4" />
            <path d="M14 17v4" />
            <circle cx="12" cy="9" r="2" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-foreground">چت با هوش مصنوعی</h2>
          <p className="text-xs text-muted">دستیار معاملاتی</p>
        </div>
        <span className="mr-auto flex h-2 w-2 rounded-full bg-green-500" title="آنلاین" />
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === "user" ? "justify-start" : "justify-end"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-brand-500 text-white rounded-br-md"
                  : "bg-surface-sunken text-foreground rounded-bl-md"
              }`}
              dir="rtl"
            >
              {msg.content}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-end">
            <div className="rounded-2xl rounded-bl-md bg-surface-sunken px-4 py-3">
              <div className="flex gap-1.5">
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:0ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:150ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:300ms]" />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

    </aside>
  );
}

/* ─── Alarm Card ──────────────────────────────────────────────────────── */

function AlarmCard({ alarm }: { alarm: SignalAlarm }) {
  const [elapsed, setElapsed] = useState(0);
  const isBuy = alarm.signalType === "BUY";

  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setElapsed(Date.now() - start), 1000);
    return () => clearInterval(t);
  }, []);

  const resolutionMin = parseInt(alarm.resolution, 10) || 30;
  const totalMs = resolutionMin * 60 * 1000;
  const candleStart = new Date(alarm.candleTime).getTime();
  const remaining = Math.max(0, totalMs - (Date.now() - candleStart));
  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);

  return (
    <div className="animate-pulse rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
        <span className="text-[11px] font-bold text-amber-400">
          ALERT {alarm.resolution}m
        </span>
        <span
          className={`ml-auto rounded px-1.5 py-0.5 text-[9px] font-bold ${
            isBuy
              ? "bg-green-500/20 text-green-400"
              : "bg-red-500/20 text-red-400"
          }`}
        >
          {alarm.signalType}
        </span>
      </div>
      <p className="mt-1 text-[10px] text-amber-300/80">
        HA color changing — candle closing in {mins}:{secs.toString().padStart(2, "0")}
      </p>
      <p className="text-[10px] text-amber-300/60">
        Price: ${alarm.price.toLocaleString()}
      </p>
    </div>
  );
}

/** Placeholder AI responses — replace with real API integration */
function getAIResponse(input: string): string {
  const lower = input.toLowerCase();
  if (lower.includes("قیمت") || lower.includes("price"))
    return "قیمت فعلی BTC/USDT در حال حاضر در محدوده‌ای نوسان می‌کنه. برای اطلاعات دقیق‌تر، نمودار سمت چپ رو بررسی کنید.";
  if (lower.includes("خرید") || lower.includes("buy"))
    return "پیشنهاد می‌کنم قبل از خرید، سیگنال‌های فعال رو بررسی کنید و از مدیریت سرمایه مناسب استفاده کنید.";
  if (lower.includes("فروش") || lower.includes("sell"))
    return "برای فروش، بهتره اول حد سود و حد ضرر خودتون رو مشخص کنید. می‌تونید از پنل معاملاتی استفاده کنید.";
  return "متوجه شدم. لطفاً سوال خودتون رو دقیق‌تر مطرح کنید تا بتونم بهتر کمکتون کنم.";
}
