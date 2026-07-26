import TelegramWebAppBoot from "@/components/mini/TelegramWebAppBoot";
import MiniBottomNav from "@/components/mini/MiniBottomNav";

export const metadata = {
  title: "CELORAX Mini",
  description: "Simple mobile trading desk",
};

export default function MiniLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#0b0d12] text-white antialiased">
      <TelegramWebAppBoot>
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-1 flex-col">
          <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
          <MiniBottomNav />
        </div>
      </TelegramWebAppBoot>
    </div>
  );
}
