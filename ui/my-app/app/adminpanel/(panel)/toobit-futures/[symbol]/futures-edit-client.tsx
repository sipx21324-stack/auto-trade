"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  fetchFuturesMarketDetail,
  updateFuturesMarket,
  uploadFuturesMarketIcon,
  type FuturesMarketDetail,
  type Venue,
} from "../../toobit-markets/actions";

export default function FuturesMarketEditClient({
  symbol,
}: {
  symbol: string;
}) {
  const [pending, start] = useTransition();
  const [detail, setDetail] = useState<FuturesMarketDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [iconUrl, setIconUrl] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [visible, setVisible] = useState(true);
  const [adminNote, setAdminNote] = useState("");
  const [preferredVenue, setPreferredVenue] = useState<Venue>("auto");
  const [previewBroken, setPreviewBroken] = useState(false);

  const load = useCallback(() => {
    start(async () => {
      setErr(null);
      const res = await fetchFuturesMarketDetail(symbol);
      if (!res.ok) {
        setErr(res.error);
        setDetail(null);
        return;
      }
      const d = res.data;
      setDetail(d);
      setDisplayName(d.displayName ?? "");
      setIconUrl(d.iconUrl ?? "");
      setDescription(d.description ?? "");
      setWebsite(d.website ?? "");
      setVisible(d.visible !== false);
      setAdminNote(d.adminNote ?? "");
      setPreferredVenue(d.preferredVenue ?? "auto");
      setPreviewBroken(false);
    });
  }, [symbol]);

  useEffect(() => {
    load();
  }, [load]);

  const previewUrl = iconUrl.trim() || detail?.defaultIconUrl || null;

  function save() {
    start(async () => {
      setErr(null);
      setOk(null);
      const res = await updateFuturesMarket(symbol, {
        displayName: displayName.trim() || null,
        iconUrl: iconUrl.trim() || null,
        description: description.trim() || null,
        website: website.trim() || null,
        visible,
        adminNote: adminNote.trim() || null,
        preferredVenue,
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      const reload = res.data?.quoteReload;
      if (reload?.status === "ok") {
        setOk(
          `Saved · quote cache from ${reload.venue}: ${reload.bars1h}×1h bars`,
        );
      } else if (reload?.status === "error") {
        setOk("Saved");
        setErr(`Quote reload failed: ${reload.error ?? "unknown"}`);
      } else {
        setOk("Saved");
      }
      load();
    });
  }

  function useDefaultIcon() {
    setIconUrl("");
    setPreviewBroken(false);
  }

  function onUpload(file: File | null) {
    if (!file) return;
    start(async () => {
      setErr(null);
      setOk(null);
      const fd = new FormData();
      fd.set("file", file);
      const res = await uploadFuturesMarketIcon(symbol, fd);
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      const url = String(res.data?.iconUrl ?? "");
      if (url) setIconUrl(url);
      setOk("Logo uploaded");
      setPreviewBroken(false);
      load();
    });
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <div className="mb-6">
        <Link
          href="/adminpanel/toobit-futures"
          className="text-sm text-zinc-400 transition hover:text-zinc-200"
        >
          ← Back to futures markets
        </Link>
        <h1 className="mt-3 break-all text-2xl font-bold tracking-tight text-zinc-50">
          Edit {symbol}
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Underlying:{" "}
          <span className="text-zinc-300">
            {detail?.underlying ?? "…"}
          </span>
          {detail?.assetClass ? (
            <span className="ms-2 text-zinc-500">· {detail.assetClass}</span>
          ) : null}
        </p>
      </div>

      {err ? (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {err}
        </p>
      ) : null}
      {ok ? (
        <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          {ok}
        </p>
      ) : null}

      {!detail && !err ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : detail ? (
        <div className="space-y-5 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
          <div className="flex items-center gap-4">
            {previewUrl && !previewBroken ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt=""
                className="h-16 w-16 rounded-full bg-white/[0.04] object-cover"
                onError={() => setPreviewBroken(true)}
              />
            ) : (
              <span className="grid h-16 w-16 place-items-center rounded-full bg-white/[0.06] text-sm font-bold text-zinc-400">
                {(detail.underlying || symbol).slice(0, 2)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs text-zinc-500">Logo preview</p>
              <p className="truncate font-mono text-[11px] text-zinc-400">
                {previewUrl ?? "no icon"}
              </p>
            </div>
          </div>

          <label className="block text-xs text-zinc-400">
            Display name
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={detail.underlying || symbol}
              className="mt-1 w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 text-sm text-zinc-100"
            />
          </label>

          <label className="block text-xs text-zinc-400">
            Logo URL
            <input
              value={iconUrl}
              onChange={(e) => {
                setIconUrl(e.target.value);
                setPreviewBroken(false);
              }}
              placeholder={detail.defaultIconUrl ?? "https://… or /uploads/…"}
              className="mt-1 w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 font-mono text-sm text-zinc-100"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={useDefaultIcon}
              className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04]"
            >
              Use CDN default
            </button>
            <label className="cursor-pointer rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04]">
              Upload logo
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => onUpload(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <label className="block text-xs text-zinc-400">
            Website
            <input
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://"
              className="mt-1 w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 text-sm text-zinc-100"
            />
          </label>

          <label className="block text-xs text-zinc-400">
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              className="mt-1 w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 text-sm text-zinc-100"
            />
          </label>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-black/40"
            />
            Visible on public markets
          </label>

          <label className="block text-xs text-zinc-400">
            Admin note
            <textarea
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              rows={2}
              className="mt-1 w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 text-sm text-zinc-100"
            />
          </label>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Venues · Toobit + BingX + MEXC
            </p>
            <dl className="grid gap-2 rounded-lg border border-white/[.08] px-3 py-3 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-zinc-500">Toobit</dt>
                <dd className="font-mono text-zinc-200">
                  {detail.toobitSymbol ?? "—"}
                </dd>
                <dd className="text-zinc-600">{detail.toobitStatus ?? ""}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">BingX</dt>
                <dd className="font-mono text-zinc-200">
                  {detail.bingxSymbol ?? "—"}
                </dd>
                <dd className="text-zinc-600">{detail.bingxStatus ?? ""}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">MEXC</dt>
                <dd className="font-mono text-zinc-200">
                  {detail.mexcSymbol ?? "—"}
                </dd>
                <dd className="text-zinc-600">{detail.mexcStatus ?? ""}</dd>
              </div>
            </dl>
          </div>

          <label className="block text-xs text-zinc-400">
            Preferred execution venue
            <select
              value={preferredVenue}
              onChange={(e) => setPreferredVenue(e.target.value as Venue)}
              className="mt-1 w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 text-sm text-zinc-100"
            >
              <option value="auto">
                Auto → {detail.executionVenue ?? "—"}
              </option>
              <option value="toobit" disabled={!detail.toobitSymbol}>
                Toobit
              </option>
              <option value="bingx" disabled={!detail.bingxSymbol}>
                BingX
              </option>
              <option value="mexc" disabled={!detail.mexcSymbol}>
                MEXC
              </option>
            </select>
          </label>

          <dl className="grid gap-2 rounded-lg border border-white/[.08] px-3 py-3 text-xs text-zinc-400 sm:grid-cols-2">
            <div>
              <dt className="text-zinc-500">Quote</dt>
              <dd className="text-zinc-200">{detail.quoteAsset}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">Multiplier</dt>
              <dd className="font-mono text-zinc-200">
                {detail.contractMultiplier || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500">Status</dt>
              <dd className="text-zinc-200">{detail.status}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">Match</dt>
              <dd className="text-zinc-200">{detail.matchStatus ?? "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-zinc-500">Categories</dt>
              <dd className="text-zinc-200">
                {detail.categories.length
                  ? detail.categories.join(", ")
                  : "—"}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save changes"}
          </button>
        </div>
      ) : null}
    </main>
  );
}
