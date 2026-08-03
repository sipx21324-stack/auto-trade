/** Shared USDT deposit network helpers (admin + user wallet UI). */

export type DepositNetwork = "trc20" | "bep20" | "erc20";

export const DEPOSIT_NETWORKS: DepositNetwork[] = ["trc20", "bep20", "erc20"];

export const NETWORK_LABELS: Record<DepositNetwork, string> = {
  trc20: "TRC20 (TRON)",
  bep20: "BEP20 (BSC)",
  erc20: "ERC20 (Ethereum)",
};

export const NETWORK_CODE: Record<DepositNetwork, string> = {
  trc20: "TRC20",
  bep20: "BEP20",
  erc20: "ERC20",
};

export const NETWORK_CHAIN: Record<DepositNetwork, string> = {
  trc20: "TRON",
  bep20: "BNB Smart Chain",
  erc20: "Ethereum",
};

/** Soft accent styles per network (admin badges / cards). */
export const NETWORK_STYLES: Record<
  DepositNetwork,
  { badge: string; soft: string; ring: string }
> = {
  trc20: {
    badge: "bg-rose-500/15 text-rose-300 ring-rose-500/20",
    soft: "bg-rose-500/[.06] border-rose-500/20",
    ring: "ring-rose-500/30",
  },
  bep20: {
    badge: "bg-amber-500/15 text-amber-300 ring-amber-500/20",
    soft: "bg-amber-500/[.06] border-amber-500/20",
    ring: "ring-amber-500/30",
  },
  erc20: {
    badge: "bg-sky-500/15 text-sky-300 ring-sky-500/20",
    soft: "bg-sky-500/[.06] border-sky-500/20",
    ring: "ring-sky-500/30",
  },
};

export const EXPLORER_ADDRESS_URL: Record<
  DepositNetwork,
  (addr: string) => string
> = {
  trc20: (a) => `https://tronscan.org/#/address/${a}`,
  bep20: (a) => `https://bscscan.com/address/${a}`,
  erc20: (a) => `https://etherscan.io/address/${a}`,
};

export const EXPLORER_TX_URL: Record<DepositNetwork, (tx: string) => string> = {
  trc20: (t) => `https://tronscan.org/#/transaction/${t}`,
  bep20: (t) => `https://bscscan.com/tx/${t}`,
  erc20: (t) => `https://etherscan.io/tx/${t}`,
};

export function isDepositNetwork(v: string): v is DepositNetwork {
  return (DEPOSIT_NETWORKS as string[]).includes(v);
}

/** Resolve network for a deposit row that may lack `network` (legacy TRC20). */
export function resolveDepositNetwork(
  network: string | null | undefined,
): DepositNetwork {
  if (network && isDepositNetwork(network)) return network;
  return "trc20";
}

export function truncateAddress(addr: string | null | undefined) {
  if (!addr) return "—";
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 10)}…${addr.slice(-6)}`;
}

export function formatUsdt(n: number | null | undefined) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toLocaleString(undefined, { maximumFractionDigits: 6 })} USDT`;
}
