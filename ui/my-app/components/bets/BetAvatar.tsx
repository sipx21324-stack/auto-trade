import { maskUserId } from "@/lib/bets";

/** Small circular avatar for a bet participant — bot or human. */
export default function BetAvatar({ userId }: { userId: string }) {
  const isBot = userId.startsWith("bot_");
  return (
    <div
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[8px] font-bold text-white ${
        isBot
          ? "bg-gradient-to-br from-brand-500 to-brand-700"
          : "bg-gradient-to-br from-accent-500 to-accent-600"
      }`}
    >
      {isBot ? "B" : maskUserId(userId).charAt(0).toUpperCase()}
    </div>
  );
}

export function BotTag() {
  return (
    <span className="rounded bg-brand-500/10 px-1 py-0.5 text-[8px] font-bold text-brand-600 dark:text-brand-400">
      BOT
    </span>
  );
}
