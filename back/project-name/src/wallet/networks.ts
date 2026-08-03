/**
 * Deposit networks + assets for multi-chain wallet.
 *
 * Networks:
 *  - trc20 / bep20 / erc20 — existing EVM+TRON HD paths
 *  - solana — Solana HD (ed25519)
 *
 * Assets credited to account ledgers:
 *  - USDT → balance
 *  - ETH  → balanceEth (native on erc20 addresses)
 *  - BTC  → balanceBtc (WBTC ERC-20)
 *  - GOLD → balanceGold (PAXG ERC-20)
 *  - SOL  → (ledger later; address assigned now)
 */

export type DepositNetwork = 'trc20' | 'bep20' | 'erc20' | 'solana';

export type DepositAsset = 'USDT' | 'ETH' | 'BTC' | 'GOLD' | 'SOL';

export const DEPOSIT_NETWORKS: DepositNetwork[] = [
  'trc20',
  'bep20',
  'erc20',
  'solana',
];

export const NETWORK_LABELS: Record<DepositNetwork, string> = {
  trc20: 'TRC20 (TRON)',
  bep20: 'BEP20 (BSC)',
  erc20: 'ERC20 (Ethereum)',
  solana: 'Solana',
};

/** Which assets can be deposited on which network. */
export const NETWORK_ASSETS: Record<DepositNetwork, DepositAsset[]> = {
  trc20: ['USDT'],
  bep20: ['USDT'],
  erc20: ['USDT', 'ETH', 'BTC', 'GOLD'],
  solana: ['SOL'],
};

export const ASSET_LABELS: Record<DepositAsset, string> = {
  USDT: 'Tether USDT',
  ETH: 'Ethereum',
  BTC: 'Bitcoin (WBTC)',
  GOLD: 'Gold (PAXG)',
  SOL: 'Solana',
};

export const USDT_CONTRACT: Record<
  Exclude<DepositNetwork, 'solana'>,
  string
> = {
  trc20: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
  bep20: '0x55d398326f99059fF775485246999027B3197955',
  erc20: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
};

export const USDT_DECIMALS: Record<Exclude<DepositNetwork, 'solana'>, number> =
  {
    trc20: 6,
    bep20: 18,
    erc20: 6,
  };

/** ERC-20 tokens watched on Ethereum deposit addresses (besides USDT). */
export type Erc20WatchToken = {
  asset: DepositAsset;
  contract: string;
  decimals: number;
};

export const ERC20_EXTRA_TOKENS: Erc20WatchToken[] = [
  {
    asset: 'BTC',
    contract: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', // WBTC
    decimals: 8,
  },
  {
    asset: 'GOLD',
    contract: '0x45804880De22913dAFE098bEd2FFC83a24E68F4e', // PAXG
    decimals: 18,
  },
];

export const EXPLORER_ADDRESS_URL: Record<
  DepositNetwork,
  (addr: string) => string
> = {
  trc20: (a) => `https://tronscan.org/#/address/${a}`,
  bep20: (a) => `https://bscscan.com/address/${a}`,
  erc20: (a) => `https://etherscan.io/address/${a}`,
  solana: (a) => `https://solscan.io/account/${a}`,
};

export const EXPLORER_TX_URL: Record<DepositNetwork, (tx: string) => string> = {
  trc20: (t) => `https://tronscan.org/#/transaction/${t}`,
  bep20: (t) => `https://bscscan.com/tx/${t}`,
  erc20: (t) => `https://etherscan.io/tx/${t}`,
  solana: (t) => `https://solscan.io/tx/${t}`,
};

export function isDepositNetwork(v: string): v is DepositNetwork {
  return (DEPOSIT_NETWORKS as string[]).includes(v);
}

export function isDepositAsset(v: string): v is DepositAsset {
  return ['USDT', 'ETH', 'BTC', 'GOLD', 'SOL'].includes(v.toUpperCase());
}

export function creditNote(
  network: DepositNetwork,
  asset: DepositAsset,
  txId: string,
): string {
  return `${asset}-${network.toUpperCase()} deposit ${txId.slice(0, 12)}…`;
}
