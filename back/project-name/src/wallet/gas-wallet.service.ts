import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JsonRpcProvider, Wallet, parseUnits, formatEther } from 'ethers';
import { HdWalletService } from './hd-wallet.service';
import { EvmSendService } from './evm-send.service';

/**
 * Master gas wallet for BSC (BNB) only.
 * Tops up deposit addresses so they can pay USDT-transfer fees.
 *
 * Source of key (first match):
 *  1) GAS_WALLET_PRIVATE_KEY
 *  2) Derive from WALLET_MASTER_SEED at GAS_WALLET_HD_INDEX (default 999000)
 */
@Injectable()
export class GasWalletService {
  private readonly logger = new Logger(GasWalletService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly hd: HdWalletService,
    private readonly evmSend: EvmSendService,
  ) {}

  /** Min BNB on deposit address before we consider gas OK. */
  get minBnb(): number {
    return Number(this.config.get<string>('GAS_MIN_BNB') ?? '0.0004') || 0.0004;
  }

  /** How much BNB to send from master → deposit address. */
  get topupBnb(): number {
    return Number(this.config.get<string>('GAS_TOPUP_BNB') ?? '0.001') || 0.001;
  }

  private rpcUrl(): string {
    return (
      this.config.get<string>('BSC_RPC_URL') ??
      'https://bsc-dataseed.binance.org'
    );
  }

  private provider(): JsonRpcProvider {
    return new JsonRpcProvider(this.rpcUrl(), undefined, {
      staticNetwork: true,
    });
  }

  private normalizePk(privateKeyHex: string): string {
    const hex = privateKeyHex.trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new BadRequestException('Invalid GAS_WALLET_PRIVATE_KEY');
    }
    return `0x${hex}`;
  }

  /** Resolve gas wallet private key + address (BSC/EVM). */
  resolveGasWallet(): {
    privateKey: string;
    address: string;
    source: 'env' | 'hd';
    hdIndex?: number;
  } {
    const envPk = this.config.get<string>('GAS_WALLET_PRIVATE_KEY')?.trim();
    if (envPk) {
      const pk = this.normalizePk(envPk);
      const address = new Wallet(pk).address.toLowerCase();
      return { privateKey: pk, address, source: 'env' };
    }

    const seed = this.config.get<string>('WALLET_MASTER_SEED')?.trim();
    if (!seed || seed.split(/\s+/).length < 11) {
      throw new BadRequestException(
        'Set GAS_WALLET_PRIVATE_KEY or WALLET_MASTER_SEED for BSC gas wallet',
      );
    }
    const hdIndex = Number(
      this.config.get<string>('GAS_WALLET_HD_INDEX') ?? '999000',
    );
    const derived = this.hd.deriveForNetwork(seed, 'bep20', hdIndex);
    return {
      privateKey: this.normalizePk(derived.privateKey),
      address: derived.address.toLowerCase(),
      source: 'hd',
      hdIndex,
    };
  }

  async getStatus() {
    const w = this.resolveGasWallet();
    const balance = await this.evmSend.getNativeBalance('bep20', w.address);
    return {
      network: 'bep20' as const,
      nativeSymbol: 'BNB',
      address: w.address,
      balance,
      source: w.source,
      hdIndex: w.hdIndex ?? null,
      minBnb: this.minBnb,
      topupBnb: this.topupBnb,
      explorerUrl: `https://bscscan.com/address/${w.address}`,
      funded: balance >= this.topupBnb + 0.0002,
    };
  }

  /** Send native BNB from master gas wallet → `to`. */
  async sendBnb(to: string, amount: number): Promise<{
    txId: string;
    from: string;
    to: string;
    amount: number;
    explorerTx: string;
  }> {
    if (!/^0x[a-fA-F0-9]{40}$/.test(to)) {
      throw new BadRequestException('Invalid destination address');
    }
    if (!(amount > 0) || !Number.isFinite(amount)) {
      throw new BadRequestException('BNB amount must be > 0');
    }

    const gas = this.resolveGasWallet();
    if (gas.address === to.toLowerCase()) {
      throw new BadRequestException('Cannot top up the gas wallet itself');
    }

    const provider = this.provider();
    const wallet = new Wallet(gas.privateKey, provider);
    const bal = await provider.getBalance(gas.address);
    const value = parseUnits(amount.toFixed(8), 18);
    // leave a little for this top-up tx's own fee
    const feeReserve = parseUnits('0.00015', 18);
    if (bal < value + feeReserve) {
      throw new BadRequestException(
        `Gas wallet ${gas.address} has insufficient BNB: have ${formatEther(bal)}, need ~${amount + 0.00015}. Fund the master gas wallet first.`,
      );
    }

    this.logger.warn(
      `Gas top-up: ${amount} BNB ${gas.address} → ${to.toLowerCase()}`,
    );
    const tx = await wallet.sendTransaction({
      to,
      value,
    });
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new BadRequestException(`BNB top-up failed (tx=${tx.hash})`);
    }

    return {
      txId: tx.hash,
      from: gas.address,
      to: to.toLowerCase(),
      amount,
      explorerTx: `https://bscscan.com/tx/${tx.hash}`,
    };
  }

  /**
   * If `address` has less than minBnb, send topupBnb from master gas wallet.
   * No-op when already funded. BSC only.
   */
  async ensureBnbGas(address: string): Promise<{
    toppedUp: boolean;
    balanceBefore: number;
    balanceAfter: number;
    topup?: {
      txId: string;
      from: string;
      to: string;
      amount: number;
      explorerTx: string;
    };
  }> {
    const addr = address.toLowerCase();
    const before = await this.evmSend.getNativeBalance('bep20', addr);
    if (before >= this.minBnb) {
      return {
        toppedUp: false,
        balanceBefore: before,
        balanceAfter: before,
      };
    }

    const topup = await this.sendBnb(addr, this.topupBnb);
    // brief settle — balance should update after receipt
    let after = await this.evmSend.getNativeBalance('bep20', addr);
    for (let i = 0; i < 5 && after < this.minBnb; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      after = await this.evmSend.getNativeBalance('bep20', addr);
    }

    return {
      toppedUp: true,
      balanceBefore: before,
      balanceAfter: after,
      topup,
    };
  }
}
