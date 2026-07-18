import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

/** USDT TRC20 contract on TRON mainnet. */
export const USDT_TRC20_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRONGRID_BASE = 'https://api.trongrid.io';

export interface AddressBalance {
  address: string;
  /** USDT-TRC20 balance in human units (6 decimals). */
  usdt: number;
  /** Native TRX balance in TRX. */
  trx: number;
}

/**
 * Thin read-only client for the TRON chain via TronGrid. Used to fetch the
 * on-chain USDT-TRC20 (and TRX) balance of a deposit address so the account
 * balance can be reconciled against what actually sits on-chain.
 *
 * This service never signs or broadcasts transactions.
 */
@Injectable()
export class TronGridService {
  private readonly logger = new Logger(TronGridService.name);
  private readonly apiKey: string | undefined;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('TRONGRID_API_KEY');
  }

  private headers() {
    return this.apiKey ? { 'TRON-PRO-API-KEY': this.apiKey } : {};
  }

  /** Returns the on-chain USDT and TRX balance for a TRON base58 address. */
  async getBalance(address: string): Promise<AddressBalance> {
    const [usdt, trx] = await Promise.all([
      this.getTrc20Balance(address),
      this.getTrxBalance(address),
    ]);
    return { address, usdt, trx };
  }

  /** Reads the account's native TRX balance. */
  private async getTrxBalance(address: string): Promise<number> {
    try {
      const res = await axios.get(`${TRONGRID_BASE}/v1/accounts/${address}`, {
        headers: this.headers(),
        timeout: 10_000,
      });
      const data = res.data?.data?.[0];
      const balance = data?.balance ?? 0;
      return Number(balance) / 1_000_000;
    } catch (err: any) {
      this.logger.error(`TRX balance query failed for ${address}: ${err.message}`);
      return 0;
    }
  }

  /** Reads the USDT-TRC20 balance via the contract `balanceOf` trigger. */
  private async getTrc20Balance(address: string): Promise<number> {
    try {
      const res = await axios.post(
        `${TRONGRID_BASE}/wallet/triggerconstantcontract`,
        {
          owner_address: address,
          contract_address: USDT_TRC20_CONTRACT,
          function_selector: 'balanceOf(address)',
          parameter: address,
          visible: true,
        },
        { headers: this.headers(), timeout: 10_000 },
      );
      const raw = res.data?.constant_result?.[0];
      if (!raw) return 0;
      return this.decodeUint256(raw) / 1_000_000;
    } catch (err: any) {
      this.logger.error(`USDT balance query failed for ${address}: ${err.message}`);
      return 0;
    }
  }

  /** Decodes a big-endian 256-bit hex integer into a JS number. */
  private decodeUint256(hex: string): number {
    try {
      return Number(BigInt('0x' + (hex.replace(/^0+/, '') || '0')));
    } catch {
      return 0;
    }
  }
}
