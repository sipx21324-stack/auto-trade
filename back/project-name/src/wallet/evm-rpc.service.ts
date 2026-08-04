import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { type AxiosInstance } from 'axios';
import {
  DepositNetwork,
  USDT_CONTRACT,
  USDT_DECIMALS,
  type EvmDepositNetwork,
} from './networks';

/** ERC-20 Transfer(address,address,uint256) topic0 */
export const TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

export type EvmNetwork = EvmDepositNetwork;

export interface EvmTransfer {
  txId: string;
  from: string;
  to: string;
  valueRaw: string;
  blockNumber: number;
  contract?: string;
}

@Injectable()
export class EvmRpcService {
  private readonly logger = new Logger(EvmRpcService.name);
  /** Never inherit HTTP(S)_PROXY from the process env (Cursor/sandbox breaks RPC). */
  private readonly http: AxiosInstance = axios.create({
    timeout: 25_000,
    proxy: false,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (compatible; CELORAX-wallet-watcher/1.0)',
    },
  });

  constructor(private readonly config: ConfigService) {}

  rpcUrl(network: EvmNetwork): string {
    if (network === 'bep20') {
      return (
        this.config.get<string>('BSC_RPC_URL') ??
        'https://bsc-dataseed.binance.org'
      );
    }
    if (network === 'polygon') {
      return (
        this.config.get<string>('POLYGON_RPC_URL') ??
        'https://polygon-rpc.com'
      );
    }
    if (network === 'arbitrum') {
      return (
        this.config.get<string>('ARBITRUM_RPC_URL') ??
        'https://arb1.arbitrum.io/rpc'
      );
    }
    if (network === 'base') {
      return (
        this.config.get<string>('BASE_RPC_URL') ?? 'https://mainnet.base.org'
      );
    }
    return (
      this.config.get<string>('ETH_RPC_URL') ??
      'https://ethereum.publicnode.com'
    );
  }

  private rpcUrls(network: EvmNetwork): string[] {
    const primary = this.rpcUrl(network);
    const envKey: Record<EvmNetwork, string> = {
      bep20: 'BSC_RPC_FALLBACKS',
      erc20: 'ETH_RPC_FALLBACKS',
      polygon: 'POLYGON_RPC_FALLBACKS',
      arbitrum: 'ARBITRUM_RPC_FALLBACKS',
      base: 'BASE_RPC_FALLBACKS',
    };
    const extras = (this.config.get<string>(envKey[network]) ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const defaults: Record<EvmNetwork, string[]> = {
      bep20: [
        'https://bsc-dataseed.binance.org',
        'https://bsc-dataseed1.binance.org',
        'https://bsc-dataseed2.binance.org',
        'https://bsc-dataseed3.defibit.io',
        'https://bsc-dataseed4.ninicoin.io',
      ],
      erc20: [
        'https://ethereum.publicnode.com',
        'https://cloudflare-eth.com',
        'https://rpc.ankr.com/eth',
      ],
      polygon: [
        'https://polygon-rpc.com',
        'https://rpc.ankr.com/polygon',
        'https://polygon-bor.publicnode.com',
      ],
      arbitrum: [
        'https://arb1.arbitrum.io/rpc',
        'https://rpc.ankr.com/arbitrum',
        'https://arbitrum-one.publicnode.com',
      ],
      base: [
        'https://mainnet.base.org',
        'https://base.publicnode.com',
        'https://rpc.ankr.com/base',
      ],
    };
    return [...new Set([primary, ...extras, ...defaults[network]])];
  }

  private async rpc<T>(
    network: EvmNetwork,
    method: string,
    params: unknown[],
  ): Promise<T> {
    const urls = this.rpcUrls(network);
    let lastErr: Error | null = null;
    for (const url of urls) {
      try {
        const res = await this.http.post(url, {
          jsonrpc: '2.0',
          id: 1,
          method,
          params,
        });
        if (res.data?.error) {
          throw new Error(
            res.data.error.message ?? JSON.stringify(res.data.error),
          );
        }
        return res.data.result as T;
      } catch (err) {
        lastErr = err as Error;
        this.logger.warn(
          `${network} RPC ${method} via ${url} failed: ${lastErr.message}`,
        );
      }
    }
    throw lastErr ?? new Error(`${network} RPC failed`);
  }

  private addressTopic(address: string): string {
    const hex = address.toLowerCase().replace(/^0x/, '');
    return '0x' + hex.padStart(64, '0');
  }

  async getUsdtBalance(network: EvmNetwork, address: string): Promise<number> {
    return this.getErc20Balance(
      network,
      address,
      USDT_CONTRACT[network],
      USDT_DECIMALS[network],
    );
  }

  async getErc20Balance(
    network: EvmNetwork,
    address: string,
    contract: string,
    decimals: number,
  ): Promise<number> {
    try {
      const data =
        '0x70a08231' +
        address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
      const raw = await this.rpc<string>(network, 'eth_call', [
        { to: contract, data },
        'latest',
      ]);
      if (!raw || raw === '0x') return 0;
      const value = BigInt(raw);
      return Number(value) / 10 ** decimals;
    } catch (err) {
      this.logger.error(
        `${network} token balance failed for ${address}: ${(err as Error).message}`,
      );
      return 0;
    }
  }

  /** Native ETH / BNB balance in human units. */
  async getNativeBalance(
    network: EvmNetwork,
    address: string,
  ): Promise<number> {
    try {
      const hex = await this.rpc<string>(network, 'eth_getBalance', [
        address,
        'latest',
      ]);
      if (!hex || hex === '0x') return 0;
      return Number(BigInt(hex)) / 1e18;
    } catch (err) {
      this.logger.error(
        `${network} native balance failed for ${address}: ${(err as Error).message}`,
      );
      return 0;
    }
  }

  async getBlockNumber(network: EvmNetwork): Promise<number> {
    const hex = await this.rpc<string>(network, 'eth_blockNumber', []);
    return Number.parseInt(hex, 16);
  }

  /**
   * Parse incoming USDT transfers to `toAddress` from a tx receipt.
   * Receipts usually work even when eth_getLogs is rate-limited.
   */
  async transfersFromTx(
    network: EvmNetwork,
    txId: string,
    toAddress?: string,
  ): Promise<EvmTransfer[]> {
    const receipt = await this.rpc<{
      status?: string;
      blockNumber: string;
      logs: Array<{
        address: string;
        topics: string[];
        data: string;
        transactionHash?: string;
      }>;
    }>(network, 'eth_getTransactionReceipt', [txId]);

    if (!receipt || receipt.status === '0x0') return [];

    const contract = USDT_CONTRACT[network].toLowerCase();
    const wantTo = toAddress?.toLowerCase();
    const blockNumber = Number.parseInt(receipt.blockNumber, 16);
    const out: EvmTransfer[] = [];

    for (const log of receipt.logs ?? []) {
      if (log.address?.toLowerCase() !== contract) continue;
      if ((log.topics?.[0] ?? '').toLowerCase() !== TRANSFER_TOPIC) continue;
      const from = ('0x' + (log.topics[1] ?? '').slice(26)).toLowerCase();
      const to = ('0x' + (log.topics[2] ?? '').slice(26)).toLowerCase();
      if (wantTo && to !== wantTo) continue;
      out.push({
        txId,
        from,
        to,
        valueRaw: BigInt(log.data || '0x0').toString(),
        blockNumber,
      });
    }
    return out;
  }

  /** Scrape explorer tokentxns page for recent tx hashes (fallback). */
  private async scrapeExplorerTxIds(
    network: EvmNetwork,
    address: string,
  ): Promise<string[]> {
    const explorers: Record<EvmNetwork, string> = {
      bep20: `https://bscscan.com/tokentxns?a=${address}`,
      erc20: `https://etherscan.io/tokentxns?a=${address}`,
      polygon: `https://polygonscan.com/tokentxns?a=${address}`,
      arbitrum: `https://arbiscan.io/tokentxns?a=${address}`,
      base: `https://basescan.org/tokentxns?a=${address}`,
    };
    const url = explorers[network];
    try {
      const res = await this.http.get<string>(url, {
        responseType: 'text',
        headers: {
          Accept: 'text/html',
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        },
      });
      const html = typeof res.data === 'string' ? res.data : '';
      const matches = html.match(/0x[a-fA-F0-9]{64}/g) ?? [];
      return [...new Set(matches.map((h) => h.toLowerCase()))];
    } catch (err) {
      this.logger.warn(
        `${network} explorer scrape failed for ${address}: ${(err as Error).message}`,
      );
      return [];
    }
  }

  private async fetchViaExplorer(
    network: EvmNetwork,
    address: string,
  ): Promise<EvmTransfer[]> {
    const txIds = await this.scrapeExplorerTxIds(network, address);
    const out: EvmTransfer[] = [];
    const want = address.toLowerCase();
    for (const txId of txIds.slice(0, 40)) {
      try {
        const parts = await this.transfersFromTx(network, txId, want);
        out.push(...parts);
      } catch (err) {
        this.logger.warn(
          `${network} receipt ${txId.slice(0, 12)}… failed: ${(err as Error).message}`,
        );
      }
    }
    return out;
  }

  /**
   * Incoming ERC-20 Transfer logs for `address` and token `contract`.
   * Prefers eth_getLogs; falls back to explorer + receipts when RPCs rate-limit
   * (USDT / known tokens only for explorer scrape).
   */
  async fetchIncomingTokenTransfers(
    network: EvmNetwork,
    address: string,
    contract: string,
    fromBlockHint?: number,
    lookback = 2500,
    chunkSize = 80,
  ): Promise<EvmTransfer[]> {
    const latest = await this.getBlockNumber(network);
    const hinted =
      fromBlockHint != null && fromBlockHint > 0
        ? Math.max(0, fromBlockHint - 5)
        : Math.max(0, latest - lookback);
    const fromBlock = Math.max(0, Math.min(hinted, latest - lookback));

    const toTopic = this.addressTopic(address);
    const out: EvmTransfer[] = [];
    let logsOk = true;
    const contractLc = contract.toLowerCase();

    for (let start = fromBlock; start <= latest; start += chunkSize) {
      const end = Math.min(latest, start + chunkSize - 1);
      try {
        const logs = await this.rpc<
          Array<{
            transactionHash: string;
            topics: string[];
            data: string;
            blockNumber: string;
            address?: string;
          }>
        >(network, 'eth_getLogs', [
          {
            fromBlock: '0x' + start.toString(16),
            toBlock: '0x' + end.toString(16),
            address: contract,
            topics: [TRANSFER_TOPIC, null, toTopic],
          },
        ]);

        for (const log of logs ?? []) {
          const from = '0x' + (log.topics[1] ?? '').slice(26);
          const to = '0x' + (log.topics[2] ?? '').slice(26);
          out.push({
            txId: log.transactionHash,
            from: from.toLowerCase(),
            to: to.toLowerCase(),
            valueRaw: BigInt(log.data || '0x0').toString(),
            blockNumber: Number.parseInt(log.blockNumber, 16),
            contract: contractLc,
          });
        }
      } catch {
        logsOk = false;
        break;
      }
    }

    if (logsOk) return out;

    // Explorer fallback is USDT-oriented; only use when watching USDT contract
    if (contractLc === USDT_CONTRACT[network].toLowerCase()) {
      this.logger.warn(
        `${network} eth_getLogs rate-limited for ${address} — using explorer/receipt fallback`,
      );
      const viaExplorer = await this.fetchViaExplorer(network, address);
      const seen = new Set(out.map((t) => `${t.txId}:${t.valueRaw}`));
      for (const t of viaExplorer) {
        const k = `${t.txId}:${t.valueRaw}`;
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ ...t, contract: contractLc });
        }
      }
      if (out.length === 0) {
        throw new Error(`${network} could not fetch transfers for ${address}`);
      }
    } else if (out.length === 0) {
      throw new Error(
        `${network} could not fetch ${contract} transfers for ${address}`,
      );
    }
    return out;
  }

  /**
   * Incoming USDT Transfer logs for `address`.
   * @deprecated Prefer fetchIncomingTokenTransfers
   */
  async fetchIncomingTransfers(
    network: EvmNetwork,
    address: string,
    fromBlockHint?: number,
    lookback = 2500,
    chunkSize = 80,
  ): Promise<EvmTransfer[]> {
    return this.fetchIncomingTokenTransfers(
      network,
      address,
      USDT_CONTRACT[network],
      fromBlockHint,
      lookback,
      chunkSize,
    );
  }

  rawToUsdt(network: EvmNetwork, valueRaw: string): number {
    const decimals = USDT_DECIMALS[network];
    return Number(BigInt(valueRaw)) / 10 ** decimals;
  }

  rawToHuman(valueRaw: string, decimals: number): number {
    return Number(BigInt(valueRaw)) / 10 ** decimals;
  }
}
