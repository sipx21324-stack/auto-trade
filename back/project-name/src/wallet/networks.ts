/**
 * Supported USDT deposit networks.
 * `trc20` = TRON, `bep20` = BNB Smart Chain, `erc20` = Ethereum.
 */
export type DepositNetwork = 'trc20' | 'bep20' | 'erc20';

export const DEPOSIT_NETWORKS: DepositNetwork[] = ['trc20', 'bep20', 'erc20'];

export const NETWORK_LABELS: Record<DepositNetwork, string> = {
  trc20: 'TRC20 (TRON)',
  bep20: 'BEP20 (BSC)',
  erc20: 'ERC20 (Ethereum)',
};

export const USDT_CONTRACT: Record<DepositNetwork, string> = {
  trc20: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
  // Binance-Peg USDT on BSC (18 decimals)
  bep20: '0x55d398326f99059fF775485246999027B3197955',
  // Tether USD on Ethereum (6 decimals)
  erc20: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
};

/** Token decimals for amount conversion. */
export const USDT_DECIMALS: Record<DepositNetwork, number> = {
  trc20: 6,
  bep20: 18,
  erc20: 6,
};

export const EXPLORER_ADDRESS_URL: Record<DepositNetwork, (addr: string) => string> = {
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

export function creditNote(network: DepositNetwork, txId: string): string {
  const tag =
    network === 'trc20'
      ? 'USDT-TRC20'
      : network === 'bep20'
        ? 'USDT-BEP20'
        : 'USDT-ERC20';
  return `${tag} deposit ${txId.slice(0, 12)}…`;
}
