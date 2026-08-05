"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";

export default function KnowledgeAdminPage() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tags, setTags] = useState("guide,rules");
  const [locale, setLocale] = useState<"fa" | "en" | "both">("fa");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upsert() {
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await api.post("/ai/knowledge/upsert", {
        docs: [
          {
            title,
            body,
            locale,
            tags: tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          },
        ],
      });
      setMsg(`Upserted ${data.upserted}`);
      setTitle("");
      setBody("");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function ingestNews() {
    setBusy(true);
    try {
      const { data } = await api.post("/ai/knowledge/ingest-news", {
        limit: 25,
      });
      setMsg(JSON.stringify(data));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-6 text-zinc-200">
      <h1 className="text-2xl font-semibold text-white">AI Knowledge / RAG</h1>
      <p className="mt-2 text-sm text-zinc-500">
        Add articles, guides, and exchange rules into Qdrant. Also ingest latest
        news vectors.
      </p>

      <div className="mt-6 space-y-3 rounded-2xl border border-white/10 bg-[#111] p-4">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm"
        />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Body / article content"
          rows={8}
          className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm"
        />
        <div className="flex flex-wrap gap-2">
          <select
            value={locale}
            onChange={(e) => setLocale(e.target.value as "fa" | "en" | "both")}
            className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm"
          >
            <option value="fa">fa</option>
            <option value="en">en</option>
            <option value="both">both</option>
          </select>
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="tags comma-separated"
            className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || !title.trim() || !body.trim()}
            onClick={() => void upsert()}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"
          >
            Upsert to Qdrant
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void ingestNews()}
            className="rounded-xl border border-white/15 px-4 py-2 text-sm"
          >
            Ingest latest news
          </button>
        </div>
        {msg ? <p className="text-sm text-zinc-400">{msg}</p> : null}
      </div>
    </div>
  );
}
