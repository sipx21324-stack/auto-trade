"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  Check,
  Coins,
  Copy,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import {
  fetchDepositStatus,
  type DepositAsset,
  type DepositNetwork,
  type DepositStatus,
  type NetworkDepositStatus,
} from "../actions";

const ASSET_ORDER: DepositAsset[] = ["USDT", "ETH", "BTC", "GOLD", "SOL"];

const ASSET_META: Record<
  DepositAsset,
  { label: string; tokenHint: string; ledger: string }
> = {
  USDT: {
    label: "USDT",
    tokenHint: "Tether",
    ledger: "موجودی معاملاتی USDT",
  },
  ETH: {
    label: "ETH",
    tokenHint: "Ethereum native",
    ledger: "موجودی ETH (استیکینگ)",
  },
  BTC: {
    label: "BTC",
    tokenHint: "WBTC روی Ethereum",
    ledger: "موجودی BTC / WBTC",
  },
  GOLD: {
    label: "GOLD",
    tokenHint: "PAXG روی Ethereum",
    ledger: "موجودی طلا (PAXG)",
  },
  SOL: {
    label: "SOL",
    tokenHint: "Solana native",
    ledger: "آدرس Solana (لجر به‌زودی)",
  },
};

const NETWORK_ORDER: DepositNetwork[] = [
  "trc20",
  "bep20",
  "erc20",
  "polygon",
  "arbitrum",
  "base",
  "solana",
];

const NETWORK_META: Record<
  DepositNetwork,
  { code: string; chain: string; fee: string; feeNote: string }
> = {
  trc20: {
    code: "TRC20",
    chain: "TRON",
    fee: "~1–2 USDT",
    feeNote: "کارمزد شبکه TRON",
  },
  bep20: {
    code: "BEP20",
    chain: "BNB Smart Chain",
    fee: "~0.05–0.30 USD",
    feeNote: "گاز BSC با BNB",
  },
  erc20: {
    code: "ERC20",
    chain: "Ethereum",
    fee: "~3–25+ USD",
    feeNote: "گاز Ethereum با ETH",
  },
  polygon: {
    code: "Polygon",
    chain: "Polygon PoS",
    fee: "~0.01–0.05 USD",
    feeNote: "گاز با POL/MATIC",
  },
  arbitrum: {
    code: "Arbitrum",
    chain: "Arbitrum One",
    fee: "~0.05–0.50 USD",
    feeNote: "گاز L2 با ETH",
  },
  base: {
    code: "Base",
    chain: "Base",
    fee: "~0.01–0.20 USD",
    feeNote: "گاز L2 با ETH",
  },
  solana: {
    code: "SOL",
    chain: "Solana",
    fee: "~0.00001 SOL",
    feeNote: "کارمزد شبکه Solana",
  },
};

function assetHint(asset: DepositAsset, network: DepositNetwork): string {
  if (asset === "USDT") {
    return `فقط USDT روی شبکه ${NETWORK_META[network].code} بفرستید. شبکه اشتباه قابل برگشت نیست.`;
  }
  if (asset === "ETH") {
    return "فقط ETH native روی آدرس Ethereum بفرستید (نه توکن ERC20 دیگر).";
  }
  if (asset === "BTC") {
    return "فقط WBTC (Wrapped Bitcoin) روی Ethereum به این آدرس بفرستید — نه BTC شبکه Bitcoin.";
  }
  if (asset === "GOLD") {
    return "فقط PAXG (PAX Gold) روی Ethereum بفرستید.";
  }
  return "فقط SOL native روی شبکه Solana بفرستید.";
}

function formatAmt(n: number, max = 8) {
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: max,
  });
}

function shortAddr(addr: string) {
  if (addr.length < 16) return addr;
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`;
}

function onChainFor(
  n: NetworkDepositStatus | null,
  asset: DepositAsset,
): number {
  if (!n) return 0;
  if (n.onChainAssets && n.onChainAssets[asset] != null) {
    return Number(n.onChainAssets[asset]);
  }
  if (asset === "USDT") return Number(n.onChainUsdt ?? 0);
  return 0;
}

export default function ChargeCryptoClient({
  accountId,
  initial,
}: {
  accountId: number;
  initial: { data?: DepositStatus; error?: string };
}) {
  const router = useRouter();
  const [status, setStatus] = useState<DepositStatus | null>(
    initial.data ?? null,
  );
  const [asset, setAsset] = useState<DepositAsset>("USDT");
  const [network, setNetwork] = useState<DepositNetwork>("trc20");
  const [copied, setCopied] = useState(false);
  const [loading, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(initial.error ?? null);
  const [success, setSuccess] = useState<string | null>(null);
  const firstBalances = useRef<
    Partial<Record<string, number>>
  >({});

  const networksForAsset = useMemo(() => {
    const list = status?.networks ?? [];
    return NETWORK_ORDER.filter((id) => {
      const row = list.find((n) => n.network === id);
      if (!row) return false;
      const assets = row.assets ?? ["USDT"];
      return assets.includes(asset);
    });
  }, [status, asset]);

  useEffect(() => {
    if (networksForAsset.length && !networksForAsset.includes(network)) {
      setNetwork(networksForAsset[0]);
    }
  }, [networksForAsset, network]);

  useEffect(() => {
    if (!initial.data?.networks) return;
    for (const n of initial.data.networks) {
      for (const a of n.assets ?? ["USDT"]) {
        firstBalances.current[`${n.network}:${a}`] = onChainFor(n, a);
      }
    }
  }, [initial.data]);

  const active: NetworkDepositStatus | null = useMemo(() => {
    const list = status?.networks ?? [];
    return list.find((n) => n.network === network) ?? list[0] ?? null;
  }, [status, network]);

  const meta = NETWORK_META[network];
  const aMeta = ASSET_META[asset];

  const load = useCallback(async () => {
    setError(null);
    const result = await fetchDepositStatus(accountId);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.data) {
      setStatus(result.data);
      for (const n of result.data.networks) {
        for (const a of n.assets ?? ["USDT"]) {
          const key = `${n.network}:${a}`;
          const prev = firstBalances.current[key];
          const cur = onChainFor(n, a);
          if (prev == null) {
            firstBalances.current[key] = cur;
          } else if (cur > prev + 1e-12) {
            setSuccess(`واریز ${a} روی ${n.label} شناسایی شد.`);
            firstBalances.current[key] = cur;
          }
        }
      }
    }
  }, [accountId]);

  useEffect(() => {
    const interval = setInterval(() => startRefresh(load), 15_000);
    return () => clearInterval(interval);
  }, [load, startRefresh]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copyAddress = async () => {
    if (!active?.address) return;
    await navigator.clipboard.writeText(active.address);
    setCopied(true);
  };

  const ledgerLine = (() => {
    if (!status) return null;
    if (asset === "USDT") return `${formatAmt(status.accountBalance, 2)} USDT`;
    if (asset === "ETH") return `${formatAmt(status.balanceEth ?? 0, 6)} ETH`;
    if (asset === "BTC") return `${formatAmt(status.balanceBtc ?? 0, 8)} BTC`;
    if (asset === "GOLD")
      return `${formatAmt(status.balanceGold ?? 0, 6)} GOLD`;
    return "—";
  })();

  return (
    <div className="min-h-full bg-[#09090b] text-zinc-200" dir="rtl">
      <div className="mx-auto w-full max-w-lg px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <button
          type="button"
          onClick={() => router.push("/wallet")}
          className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-zinc-500 transition hover:text-white"
        >
          <ArrowRight size={14} />
          بازگشت به ولت
        </button>

        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-500/15 text-amber-400">
              <Coins size={22} />
            </span>
            <div>
              <h1 className="text-xl font-semibold text-white">
                شارژ با رمزارز
              </h1>
              <p className="text-[13px] text-zinc-500">
                USDT · ETH · BTC · GOLD · SOL · حساب #{accountId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => startRefresh(load)}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/[0.08] text-zinc-400 transition hover:text-white"
            aria-label="Refresh"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-loss-500/30 bg-loss-500/10 px-3 py-2.5 text-[13px] text-loss-500">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 rounded-xl border border-brand-500/30 bg-brand-500/10 px-3 py-2.5 text-[13px] text-brand-400">
            {success}
          </div>
        )}

        {/* Asset picker */}
        <div className="mb-3 flex flex-wrap gap-2">
          {ASSET_ORDER.map((id) => {
            const available = (status?.networks ?? []).some((n) =>
              (n.assets ?? ["USDT"]).includes(id),
            );
            const on = asset === id;
            return (
              <button
                key={id}
                type="button"
                disabled={!available && !!status}
                onClick={() => setAsset(id)}
                className={`rounded-xl px-3 py-2 text-[12px] font-semibold transition disabled:opacity-40 ${
                  on
                    ? "bg-brand-500 text-[#09090b]"
                    : "bg-white/[0.04] text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                {ASSET_META[id].label}
              </button>
            );
          })}
        </div>
        <p className="mb-4 text-[11px] text-zinc-600">
          {aMeta.tokenHint}
          {ledgerLine ? ` · ${aMeta.ledger}: ${ledgerLine}` : ""}
        </p>

        {/* Network picker (filtered by asset) */}
        <div className="mb-5 flex gap-2">
          {networksForAsset.map((id) => {
            const m = NETWORK_META[id];
            const on = network === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setNetwork(id)}
                className={`flex-1 rounded-xl px-2 py-2.5 text-center text-[12px] font-semibold transition ${
                  on
                    ? "bg-white text-[#09090b]"
                    : "bg-white/[0.04] text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                {m.code}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-5 rounded-2xl border border-white/[0.08] bg-[#0e0e10] p-5">
          <div className="rounded-2xl bg-white p-3">
            {active?.address ? (
              <QRCodeSVG
                value={active.address}
                size={168}
                level="M"
                marginSize={0}
                bgColor="#ffffff"
                fgColor="#09090b"
                title={`Deposit ${asset} ${meta.code}`}
              />
            ) : (
              <div className="grid h-[168px] w-[168px] place-items-center text-[12px] text-zinc-400">
                …
              </div>
            )}
          </div>

          <div className="w-full text-center">
            <p className="text-[11px] text-zinc-500">
              آدرس {asset} · {meta.code} · {meta.chain}
            </p>
            <p
              className="mt-2 break-all font-mono text-[13px] leading-relaxed text-white"
              dir="ltr"
            >
              {active?.address
                ? shortAddr(active.address)
                : "در حال ساخت آدرس…"}
            </p>
            {active?.address && (
              <p
                className="mt-1 break-all font-mono text-[10px] text-zinc-600"
                dir="ltr"
              >
                {active.address}
              </p>
            )}
            {active && (
              <p className="mt-2 text-[12px] text-zinc-500">
                موجودی آن‌چین:{" "}
                <span className="font-mono text-white">
                  {formatAmt(onChainFor(active, asset))} {asset}
                </span>
              </p>
            )}
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={copyAddress}
              disabled={!active?.address}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-500 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-50"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? "کپی شد" : "کپی آدرس"}
            </button>
            {active?.explorerUrl && (
              <a
                href={active.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.1] px-4 text-[13px] font-medium text-zinc-300 transition hover:bg-white/[0.05]"
              >
                <ExternalLink size={15} />
                Explorer
              </a>
            )}
          </div>

          <p className="w-full rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[12px] leading-relaxed text-zinc-500">
            {assetHint(asset, network)}
            <span className="mt-1 block text-zinc-600">
              کارمزد شبکه: {meta.fee} · {meta.feeNote}
            </span>
          </p>
        </div>

        <p className="mt-6 text-center text-[12px] text-zinc-600">
          یا{" "}
          <Link
            href="/wallet/charge-toman"
            className="text-brand-400 hover:underline"
          >
            شارژ تومانی با درگاه
          </Link>
        </p>
      </div>
    </div>
  );
}
