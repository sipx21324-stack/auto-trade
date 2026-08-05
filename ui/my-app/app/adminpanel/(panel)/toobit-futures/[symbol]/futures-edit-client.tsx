"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  aiCompleteFuturesMarket,
  fetchFuturesMarketDetail,
  syncFuturesCoinFundamentals,
  updateFuturesMarket,
  uploadFuturesMarketIcon,
  type FuturesMarketDetail,
  type Venue,
} from "../../toobit-markets/actions";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-xs text-zinc-400">
      <span className="flex items-baseline justify-between gap-2">
        <span>{label}</span>
        {hint ? <span className="text-[10px] text-zinc-600">{hint}</span> : null}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-white/[.08] bg-black/20 px-3 py-2">
      <dt className="text-[10px] uppercase tracking-wide text-zinc-500">
        {label}
      </dt>
      <dd className="mt-0.5 font-mono text-[12px] text-zinc-100" dir="ltr">
        {value ?? "—"}
      </dd>
    </div>
  );
}

function fmtUsd(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T USDT`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B USDT`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M USDT`;
  return `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT`;
}

function fmtNum(n: number | null | undefined, max = 4) {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { maximumFractionDigits: max });
}

const inputClass =
  "w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-emerald-500/40";

type TabId = "coin" | "rules" | "ops";

export default function FuturesMarketEditClient({
  symbol,
}: {
  symbol: string;
}) {
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<TabId>("coin");
  const [detail, setDetail] = useState<FuturesMarketDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [shortTagline, setShortTagline] = useState("");
  const [iconUrl, setIconUrl] = useState("");
  const [descriptionFa, setDescriptionFa] = useState("");
  const [descriptionEn, setDescriptionEn] = useState("");
  const [website, setWebsite] = useState("");
  const [whitepaperUrl, setWhitepaperUrl] = useState("");
  const [twitterUrl, setTwitterUrl] = useState("");
  const [telegramUrl, setTelegramUrl] = useState("");
  const [explorerUrl, setExplorerUrl] = useState("");
  const [coingeckoId, setCoingeckoId] = useState("");
  const [visible, setVisible] = useState(true);
  const [adminNote, setAdminNote] = useState("");
  const [preferredVenue, setPreferredVenue] = useState<Venue>("auto");
  const [previewBroken, setPreviewBroken] = useState(false);

  const [priceTickSize, setPriceTickSize] = useState("");
  const [pricePrecision, setPricePrecision] = useState("");
  const [minTradeQty, setMinTradeQty] = useState("");
  const [qtyPrecision, setQtyPrecision] = useState("");
  const [minTradeValue, setMinTradeValue] = useState("");
  const [maxLeverage, setMaxLeverage] = useState("");
  const [fundingIntervalHours, setFundingIntervalHours] = useState("");
  const [indexPriceSources, setIndexPriceSources] = useState("");

  const applyDetail = useCallback((d: FuturesMarketDetail) => {
    setDetail(d);
    setDisplayName(d.displayName ?? d.coin?.name ?? "");
    setShortTagline(d.shortTagline ?? d.coin?.shortTagline ?? "");
    setIconUrl(d.iconUrl ?? d.coin?.iconUrl ?? "");
    const fa =
      d.descriptionFa ??
      d.coin?.descriptionFa ??
      (d.description && /[\u0600-\u06FF]/.test(d.description)
        ? d.description
        : "") ??
      "";
    const en =
      d.descriptionEn ??
      d.coin?.descriptionEn ??
      (d.description && !/[\u0600-\u06FF]/.test(d.description)
        ? d.description
        : d.coin?.description && !/[\u0600-\u06FF]/.test(d.coin.description)
          ? d.coin.description
          : "") ??
      "";
    setDescriptionFa(fa);
    setDescriptionEn(en);
    setWebsite(d.website ?? d.coin?.website ?? "");
    setWhitepaperUrl(d.whitepaperUrl ?? d.coin?.whitepaperUrl ?? "");
    setTwitterUrl(d.twitterUrl ?? d.coin?.twitterUrl ?? "");
    setTelegramUrl(d.telegramUrl ?? d.coin?.telegramUrl ?? "");
    setExplorerUrl(d.explorerUrl ?? d.coin?.explorerUrl ?? "");
    setCoingeckoId(d.coingeckoId ?? d.coin?.coingeckoId ?? "");
    setVisible(d.visible !== false);
    setAdminNote(d.adminNote ?? "");
    setPreferredVenue(d.preferredVenue ?? "auto");
    setPreviewBroken(false);
    setPriceTickSize(
      d.priceTickSize != null ? String(d.priceTickSize) : "",
    );
    setPricePrecision(
      d.pricePrecision != null ? String(d.pricePrecision) : "",
    );
    setMinTradeQty(d.minTradeQty != null ? String(d.minTradeQty) : "");
    setQtyPrecision(d.qtyPrecision != null ? String(d.qtyPrecision) : "");
    setMinTradeValue(
      d.minTradeValue != null ? String(d.minTradeValue) : "",
    );
    setMaxLeverage(d.maxLeverage != null ? String(d.maxLeverage) : "");
    setFundingIntervalHours(
      d.fundingIntervalHours != null ? String(d.fundingIntervalHours) : "",
    );
    setIndexPriceSources(d.indexPriceSources ?? "");
  }, []);

  const load = useCallback(() => {
    start(async () => {
      setErr(null);
      const res = await fetchFuturesMarketDetail(symbol);
      if (!res.ok) {
        setErr(res.error);
        setDetail(null);
        return;
      }
      applyDetail(res.data);
    });
  }, [symbol, applyDetail]);

  useEffect(() => {
    load();
  }, [load]);

  const previewUrl =
    iconUrl.trim() || detail?.defaultIconUrl || detail?.resolvedIconUrl || null;

  const fund =
    detail?.coinFundamentals ??
    (detail?.coin
      ? {
          marketCapRank: detail.coin.marketCapRank ?? null,
          circulatingMarketCap: detail.coin.circulatingMarketCap ?? null,
          fullyDilutedMarketCap: detail.coin.fullyDilutedMarketCap ?? null,
          marketDominance: detail.coin.marketDominance ?? null,
          circulatingSupply: detail.coin.circulatingSupply ?? null,
          maxSupply: detail.coin.maxSupply ?? null,
          totalSupply: detail.coin.totalSupply ?? null,
          ath: detail.coin.ath ?? null,
          atl: detail.coin.atl ?? null,
          genesisDate: detail.coin.genesisDate ?? null,
          fundamentalsSyncedAt: detail.coin.fundamentalsSyncedAt ?? null,
        }
      : null);

  function numOrNull(raw: string): number | null {
    const t = raw.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  function save() {
    start(async () => {
      setErr(null);
      setOk(null);
      const res = await updateFuturesMarket(symbol, {
        displayName: displayName.trim() || null,
        shortTagline: shortTagline.trim() || null,
        iconUrl: iconUrl.trim() || null,
        descriptionFa: descriptionFa.trim() || null,
        descriptionEn: descriptionEn.trim() || null,
        description: descriptionFa.trim() || descriptionEn.trim() || null,
        website: website.trim() || null,
        whitepaperUrl: whitepaperUrl.trim() || null,
        twitterUrl: twitterUrl.trim() || null,
        telegramUrl: telegramUrl.trim() || null,
        explorerUrl: explorerUrl.trim() || null,
        coingeckoId: coingeckoId.trim() || null,
        visible,
        adminNote: adminNote.trim() || null,
        preferredVenue,
        syncCoinInfo: true,
        priceTickSize: numOrNull(priceTickSize),
        pricePrecision: numOrNull(pricePrecision),
        minTradeQty: numOrNull(minTradeQty),
        qtyPrecision: numOrNull(qtyPrecision),
        minTradeValue: numOrNull(minTradeValue),
        maxLeverage: numOrNull(maxLeverage),
        fundingIntervalHours: numOrNull(fundingIntervalHours),
        indexPriceSources: indexPriceSources.trim() || null,
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setOk("Saved · Coin Info + Trading Rules");
      load();
    });
  }

  function runAiFill() {
    start(async () => {
      setErr(null);
      setOk(null);
      const res = await aiCompleteFuturesMarket(symbol);
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      applyDetail(res.data);
      setOk("AI فیلدهای خالی را پر کرد. ذخیره را بزن.");
    });
  }

  function syncFund() {
    start(async () => {
      setErr(null);
      setOk(null);
      const res = await syncFuturesCoinFundamentals(symbol);
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      applyDetail(res.data);
      setOk("CoinGecko fundamentals synced");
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
      if (url) {
        setIconUrl(url);
        setPreviewBroken(false);
      }
      setOk("لوگو ذخیره شد");
      load();
    });
  }

  const tabs: { id: TabId; label: string }[] = [
    { id: "coin", label: "Coin Info" },
    { id: "rules", label: "Trading Rules" },
    { id: "ops", label: "عملیات" },
  ];

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10" dir="rtl">
      <div className="mb-6">
        <Link
          href="/adminpanel/toobit-futures"
          className="text-sm text-zinc-400 transition hover:text-zinc-200"
        >
          ← بازگشت به فیوچرز
        </Link>
        <h1 className="mt-3 break-all text-2xl font-bold tracking-tight text-zinc-50">
          ویرایش {symbol}
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Underlying:{" "}
          <span className="text-zinc-300">{detail?.underlying ?? "…"}</span>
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
        <div className="space-y-6">
          <div className="flex gap-1 border-b border-white/[.08] pb-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === t.id
                    ? "bg-white/[.1] text-white"
                    : "text-zinc-500 hover:text-zinc-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "coin" ? (
            <div className="space-y-6">
              <section className="space-y-4 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="text-sm font-semibold text-zinc-200">
                    هویت و لوگو
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={syncFund}
                      className="rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-400/20 disabled:opacity-50"
                    >
                      {pending ? "…" : "Sync CoinGecko"}
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={runAiFill}
                      className="rounded-lg border border-violet-400/30 bg-violet-400/10 px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-400/20 disabled:opacity-50"
                    >
                      {pending ? "AI…" : "AI fill"}
                    </button>
                  </div>
                </div>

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
                    <p className="text-xs text-zinc-500">پیش‌نمایش لوگو</p>
                    <p
                      className="truncate font-mono text-[11px] text-zinc-400"
                      dir="ltr"
                    >
                      {previewUrl ?? "no icon"}
                    </p>
                  </div>
                </div>

                <Field label="نام نمایشی (Display name)">
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={detail.underlying || symbol}
                    className={inputClass}
                  />
                </Field>
                <Field label="تگ‌لاین کوتاه">
                  <input
                    value={shortTagline}
                    onChange={(e) => setShortTagline(e.target.value)}
                    maxLength={240}
                    className={inputClass}
                  />
                </Field>
                <Field label="Logo URL">
                  <input
                    dir="ltr"
                    value={iconUrl}
                    onChange={(e) => {
                      setIconUrl(e.target.value);
                      setPreviewBroken(false);
                    }}
                    className={`${inputClass} font-mono`}
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={useDefaultIcon}
                    className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04]"
                  >
                    پاک کردن URL
                  </button>
                  <label className="cursor-pointer rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04]">
                    آپلود لوگو
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => onUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
                <Field label="CoinGecko ID">
                  <input
                    dir="ltr"
                    value={coingeckoId}
                    onChange={(e) => setCoingeckoId(e.target.value)}
                    placeholder="bitcoin"
                    className={`${inputClass} font-mono`}
                  />
                </Field>
              </section>

              <section className="space-y-3 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-zinc-200">
                    Fundamentals · آمار بازار
                  </h2>
                  {fund?.fundamentalsSyncedAt ? (
                    <span className="text-[10px] text-zinc-600">
                      synced{" "}
                      {new Date(fund.fundamentalsSyncedAt).toLocaleString()}
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-400/80">
                      هنوز sync نشده — Sync CoinGecko
                    </span>
                  )}
                </div>
                <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <Stat label="Market Cap Ranking" value={fund?.marketCapRank != null ? `#${fund.marketCapRank}` : "—"} />
                  <Stat label="Circulating Market Cap" value={fmtUsd(fund?.circulatingMarketCap)} />
                  <Stat label="Fully Diluted Market Cap" value={fmtUsd(fund?.fullyDilutedMarketCap)} />
                  <Stat
                    label="Market Dominance"
                    value={
                      fund?.marketDominance != null
                        ? `${fund.marketDominance.toFixed(2)}%`
                        : "—"
                    }
                  />
                  <Stat label="Circulating Supply" value={fmtNum(fund?.circulatingSupply, 0)} />
                  <Stat label="Maximum Supply" value={fmtNum(fund?.maxSupply, 0)} />
                  <Stat label="Total Supply" value={fmtNum(fund?.totalSupply, 0)} />
                  <Stat label="All Time High" value={fmtUsd(fund?.ath)} />
                  <Stat label="All Time Low" value={fmtUsd(fund?.atl)} />
                  <Stat
                    label="Issuance Date"
                    value={
                      fund?.genesisDate
                        ? new Date(fund.genesisDate).toLocaleString()
                        : "—"
                    }
                  />
                </dl>
              </section>

              <section className="space-y-4 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
                <h2 className="text-sm font-semibold text-zinc-200">Intro</h2>
                <Field label="توضیح فارسی">
                  <textarea
                    value={descriptionFa}
                    onChange={(e) => setDescriptionFa(e.target.value)}
                    rows={5}
                    dir="rtl"
                    className={inputClass}
                  />
                </Field>
                <Field label="English">
                  <textarea
                    value={descriptionEn}
                    onChange={(e) => setDescriptionEn(e.target.value)}
                    rows={5}
                    dir="ltr"
                    className={inputClass}
                  />
                </Field>
              </section>

              <section className="space-y-4 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Relevant Links
                </h2>
                <Field label="Official website">
                  <input dir="ltr" value={website} onChange={(e) => setWebsite(e.target.value)} className={inputClass} />
                </Field>
                <Field label="White Paper">
                  <input dir="ltr" value={whitepaperUrl} onChange={(e) => setWhitepaperUrl(e.target.value)} className={inputClass} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Twitter / X">
                    <input dir="ltr" value={twitterUrl} onChange={(e) => setTwitterUrl(e.target.value)} className={inputClass} />
                  </Field>
                  <Field label="Telegram">
                    <input dir="ltr" value={telegramUrl} onChange={(e) => setTelegramUrl(e.target.value)} className={inputClass} />
                  </Field>
                </div>
                <Field label="Explorer">
                  <input dir="ltr" value={explorerUrl} onChange={(e) => setExplorerUrl(e.target.value)} className={inputClass} />
                </Field>
              </section>
            </div>
          ) : null}

          {tab === "rules" ? (
            <div className="space-y-6">
              <section className="space-y-4 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Contract Info · Trading Rules
                </h2>
                <p className="text-[11px] text-zinc-500">
                  مثل BingX: مشخصات قرارداد، تیک سایز، حداقل معامله، فاندینگ و اهرم.
                  خالی بگذارید تا پیش‌فرض هوشمند پر شود.
                </p>
                <dl className="grid gap-2 sm:grid-cols-2">
                  <Stat label="Contract" value={detail.tradingRules?.contract ?? `${detail.underlying}${detail.quoteAsset}`} />
                  <Stat label="Contract Type" value="Perpetual Futures" />
                  <Stat label="Settlement Currency" value={detail.quoteAsset} />
                  <Stat label="Multiplier" value={detail.contractMultiplier || "—"} />
                </dl>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Source of Index Price">
                    <input
                      dir="ltr"
                      value={indexPriceSources}
                      onChange={(e) => setIndexPriceSources(e.target.value)}
                      placeholder="BINANCE, OKX, BYBIT"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Price Precision">
                    <input
                      dir="ltr"
                      value={pricePrecision}
                      onChange={(e) => setPricePrecision(e.target.value)}
                      placeholder="1"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field label="Min. Tick Size">
                    <input
                      dir="ltr"
                      value={priceTickSize}
                      onChange={(e) => setPriceTickSize(e.target.value)}
                      placeholder="0.1"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field label="Min. Trade Amount">
                    <input
                      dir="ltr"
                      value={minTradeQty}
                      onChange={(e) => setMinTradeQty(e.target.value)}
                      placeholder="0.0001"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field label="Qty Precision">
                    <input
                      dir="ltr"
                      value={qtyPrecision}
                      onChange={(e) => setQtyPrecision(e.target.value)}
                      placeholder="4"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field label="Min. Trade Value (USDT)">
                    <input
                      dir="ltr"
                      value={minTradeValue}
                      onChange={(e) => setMinTradeValue(e.target.value)}
                      placeholder="2"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field label="Funding Interval (hours)">
                    <input
                      dir="ltr"
                      value={fundingIntervalHours}
                      onChange={(e) => setFundingIntervalHours(e.target.value)}
                      placeholder="8"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field label="Max Leverage">
                    <input
                      dir="ltr"
                      value={maxLeverage}
                      onChange={(e) => setMaxLeverage(e.target.value)}
                      placeholder="125"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                </div>
              </section>

              <section className="space-y-3 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
                <h2 className="text-sm font-semibold text-zinc-200">PnL Formulas</h2>
                <div className="space-y-2 text-[12px] text-zinc-400" dir="ltr">
                  <p>
                    <span className="text-zinc-500">Unrealized Long:</span>{" "}
                    {detail.tradingRules?.unrealizedPnlFormula.long}
                  </p>
                  <p>
                    <span className="text-zinc-500">Unrealized Short:</span>{" "}
                    {detail.tradingRules?.unrealizedPnlFormula.short}
                  </p>
                  <p>
                    <span className="text-zinc-500">Closed Long:</span>{" "}
                    {detail.tradingRules?.closedPnlFormula.long}
                  </p>
                  <p>
                    <span className="text-zinc-500">Closed Short:</span>{" "}
                    {detail.tradingRules?.closedPnlFormula.short}
                  </p>
                </div>
              </section>
            </div>
          ) : null}

          {tab === "ops" ? (
            <section className="space-y-4 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
              <h2 className="text-sm font-semibold text-zinc-200">عملیات</h2>
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={(e) => setVisible(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-black/40"
                />
                Visible on public markets
              </label>
              <Field label="Admin note">
                <textarea
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  rows={2}
                  className={inputClass}
                />
              </Field>
              <dl className="grid gap-2 rounded-lg border border-white/[.08] px-3 py-3 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-zinc-500">Toobit</dt>
                  <dd className="font-mono text-zinc-200" dir="ltr">
                    {detail.toobitSymbol ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">BingX</dt>
                  <dd className="font-mono text-zinc-200" dir="ltr">
                    {detail.bingxSymbol ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">MEXC</dt>
                  <dd className="font-mono text-zinc-200" dir="ltr">
                    {detail.mexcSymbol ?? "—"}
                  </dd>
                </div>
              </dl>
              <Field label="Preferred execution venue">
                <select
                  value={preferredVenue}
                  onChange={(e) => setPreferredVenue(e.target.value as Venue)}
                  className={inputClass}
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
              </Field>
            </section>
          ) : null}

          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {pending ? "Saving…" : "ذخیره تغییرات"}
          </button>
        </div>
      ) : null}
    </main>
  );
}
