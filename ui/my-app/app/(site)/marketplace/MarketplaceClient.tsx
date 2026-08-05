"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  cloneStrategy,
  likeStrategy,
  listMarketplace,
  publishStrategy,
} from "@/lib/lean-ai";
import { useLanguage } from "@/lib/i18n/context";

type Listing = Awaited<ReturnType<typeof listMarketplace>>[number];

export default function MarketplaceClient() {
  const { lang } = useLanguage();
  const fa = lang === "fa" || lang === "ar";
  const params = useSearchParams();
  const publishRun = params.get("publish");

  const [items, setItems] = useState<Listing[]>([]);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    try {
      setItems(await listMarketplace(40));
    } catch {
      setItems([]);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function publish() {
    if (!publishRun || !title.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      await publishStrategy({
        title: title.trim(),
        leanRunId: Number(publishRun),
        description: desc || undefined,
      });
      setMsg(fa ? "منتشر شد." : "Published.");
      setTitle("");
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <header className="mb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
          CELORAX
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold text-white">
          {fa ? "مارکت‌پلیس استراتژی" : "Strategy Marketplace"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-500">
          {fa
            ? "استراتژی‌های Lean را منتشر کن، لایک بزن یا کلون بگیر."
            : "Publish, like, or clone Lean strategies."}
        </p>
      </header>

      {publishRun ? (
        <section className="mb-8 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <h2 className="text-sm font-medium text-emerald-300">
            {fa ? `انتشار run #${publishRun}` : `Publish run #${publishRun}`}
          </h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={fa ? "عنوان" : "Title"}
            className="mt-3 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
          />
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder={fa ? "توضیح (اختیاری)" : "Description (optional)"}
            rows={2}
            className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
          />
          <button
            type="button"
            disabled={busy || !title.trim()}
            onClick={() => void publish()}
            className="mt-3 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"
          >
            {fa ? "انتشار عمومی" : "Publish public"}
          </button>
          {msg ? <p className="mt-2 text-sm text-zinc-300">{msg}</p> : null}
        </section>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {items.length === 0 ? (
          <p className="text-sm text-zinc-500 col-span-full">
            {fa ? "هنوز استراتژی عمومی‌ای نیست." : "No public listings yet."}
          </p>
        ) : (
          items.map((it) => (
            <article
              key={it.id}
              className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4"
            >
              <h3 className="font-medium text-white">{it.title}</h3>
              <p className="mt-1 text-xs text-zinc-500">
                {it.symbol} · ❤ {it.likes} · clones {it.clones}
              </p>
              {it.description ? (
                <p className="mt-2 text-sm text-zinc-400 line-clamp-3">
                  {it.description}
                </p>
              ) : null}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-300"
                  onClick={() => void likeStrategy(it.id).then(refresh)}
                >
                  Like
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-300"
                  onClick={() =>
                    void cloneStrategy(it.id)
                      .then(() => setMsg(fa ? "کلون شد." : "Cloned."))
                      .then(refresh)
                  }
                >
                  Clone
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
