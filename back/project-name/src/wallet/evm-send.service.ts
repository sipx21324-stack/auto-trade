import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Contract, JsonRpcProvider, Wallet, parseUnits, formatEther } from 'ethers';
import { USDT_CONTRACT, USDT_DECIMALS } from './networks';
import type { EvmNetwork } from './evm-rpc.service';

const ERC20_ABI = [
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function decimals() view returns (uint8)',
];

@Injectable()
export class EvmSendService {
  private readonly logger = new Logger(EvmSendService.name);

  constructor(private readonly config: ConfigService) {}

  private rpcUrl(network: EvmNetwork): string {
    if (network === 'bep20') {
      return (
        this.config.get<string>('BSC_RPC_URL') ??
        'https://bsc-dataseed.binance.org'
      );
    }
    return (
      this.config.get<string>('ETH_RPC_URL') ??
      'https://ethereum.publicnode.com'
    );
  }

  private provider(network: EvmNetwork): JsonRpcProvider {
    return new JsonRpcProvider(this.rpcUrl(network), undefined, {
      staticNetwork: true,
    });
  }

  private normalizePk(privateKeyHex: string): string {
    const hex = privateKeyHex.trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new BadRequestException('Invalid private key material');
    }
    return `0x${hex}`;
  }

  async getNativeBalance(network: EvmNetwork, address: string): Promise<number> {
    const provider = this.provider(network);
    const wei = await provider.getBalance(address);
    return Number(formatEther(wei));
  }

  /**
   * Sign + broadcast an ERC-20/BEP-20 USDT transfer from a derived HD key.
   * Private key is used in-memory only and never logged.
   */
  async sendUsdt(params: {
    network: EvmNetwork;
    privateKeyHex: string;
    to: string;
    amount: number;
  }): Promise<{
    txId: string;
    from: string;
    to: string;
    amount: number;
    network: EvmNetwork;
    explorerTx: string;
  }> {
    const { network, to } = params;
    const amount = Number(params.amount);
    if (!(amount > 0) || !Number.isFinite(amount)) {
      throw new BadRequestException('amount must be a positive number');
    }
    if (!/^0x[a-fA-F0-9]{40}$/.test(to)) {
      throw new BadRequestException('Invalid destination address');
    }

    const provider = this.provider(network);
    const wallet = new Wallet(this.normalizePk(params.privateKeyHex), provider);
    const from = wallet.address.toLowerCase();
    const contractAddr = USDT_CONTRACT[network];
    const decimals = USDT_DECIMALS[network];
    const contract = new Contract(contractAddr, ERC20_ABI, wallet);

    const amountWei = parseUnits(
      amount.toFixed(Math.min(decimals, 8)),
      decimals,
    );
    const bal: bigint = await contract.balanceOf(from);
    if (bal < amountWei) {
      throw new BadRequestException(
        `Insufficient on-chain USDT: have ${Number(bal) / 10 ** decimals}, need ${amount}`,
      );
    }

    const native = await provider.getBalance(from);
    if (native < parseUnits('0.0003', 18)) {
      throw new BadRequestException(
        `Insufficient native gas on ${from}. Send a little ${network === 'bep20' ? 'BNB' : 'ETH'} for fees.`,
      );
    }

    this.logger.log(
      `Sending ${amount} USDT (${network}) ${from} → ${to.toLowerCase()}`,
    );

    const tx = await contract.transfer(to, amountWei);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new BadRequestException(
        `USDT transfer failed or reverted (tx=${tx.hash})`,
      );
    }

    const explorerTx =
      network === 'bep20'
        ? `https://bscscan.com/tx/${tx.hash}`
        : `https://etherscan.io/tx/${tx.hash}`;

    return {
      txId: tx.hash,
      from,
      to: to.toLowerCase(),
      amount,
      network,
      explorerTx,
    };
  }
}
