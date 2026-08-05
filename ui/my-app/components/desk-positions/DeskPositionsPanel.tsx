"use client";

import { useRouter } from "next/navigation";
import type { Position } from "@/lib/types";
import { t, type Lang } from "@/lib/i18n/register";
import type { PositionRow } from "@/components/workspace/desk/DeskRuntimeContext";

function parseOptionalPrice(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export default function DeskPositionsPanel({
  lang,
  basePath,
  futuresSymbol,
  positionSymbol,
  baseAsset,
  positionsTab,
  setPositionsTab,
  positions,
  positionHistory,
  positionRows,
  totalUnreal,
  historyRealized,
  draftLevels,
  setDraftLevel,
  savingLevelsId,
  closingId,
  onClose,
  onSaveLevels,
  positionMatchesContract,
  fmtPrice,
  fmtQty,
  fmtSigned,
  sanitizeDecimal,
}: {
  lang: Lang;
  basePath: string;
  futuresSymbol: string;
  positionSymbol: string;
  baseAsset: string;
  positionsTab: "open" | "history";
  setPositionsTab: (tab: "open" | "history") => void;
  positions: Position[];
  positionHistory: Position[];
  positionRows: PositionRow[];
  totalUnreal: number;
  historyRealized: number;
  draftLevels: (pos: Position) => { sl: string; tp: string };
  setDraftLevel: (
    posId: number,
    field: "sl" | "tp",
    value: string,
    pos: Position,
  ) => void;
  savingLevelsId: number | null;
  closingId: number | null;
  onClose: (pos: Position) => void;
  onSaveLevels: (pos: Position) => void;
  positionMatchesContract: (positionSymbol: string, contract: string) => boolean;
  fmtPrice: (n: number) => string;
  fmtQty: (n: number, max?: number) => string;
  fmtSigned: (n: number, max?: number) => string;
  sanitizeDecimal: (raw: string) => string;
}) {
  const router = useRouter();

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-[#0c0c0e]">
      <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0a0a0c] px-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPositionsTab("open")}
            className={`inline-flex h-7 items-center rounded-sm px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
              positionsTab === "open"
                ? "bg-white/[0.08] text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t(lang, "practice.positions")}
            <span className="ms-1.5 font-mono tabular-nums text-zinc-400">
              {positions.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setPositionsTab("history")}
            className={`inline-flex h-7 items-center rounded-sm px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
              positionsTab === "history"
                ? "bg-white/[0.08] text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t(lang, "practice.history")}
            <span className="ms-1.5 font-mono tabular-nums text-zinc-400">
              {positionHistory.length}
            </span>
          </button>
          <span className="ms-2 hidden text-[10px] uppercase tracking-wide text-zinc-600 sm:inline">
            {t(lang, "practice.isolated")} · USDT-M
          </span>
        </div>
        <div className="flex items-center gap-3">
          {positionsTab === "open" && positions.length > 0 && (
            <div className="flex items-baseline gap-1.5">
              <span className="text-[9px] uppercase tracking-wide text-zinc-600">
                {t(lang, "practice.unrealized")}
              </span>
              <span
                className={`font-mono text-[12px] font-semibold tabular-nums ${
                  totalUnreal >= 0 ? "text-brand-400" : "text-loss-500"
                }`}
              >
                {fmtSigned(totalUnreal, 2)} USDT
              </span>
            </div>
          )}
          {positionsTab === "history" && positionHistory.length > 0 && (
            <div className="flex items-baseline gap-1.5">
              <span className="text-[9px] uppercase tracking-wide text-zinc-600">
                {t(lang, "practice.realized")}
              </span>
              <span
                className={`font-mono text-[12px] font-semibold tabular-nums ${
                  historyRealized >= 0 ? "text-brand-400" : "text-loss-500"
                }`}
              >
                {fmtSigned(historyRealized, 2)} USDT
              </span>
            </div>
          )}
        </div>
      </div>

      {positionsTab === "open" ? (
        positions.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-8">
            <p className="text-[12px] text-zinc-500">
              {t(lang, "practice.noPositions")}
            </p>
            <p className="text-[11px] text-zinc-700">
              {t(lang, "practice.noPositionsHint")}
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto scroll-thin">
            <table className="w-full min-w-[1100px] border-collapse text-start text-[12px]">
              <thead className="sticky top-0 z-10 bg-[#111114] text-[9px] uppercase tracking-[0.06em] text-zinc-500">
                <tr className="border-b border-white/[0.06]">
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.contracts")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.size")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.entry")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.mark")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.margin")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.stopLoss")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.takeProfit")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.estLiq")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.pnl")} / {t(lang, "practice.roe")}
                  </th>
                  <th className="px-3 py-2 font-medium text-end">
                    {t(lang, "practice.actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {positionRows.map(
                  ({
                    pos,
                    entry,
                    q,
                    lev,
                    posMargin,
                    unreal,
                    roe,
                    liq,
                    notionalPos,
                    markPx,
                    base,
                    contract,
                  }) => {
                    const positive = (unreal ?? 0) >= 0;
                    const symLabel = String(pos.symbol ?? positionSymbol);
                    const draft = draftLevels(pos);
                    const savedSl =
                      pos.stopLoss != null && Number(pos.stopLoss) > 0
                        ? Number(pos.stopLoss)
                        : null;
                    const savedTp =
                      pos.takeProfit != null && Number(pos.takeProfit) > 0
                        ? Number(pos.takeProfit)
                        : null;
                    const draftSl = parseOptionalPrice(draft.sl);
                    const draftTp = parseOptionalPrice(draft.tp);
                    const dirty =
                      draftSl !== savedSl ||
                      draftTp !== savedTp ||
                      (draft.sl.trim() === "") !== (savedSl == null) ||
                      (draft.tp.trim() === "") !== (savedTp == null);
                    const saving = savingLevelsId === pos.id;
                    const onActiveChart = positionMatchesContract(
                      String(pos.symbol ?? ""),
                      futuresSymbol,
                    );
                    return (
                      <tr
                        key={pos.id}
                        className="border-b border-white/[0.04] text-zinc-200 transition hover:bg-white/[0.025]"
                      >
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (onActiveChart) return;
                                router.replace(
                                  `${basePath}?symbol=${encodeURIComponent(contract)}`,
                                );
                              }}
                              className={`text-start font-medium tracking-wide transition ${
                                onActiveChart
                                  ? "text-brand-400"
                                  : "text-zinc-100 hover:text-white"
                              }`}
                              title={t(lang, "practice.switchSymbol")}
                            >
                              {symLabel}
                            </button>
                            <span className="flex items-center gap-1.5">
                              <span
                                className={`inline-flex h-5 items-center rounded-sm px-1.5 text-[10px] font-bold uppercase ${
                                  pos.side === "long"
                                    ? "bg-brand-500/15 text-brand-400"
                                    : "bg-loss-500/15 text-loss-500"
                                }`}
                              >
                                {pos.side === "long"
                                  ? t(lang, "practice.long")
                                  : t(lang, "practice.short")}
                              </span>
                              <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                                {lev}x
                              </span>
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono tabular-nums text-zinc-100">
                            {fmtQty(q, 6)}{" "}
                            <span className="text-zinc-500">{base}</span>
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-600">
                            ≈ ${fmtQty(notionalPos, 2)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {fmtPrice(entry)}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-400">
                          {markPx > 0 ? fmtPrice(markPx) : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-300">
                          {fmtQty(posMargin, 2)}{" "}
                          <span className="text-zinc-600">USDT</span>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={draft.sl}
                            onChange={(e) =>
                              setDraftLevel(
                                pos.id,
                                "sl",
                                sanitizeDecimal(e.target.value),
                                pos,
                              )
                            }
                            placeholder="—"
                            className="h-8 w-[7.5rem] rounded-sm border border-loss-500/20 bg-[#09090b] px-2 font-mono text-[11px] tabular-nums text-loss-500 outline-none placeholder:text-zinc-700 focus:border-loss-500/50"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={draft.tp}
                            onChange={(e) =>
                              setDraftLevel(
                                pos.id,
                                "tp",
                                sanitizeDecimal(e.target.value),
                                pos,
                              )
                            }
                            placeholder="—"
                            className="h-8 w-[7.5rem] rounded-sm border border-brand-500/20 bg-[#09090b] px-2 font-mono text-[11px] tabular-nums text-brand-400 outline-none placeholder:text-zinc-700 focus:border-brand-500/50"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-amber-400/85">
                          {liq != null ? fmtPrice(liq) : "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <div
                            className={`font-mono text-[12px] font-semibold tabular-nums ${
                              positive ? "text-brand-400" : "text-loss-500"
                            }`}
                          >
                            {unreal == null
                              ? "—"
                              : `${fmtSigned(unreal, 2)} USDT`}
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                              positive
                                ? "text-brand-400/70"
                                : "text-loss-500/70"
                            }`}
                          >
                            {roe == null ? "—" : `${fmtSigned(roe, 2)}%`}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={!dirty || saving}
                              onClick={() => void onSaveLevels(pos)}
                              className="h-7 rounded-sm border border-brand-500/30 bg-brand-500/10 px-2.5 text-[11px] font-semibold text-brand-400 transition hover:bg-brand-500/20 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              {saving
                                ? "…"
                                : t(lang, "practice.saveLevels")}
                            </button>
                            <button
                              type="button"
                              disabled={closingId === pos.id}
                              onClick={() => void onClose(pos)}
                              className="h-7 rounded-sm border border-white/[0.1] bg-white/[0.02] px-2.5 text-[11px] font-semibold text-zinc-300 transition hover:border-loss-500/50 hover:bg-loss-500/10 hover:text-loss-500 disabled:opacity-50"
                            >
                              {closingId === pos.id
                                ? "…"
                                : t(lang, "practice.close")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          </div>
        )
      ) : positionHistory.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-8">
          <p className="text-[12px] text-zinc-500">
            {t(lang, "practice.noHistory")}
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto scroll-thin">
          <table className="w-full min-w-[900px] border-collapse text-start text-[12px]">
            <thead className="sticky top-0 z-10 bg-[#111114] text-[9px] uppercase tracking-[0.06em] text-zinc-500">
              <tr className="border-b border-white/[0.06]">
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.contracts")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.size")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.entry")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.closePrice")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.leverage")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.pnl")}
                </th>
                <th className="px-3 py-2 font-medium text-end">
                  {t(lang, "practice.closedAt")}
                </th>
              </tr>
            </thead>
            <tbody>
              {positionHistory.map((pos) => {
                const entry = Number(pos.entryPrice);
                const close = Number(pos.closePrice);
                const q = Number(pos.quantity);
                const pnl = Number(pos.realizedPnl);
                const positive = pnl >= 0;
                const base =
                  String(pos.symbol ?? "")
                    .split("/")[0]
                    ?.replace(/USDT$/i, "") || baseAsset;
                return (
                  <tr
                    key={pos.id}
                    className="border-b border-white/[0.04] text-zinc-200 transition hover:bg-white/[0.025]"
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col gap-1">
                        <span className="font-medium tracking-wide text-zinc-100">
                          {String(pos.symbol)}
                        </span>
                        <span
                          className={`inline-flex h-5 w-fit items-center rounded-sm px-1.5 text-[10px] font-bold uppercase ${
                            pos.side === "long"
                              ? "bg-brand-500/15 text-brand-400"
                              : "bg-loss-500/15 text-loss-500"
                          }`}
                        >
                          {pos.side === "long"
                            ? t(lang, "practice.long")
                            : t(lang, "practice.short")}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">
                      {fmtQty(q, 6)}{" "}
                      <span className="text-zinc-500">{base}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">
                      {fmtPrice(entry)}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-300">
                      {close > 0 ? fmtPrice(close) : "—"}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-400">
                      {Number(pos.leverage) || 1}x
                    </td>
                    <td
                      className={`px-3 py-2.5 font-mono text-[12px] font-semibold tabular-nums ${
                        positive ? "text-brand-400" : "text-loss-500"
                      }`}
                    >
                      {Number.isFinite(pnl)
                        ? `${fmtSigned(pnl, 2)} USDT`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono text-[11px] tabular-nums text-zinc-500">
                      {new Date(pos.updatedAt).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
