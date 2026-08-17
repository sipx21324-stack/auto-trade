"use client";

import { useCallback, useEffect, useState } from "react";
import { Layers } from "lucide-react";
import { api } from "@/lib/api-client";

type Product = {
  id: number;
  name: string;
  asset: string;
  network: string;
  mode?: string;
  adapterKey?: string;
  apr: string | number;
  networkApr?: string | number;
  userApr?: string | number;
  platformFeeBps?: number;
  minAmount: string | number;
  lockDays: number;
  autoCompound: boolean;
  enabled: boolean;
  rewardAsset: string;
  description: string | null;
};

type Position = {
  id: number;
  userId: number;
  accountId: number;
  productId: number;
  amount: string | number;
  rewardPending: string | number;
  rewardClaimed: string | number;
  platformFeeAccrued?: string | number;
  status: string;
  mode?: string;
  onchainTxid?: string | null;
  aprSnapshot: string | number;
  unlockAt: string | null;
  startAt: string;
  product: Product | null;
};

type Stats = {
  tvl: number;
  pendingRewards: number;
  platformFeesAccrued?: number;
  totalRewardsPaid: number;
  activePositions: number;
  adapters?: Array<{
    key: string;
    asset: string;
    network: string;
    live: boolean;
  }>;
  ethHotWallet?: {
    address: string | null;
    eth: string;
    stEth: string;
    shares: string;
  } | null;
  products: Product[];
  recentPositions: Position[];
};

function n(v: string | number | null | undefined): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

function fmt(v: string | number | null | undefined, d = 4): string {
  return n(v).toLocaleString(undefined, { maximumFractionDigits: d });
}

export default function AdminStakingPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const [form, setForm] = useState({
    name: "",
    asset: "ETH",
    mode: "onchain" as "offchain" | "onchain",
    adapterKey: "eth-lido",
    networkApr: "3.5",
    platformFeeBps: "1429",
    apr: "5",
    minAmount: "0.01",
    lockDays: "0",
    autoCompound: true,
    enabled: true,
    description: "",
  });
  const [creating, setCreating] = useState(false);
  const [creditAccountId, setCreditAccountId] = useState("");
  const [creditAmount, setCreditAmount] = useState("0.1");
  const [creditAsset, setCreditAsset] = useState<"ETH" | "BTC" | "GOLD" | "USDT">(
    "ETH",
  );

  const load = useCallback(async () => {
    try {
      const res = await api.get<Stats>("/staking/admin/stats");
      setStats(res.data);
      setError("");
    } catch {
      setError("Failed to load staking stats");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createProduct() {
    setCreating(true);
    setError("");
    try {
      await api.post("/staking/admin/products", {
        name: form.name.trim() || `${form.asset} Product`,
        asset: form.asset.trim().toUpperCase() || "ETH",
        mode: form.mode,
        adapterKey: form.adapterKey,
        networkApr: Number(form.networkApr),
        platformFeeBps: Number(form.platformFeeBps),
        apr: Number(form.apr),
        minAmount: Number(form.minAmount),
        lockDays: Number(form.lockDays) || 0,
        autoCompound: form.autoCompound,
        enabled: form.enabled,
        rewardAsset: form.asset.trim().toUpperCase() || "ETH",
        description: form.description.trim() || undefined,
      });
      await load();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string | string[] } } })
              .response?.data?.message
          : undefined;
      setError(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : "Create failed",
      );
    } finally {
      setCreating(false);
    }
  }

  async function patchProduct(
    id: number,
    body: Partial<{
      networkApr: number;
      platformFeeBps: number;
      enabled: boolean;
    }>,
  ) {
    setBusyId(id);
    try {
      await api.patch(`/staking/admin/products/${id}`, body);
      await load();
    } catch {
      setError("Update failed");
    } finally {
      setBusyId(null);
    }
  }

  async function forceUnstake(id: number) {
    if (!confirm(`Force-unstake position #${id}?`)) return;
    setBusyId(id);
    try {
      await api.post(`/staking/admin/positions/${id}/force-unstake`);
      await load();
    } catch {
      setError("Force unstake failed");
    } finally {
      setBusyId(null);
    }
  }

  async function runAccrue() {
    setBusyId(-1);
    try {
      const res = await api.post<{ processed: number; rewarded: number }>(
        "/staking/admin/accrue",
      );
      alert(
        `Accrued: processed=${res.data.processed}, rewarded=${res.data.rewarded}`,
      );
      await load();
    } catch {
      setError("Accrue failed");
    } finally {
      setBusyId(null);
    }
  }

  async function creditLedger() {
    const accountId = Number(creditAccountId);
    const amount = Number(creditAmount);
    if (!(accountId > 0) || !(amount > 0)) {
      setError("Enter account id and amount");
      return;
    }
    setBusyId(-2);
    try {
      await api.post("/staking/admin/credit-asset", {
        accountId,
        asset: creditAsset,
        amount,
      });
      setError("");
      alert(`Credited ${amount} ${creditAsset} to account #${accountId}`);
    } catch {
      setError(`${creditAsset} credit failed`);
    } finally {
      setBusyId(null);
    }
  }

  const products = stats?.products ?? [];
  const positions = stats?.recentPositions ?? [];
  const hot = stats?.ethHotWallet;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-zinc-400">
            <Layers size={18} />
            <span className="text-xs uppercase tracking-wider">Staking</span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold text-white">
            Staking admin
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            On-chain: network yield → user share + platform fee. Set{" "}
            <code className="text-zinc-400">STAKING_ONCHAIN_LIVE=true</code> for
            real Lido txs.
          </p>
        </div>
        <button
          type="button"
          disabled={busyId === -1}
          onClick={() => void runAccrue()}
          className="border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/5 disabled:opacity-50"
        >
          Run reward accrual
        </button>
      </div>

      {error && (
        <div className="border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["TVL", `${fmt(stats?.tvl, 4)}`],
          ["Active", String(stats?.activePositions ?? 0)],
          ["Pending rewards", fmt(stats?.pendingRewards, 6)],
          ["Platform fees", fmt(stats?.platformFeesAccrued, 6)],
          ["Rewards paid", fmt(stats?.totalRewardsPaid, 4)],
        ].map(([label, value]) => (
          <div
            key={label}
            className="border border-white/10 bg-white/[0.02] px-4 py-3"
          >
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">
              {label}
            </p>
            <p className="mt-1 font-mono text-lg text-white">{value}</p>
          </div>
        ))}
      </div>

      {/* Adapters + hot wallet */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="border border-white/10 bg-white/[0.02] p-4">
          <h2 className="text-sm font-semibold text-white">Adapters</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {(stats?.adapters ?? []).map((a) => (
              <li
                key={a.key}
                className="flex items-center justify-between border-b border-white/5 pb-2"
              >
                <span>
                  <span className="font-mono text-sky-400">{a.key}</span>
                  <span className="ml-2 text-zinc-500">
                    {a.asset} · {a.network}
                  </span>
                </span>
                <span
                  className={
                    a.live ? "text-emerald-400" : "text-amber-400"
                  }
                >
                  {a.live ? "LIVE" : "dry-run"}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="border border-white/10 bg-white/[0.02] p-4">
          <h2 className="text-sm font-semibold text-white">
            ETH hot wallet (Lido)
          </h2>
          {hot?.address ? (
            <dl className="mt-3 space-y-1 font-mono text-xs text-zinc-300">
              <div>{hot.address}</div>
              <div>ETH: {hot.eth}</div>
              <div>stETH: {hot.stEth}</div>
              <div>shares: {hot.shares}</div>
            </dl>
          ) : (
            <p className="mt-2 text-xs text-zinc-500">
              No hot wallet (set WALLET_MASTER_SEED or
              STAKING_ETH_HOT_PRIVATE_KEY)
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              placeholder="Account ID"
              value={creditAccountId}
              onChange={(e) => setCreditAccountId(e.target.value)}
              className="w-28 border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-white"
            />
            <select
              value={creditAsset}
              onChange={(e) =>
                setCreditAsset(
                  e.target.value as "ETH" | "BTC" | "GOLD" | "USDT",
                )
              }
              className="border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-white"
            >
              <option value="ETH">ETH</option>
              <option value="BTC">BTC</option>
              <option value="GOLD">GOLD</option>
              <option value="USDT">USDT</option>
            </select>
            <input
              placeholder="Amount"
              value={creditAmount}
              onChange={(e) => setCreditAmount(e.target.value)}
              className="w-28 border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              disabled={busyId === -2}
              onClick={() => void creditLedger()}
              className="border border-emerald-500/40 px-2 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50"
            >
              Credit ledger
            </button>
          </div>
        </div>
      </section>

      {/* Create product */}
      <section className="border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Create product</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            placeholder="Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
          />
          <input
            placeholder="Asset"
            value={form.asset}
            onChange={(e) => setForm({ ...form, asset: e.target.value })}
            className="border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
          />
          <select
            value={form.mode}
            onChange={(e) =>
              setForm({
                ...form,
                mode: e.target.value as "offchain" | "onchain",
              })
            }
            className="border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
          >
            <option value="offchain">offchain</option>
            <option value="onchain">onchain</option>
          </select>
          <select
            value={form.adapterKey}
            onChange={(e) => setForm({ ...form, adapterKey: e.target.value })}
            className="border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
          >
            <option value="offchain">offchain</option>
            <option value="eth-lido">eth-lido</option>
            <option value="usdt-aave">usdt-aave</option>
            <option value="btc-aave">btc-aave</option>
            <option value="gold-paxg">gold-paxg</option>
            <option value="sol-validator">sol-validator</option>
          </select>
          <input
            placeholder="Network APR %"
            value={form.networkApr}
            onChange={(e) => setForm({ ...form, networkApr: e.target.value })}
            className="border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
          />
          <input
            placeholder="Fee bps (1429≈1pp of 7%)"
            value={form.platformFeeBps}
            onChange={(e) =>
              setForm({ ...form, platformFeeBps: e.target.value })
            }
            className="border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
          />
          <input
            placeholder="Min amount"
            value={form.minAmount}
            onChange={(e) => setForm({ ...form, minAmount: e.target.value })}
            className="border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
          />
          <button
            type="button"
            disabled={creating}
            onClick={() => void createProduct()}
            className="bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {creating ? "…" : "Create"}
          </button>
        </div>
      </section>

      {/* Products */}
      <section className="overflow-x-auto border border-white/10">
        <table className="w-full min-w-[860px] text-start text-sm">
          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-3 py-2 font-medium">Product</th>
              <th className="px-3 py-2 font-medium">Mode</th>
              <th className="px-3 py-2 font-medium">Network→User</th>
              <th className="px-3 py-2 font-medium">Fee bps</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-b border-white/[0.05]">
                <td className="px-3 py-2 text-white">
                  #{p.id} {p.name}
                  <div className="text-[11px] text-zinc-500">
                    {p.asset} · {p.adapterKey ?? "—"}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <span
                    className={
                      p.mode === "onchain"
                        ? "text-sky-400"
                        : "text-zinc-400"
                    }
                  >
                    {p.mode ?? "offchain"}
                  </span>
                </td>
                <td className="px-3 py-2 font-mono text-xs">
                  {fmt(p.networkApr ?? p.apr, 2)}% →{" "}
                  {fmt(p.userApr ?? p.apr, 2)}%
                </td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    defaultValue={p.platformFeeBps ?? 0}
                    className="w-20 border border-white/10 bg-black/40 px-2 py-1 font-mono text-xs"
                    onBlur={(e) => {
                      const platformFeeBps = Number(e.target.value);
                      if (
                        Number.isFinite(platformFeeBps) &&
                        platformFeeBps !== (p.platformFeeBps ?? 0)
                      ) {
                        void patchProduct(p.id, { platformFeeBps });
                      }
                    }}
                  />
                </td>
                <td className="px-3 py-2">
                  <span
                    className={
                      p.enabled ? "text-emerald-400" : "text-zinc-500"
                    }
                  >
                    {p.enabled ? "on" : "off"}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() =>
                      void patchProduct(p.id, { enabled: !p.enabled })
                    }
                    className="text-xs text-sky-400 hover:underline disabled:opacity-50"
                  >
                    {p.enabled ? "Disable" : "Enable"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Positions */}
      <section className="overflow-x-auto border border-white/10">
        <h2 className="border-b border-white/10 px-3 py-2 text-sm font-semibold text-white">
          Recent positions
        </h2>
        <table className="w-full min-w-[900px] text-start text-sm">
          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-3 py-2 font-medium">ID</th>
              <th className="px-3 py-2 font-medium">User</th>
              <th className="px-3 py-2 font-medium">Product</th>
              <th className="px-3 py-2 font-medium">Amount</th>
              <th className="px-3 py-2 font-medium">Pending</th>
              <th className="px-3 py-2 font-medium">Fee</th>
              <th className="px-3 py-2 font-medium">Tx</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {positions.map((p) => (
              <tr key={p.id} className="border-b border-white/[0.05]">
                <td className="px-3 py-2 text-zinc-500">#{p.id}</td>
                <td className="px-3 py-2">u#{p.userId}</td>
                <td className="px-3 py-2">
                  {p.product?.name ?? `#${p.productId}`}
                  <div className="text-[10px] text-zinc-500">
                    {p.mode ?? "offchain"}
                  </div>
                </td>
                <td className="px-3 py-2 font-mono">{fmt(p.amount, 6)}</td>
                <td className="px-3 py-2 font-mono">
                  {fmt(p.rewardPending, 6)}
                </td>
                <td className="px-3 py-2 font-mono text-amber-300/80">
                  {fmt(p.platformFeeAccrued, 6)}
                </td>
                <td className="px-3 py-2 font-mono text-[10px] text-zinc-500">
                  {p.onchainTxid
                    ? `${p.onchainTxid.slice(0, 10)}…`
                    : "—"}
                </td>
                <td className="px-3 py-2">{p.status}</td>
                <td className="px-3 py-2">
                  {(p.status === "active" || p.status === "unlocking") && (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void forceUnstake(p.id)}
                      className="text-xs text-amber-400 hover:underline disabled:opacity-50"
                    >
                      Force unstake
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {positions.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  className="px-3 py-8 text-center text-zinc-500"
                >
                  No positions yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
