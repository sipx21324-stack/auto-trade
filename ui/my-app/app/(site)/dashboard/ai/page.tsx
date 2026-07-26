import AIChatSidebar from "@/components/AIChatSidebar";

export default function DashboardAiPage() {
  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <h1 className="shrink-0 border-b border-border-subtle px-4 py-3 text-lg font-semibold lg:hidden">
        AI
      </h1>
      <div className="min-h-0 flex-1 overflow-hidden">
        <AIChatSidebar embedded />
      </div>
    </main>
  );
}
