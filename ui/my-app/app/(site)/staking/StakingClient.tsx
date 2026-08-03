"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

type StakingProduct = {
  id: number;
  name: string;
  asset: string;
  network: string;
  mode?: "offchain" | "onchain";
  adapterKey?: string;
  apr: string | number;
  networkApr?: string | number;
  userApr?: string | number;
  platformFeeBps?: number;
  platformAprTake?: number;
  minAmount: string | number;
  lockDays: number;
  autoCompound: boolean;
  enabled: boolean;
  rewardAsset: string;
  validatorAddress?: string | null;
  description: string | null;
};

type StakingPosition = {
  id: number;
  userId: number;
  accountId: number;
  productId: number;
  amount: string | number;
  rewardPending: string | number;
  rewardClaimed: string | number;
  platformFeeAccrued?: string | number;
  status: string;
  aprSnapshot: string | number;
  networkAprSnapshot?: string | number;
  mode?: string;
  adapterKey?: string;
  onchainTxid?: string | null;
  autoCompound: boolean;
  startAt: string;
  unlockAt: string | null;
  lastRewardAt: string | null;
  closedAt: string | null;
  product: StakingProduct | null;
};

type StakingTx = {
  id: number;
  type: string;
  asset: string;
  amount: string | number;
  positionId: number;
  createdAt: string;
};

type AccountRow = {
  id: number;
  label: string;
  type: string;
  balance: string | number;
  balanceEth?: string | number;
  balanceBtc?: string | number;
  balanceGold?: string | number;
};

function n(v: string | number | null | undefined): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

function fmt(v: string | number | null | undefined, digits = 4): string {
  return n(v).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function accountAssetBal(a: AccountRow, asset: string): string {
  const x = asset.toUpperCase();
  if (x === "ETH") return `${fmt(a.balanceEth, 6)} ETH`;
  if (x === "BTC" || x === "WBTC") return `${fmt(a.balanceBtc, 8)} BTC`;
  if (x === "GOLD" || x === "PAXG") return `${fmt(a.balanceGold, 6)} GOLD`;
  if (x === "USDT") return `${fmt(a.balance, 2)} USDT`;
  return `${fmt(a.balance, 4)} ${x}`;
}

export default function StakingClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const router = useRouter();

  const [products, setProducts] = useState<StakingProduct[]>([]);
  const [positions, setPositions] = useState<StakingPosition[]>([]);
  const [history, setHistory] = useState<StakingTx[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(
    null,
  );
  const [tab, setTab] = useState<"products" | "positions" | "history">(
    "products",
  );

  const loadPublic = useCallback(async () => {
    try {
      const res = await api.get<StakingProduct[]>("/staking/products");
      const list = Array.isArray(res.data) ? res.data : [];
      setProducts(list);
      if (list.length && selectedId == null) setSelectedId(list[0].id);
    } catch {
      /* public endpoint */
    }
  }, [selectedId]);

  const loadPrivate = useCallback(async () => {
    try {
      await api.get("/auth/profile");
    } catch {
      return false;
    }
    try {
      const [pos, hist, acc] = await Promise.all([
        api.get<StakingPosition[]>("/staking/my"),
        api.get<StakingTx[]>("/staking/history"),
        api.get<AccountRow[]>("/accounts"),
      ]);
      setPositions(Array.isArray(pos.data) ? pos.data : []);
      setHistory(Array.isArray(hist.data) ? hist.data : []);
      const accts = Array.isArray(acc.data) ? acc.data : [];
      const stakeable = accts.filter(
        (a) => a.type === "real" || a.type === "demo",
      );
      setAccounts(stakeable);
      if (stakeable.length && accountId == null) {
        const real = stakeable.find((a) => a.type === "real");
        setAccountId((real ?? stakeable[0]).id);
      }
      return true;
    } catch {
      return false;
    }
  }, [accountId]);

  useEffect(() => {
    void loadPublic();
    void loadPrivate();
  }, [loadPublic, loadPrivate]);

  const active = useMemo(
    () => products.find((p) => p.id === selectedId) ?? products[0] ?? null,
    [products, selectedId],
  );

  const activePositions = useMemo(
    () => positions.filter((p) => p.status === "active" || p.status === "unlocking"),
    [positions],
  );

  async function ensureAuth(): Promise<boolean> {
    try {
      await api.get("/auth/profile");
      return true;
    } catch {
      router.push("/login?next=/staking");
      return false;
    }
  }

  async function doStake() {
    setFlash(null);
    if (!(await ensureAuth())) return;
    if (!active || !accountId) {
      setFlash({ ok: false, msg: t(lang, "staking.needAccount") });
      return;
    }
    const amt = Number(amount);
    if (!(amt > 0)) {
      setFlash({ ok: false, msg: t(lang, "staking.invalidAmount") });
      return;
    }
    setBusy(true);
    try {
      await api.post("/staking/stake", {
        productId: active.id,
        accountId,
        amount: amt,
      });
      setAmount("");
      setFlash({ ok: true, msg: t(lang, "staking.stakeOk") });
      setTab("positions");
      await loadPrivate();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string | string[] } } })
              .response?.data?.message
          : undefined;
      setFlash({
        ok: false,
        msg: Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : t(lang, "staking.stakeErr"),
      });
    } finally {
      setBusy(false);
    }
  }

  async function doClaim(positionId: number) {
    setBusy(true);
    setFlash(null);
    try {
      await api.post("/staking/claim", { positionId });
      setFlash({ ok: true, msg: t(lang, "staking.claimOk") });
      await loadPrivate();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string | string[] } } })
              .response?.data?.message
          : undefined;
      setFlash({
        ok: false,
        msg: typeof msg === "string" ? msg : t(lang, "staking.claimErr"),
      });
    } finally {
      setBusy(false);
    }
  }

  async function doUnstake(positionId: number) {
    setBusy(true);
    setFlash(null);
    try {
      await api.post("/staking/unstake", { positionId });
      setFlash({ ok: true, msg: t(lang, "staking.unstakeOk") });
      await loadPrivate();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string | string[] } } })
              .response?.data?.message
          : undefined;
      setFlash({
        ok: false,
        msg: typeof msg === "string" ? msg : t(lang, "staking.unstakeErr"),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative bg-[#09090b] text-zinc-200" dir={dir}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_70%_80%_at_50%_-20%,rgba(4,172,121,0.16),transparent_70%)]"
        aria-hidden
      />

      <div className="relative mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
        <header className="border-b border-white/[0.07] pb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
            CELORAX · {t(lang, "staking.tag")}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-[clamp(1.45rem,3.2vw,2rem)] font-semibold leading-tight tracking-tight text-white">
            {t(lang, "staking.headline")}
          </h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-zinc-400 sm:text-[15px]">
            {t(lang, "staking.sub")}
          </p>
        </header>

        {flash && (
          <div
            className={`mt-4 border px-4 py-2.5 text-[13px] ${
              flash.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {flash.msg}
          </div>
        )}

        <div className="mt-6 flex gap-1 border-b border-white/[0.07]">
          {(
            [
              ["products", "staking.tabProducts"],
              ["positions", "staking.tabPositions"],
              ["history", "staking.tabHistory"],
            ] as const
          ).map(([id, key]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-4 py-2.5 text-[13px] font-medium transition ${
                tab === id
                  ? "border-b-2 border-brand-400 text-white"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {t(lang, key)}
              {id === "positions" && activePositions.length > 0
                ? ` (${activePositions.length})`
                : ""}
            </button>
          ))}
        </div>

        {tab === "products" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="grid gap-px overflow-hidden border border-white/[0.07] bg-white/[0.07] sm:grid-cols-2 lg:grid-cols-3">
              {products.map((p) => {
                const selected = active?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`bg-[#09090b] px-4 py-5 text-start transition ${
                      selected
                        ? "ring-1 ring-inset ring-brand-400/50"
                        : "hover:bg-white/[0.02]"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[14px] font-semibold text-white">
                        {p.name}
                      </span>
                      <span className="font-mono text-[18px] font-semibold tabular-nums text-brand-400">
                        {fmt(p.userApr ?? p.apr, 2)}%
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] uppercase tracking-wider text-zinc-500">
                      {p.asset} ·{" "}
                      {p.mode === "onchain" ? (
                        <span className="text-sky-400">on-chain</span>
                      ) : (
                        "off-chain"
                      )}
                      {" · "}
                      {p.lockDays > 0
                        ? t(lang, "staking.lockDays", { n: p.lockDays })
                        : t(lang, "staking.flexible")}
                    </p>
                    {p.mode === "onchain" && (
                      <p className="mt-1 text-[11px] text-zinc-600">
                        Network {fmt(p.networkApr ?? p.apr, 2)}% → you{" "}
                        {fmt(p.userApr ?? p.apr, 2)}%
                        {p.platformAprTake
                          ? ` · fee ${fmt(p.platformAprTake, 2)}pp`
                          : ""}
                      </p>
                    )}
                    <p className="mt-2 text-[12px] text-zinc-500">
                      {t(lang, "staking.min")}: {fmt(p.minAmount)} {p.asset}
                      {p.autoCompound
                        ? ` · ${t(lang, "staking.autoCompound")}`
                        : ""}
                    </p>
                  </button>
                );
              })}
              {products.length === 0 && (
                <p className="col-span-full bg-[#09090b] px-4 py-8 text-center text-sm text-zinc-500">
                  {t(lang, "staking.noProducts")}
                </p>
              )}
            </div>

            <aside className="border border-white/[0.07] bg-[#0c0c0e] p-5">
              {active ? (
                <>
                  <h2 className="text-[15px] font-semibold text-white">
                    {active.name}
                  </h2>
                  <p className="mt-1 text-[12px] text-zinc-500">
                    {active.description ?? t(lang, "staking.defaultDesc")}
                  </p>
                  <dl className="mt-4 space-y-2 text-[13px]">
                    {active.mode === "onchain" && (
                      <div className="flex justify-between">
                        <dt className="text-zinc-500">Network APR</dt>
                        <dd className="font-mono text-zinc-300">
                          {fmt(active.networkApr ?? active.apr, 2)}%
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">{t(lang, "staking.apr")}</dt>
                      <dd className="font-mono text-brand-400">
                        {fmt(active.userApr ?? active.apr, 2)}%
                      </dd>
                    </div>
                    {active.mode === "onchain" && (
                      <div className="flex justify-between">
                        <dt className="text-zinc-500">Platform fee</dt>
                        <dd className="font-mono text-zinc-400">
                          {((active.platformFeeBps ?? 0) / 100).toFixed(2)}% of
                          rewards
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">
                        {t(lang, "staking.lock")}
                      </dt>
                      <dd>
                        {active.lockDays > 0
                          ? t(lang, "staking.lockDays", {
                              n: active.lockDays,
                            })
                          : t(lang, "staking.flexible")}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">{t(lang, "staking.min")}</dt>
                      <dd>
                        {fmt(active.minAmount)} {active.asset}
                      </dd>
                    </div>
                    {active.mode === "onchain" && active.adapterKey && (
                      <div className="flex justify-between">
                        <dt className="text-zinc-500">Adapter</dt>
                        <dd className="font-mono text-[11px] text-sky-400">
                          {active.adapterKey}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <label className="mt-5 block text-[11px] uppercase tracking-wider text-zinc-500">
                    {t(lang, "staking.account")}
                    <select
                      className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 text-[13px] text-white outline-none focus:border-brand-400/50"
                      value={accountId ?? ""}
                      onChange={(e) => setAccountId(Number(e.target.value))}
                    >
                      {accounts.length === 0 && (
                        <option value="">{t(lang, "staking.noAccounts")}</option>
                      )}
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          #{a.id} {a.label} ({a.type}) —{" "}
                          {accountAssetBal(a, active?.asset ?? "USDT")}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="mt-3 block text-[11px] uppercase tracking-wider text-zinc-500">
                    {t(lang, "staking.amount")}
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder={String(n(active.minAmount))}
                      className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 font-mono text-[13px] text-white outline-none focus:border-brand-400/50"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={busy || !active}
                    onClick={() => void doStake()}
                    className="mt-4 w-full bg-brand-500 px-4 py-2.5 text-[13px] font-semibold text-black transition hover:bg-brand-400 disabled:opacity-50"
                  >
                    {busy ? "…" : t(lang, "staking.stakeCta")}
                  </button>
                </>
              ) : (
                <p className="text-sm text-zinc-500">
                  {t(lang, "staking.noProducts")}
                </p>
              )}
            </aside>
          </div>
        )}

        {tab === "positions" && (
          <div className="mt-6 overflow-x-auto border border-white/[0.07]">
            <table className="w-full min-w-[640px] text-start text-[13px]">
              <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colProduct")}</th>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colAmount")}</th>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colPending")}</th>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colUnlock")}</th>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colStatus")}</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => {
                  const locked =
                    p.unlockAt && new Date(p.unlockAt).getTime() > Date.now();
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-white/[0.04] last:border-0"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">
                          {p.product?.name ?? `#${p.productId}`}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          APR {fmt(p.aprSnapshot, 2)}%
                          {p.autoCompound
                            ? ` · ${t(lang, "staking.autoCompound")}`
                            : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {fmt(p.amount)} {p.product?.asset ?? "USDT"}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-brand-400">
                        {fmt(p.rewardPending, 6)}
                      </td>
                      <td className="px-4 py-3 text-zinc-400">
                        {p.unlockAt
                          ? new Date(p.unlockAt).toLocaleDateString()
                          : t(lang, "staking.flexible")}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] ${
                            p.status === "active"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : p.status === "closed"
                                ? "bg-zinc-500/15 text-zinc-400"
                                : "bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          {n(p.rewardPending) > 0 &&
                            p.status !== "closed" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void doClaim(p.id)}
                                className="border border-brand-400/40 px-2.5 py-1 text-[11px] font-semibold text-brand-400 hover:bg-brand-500/10 disabled:opacity-50"
                              >
                                {t(lang, "staking.claim")}
                              </button>
                            )}
                          {(p.status === "active" ||
                            p.status === "unlocking") && (
                            <button
                              type="button"
                              disabled={busy || !!locked}
                              title={
                                locked
                                  ? t(lang, "staking.stillLocked")
                                  : undefined
                              }
                              onClick={() => void doUnstake(p.id)}
                              className="border border-white/14 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/5 disabled:opacity-40"
                            >
                              {t(lang, "staking.unstake")}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {positions.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-zinc-500"
                    >
                      {t(lang, "staking.noPositions")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "history" && (
          <div className="mt-6 overflow-x-auto border border-white/[0.07]">
            <table className="w-full min-w-[480px] text-start text-[13px]">
              <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colType")}</th>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colAmount")}</th>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">{t(lang, "staking.colDate")}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr
                    key={h.id}
                    className="border-b border-white/[0.04] last:border-0"
                  >
                    <td className="px-4 py-3 font-medium text-white">
                      {h.type}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {fmt(h.amount, 6)} {h.asset}
                    </td>
                    <td className="px-4 py-3 text-zinc-500">#{h.positionId}</td>
                    <td className="px-4 py-3 text-zinc-400">
                      {new Date(h.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
                {history.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-10 text-center text-zinc-500"
                    >
                      {t(lang, "staking.noHistory")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
