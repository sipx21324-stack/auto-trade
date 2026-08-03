import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import axios from 'axios';
import { Repository, In } from 'typeorm';
import { AccountService } from '../account/account.service';
import { LedgerService } from '../account/ledger.service';
import { NobitexService } from '../nobitex/nobitex.service';
import {
  BitpinService,
  type ChargeAssetId,
  type FxBoard,
} from '../bitpin/bitpin.service';
import { User } from '../user/user.entity';
import { WalletTomanPayment } from './wallet-toman-payment.entity';
import { AdminAlertService } from '../notification/admin-alert.service';

export const WALLET_TOMAN_PACKAGES = [
  { id: 't500', amountToman: 500_000, label: '۵۰۰ هزار تومان' },
  { id: 't1000', amountToman: 1_000_000, label: '۱ میلیون تومان' },
  { id: 't2000', amountToman: 2_000_000, label: '۲ میلیون تومان' },
  { id: 't5000', amountToman: 5_000_000, label: '۵ میلیون تومان' },
  { id: 't10000', amountToman: 10_000_000, label: '۱۰ میلیون تومان' },
] as const;

const CHARGE_ASSETS: ChargeAssetId[] = ['USDT', 'EUR', 'GBP'];

function isChargeAsset(a: string): a is ChargeAssetId {
  return (CHARGE_ASSETS as string[]).includes(a);
}

@Injectable()
export class WalletTomanChargeService {
  private readonly logger = new Logger(WalletTomanChargeService.name);
  private readonly merchantId: string;
  private readonly sandbox: boolean;
  private readonly callbackUrl: string;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(WalletTomanPayment)
    private readonly paymentRepo: Repository<WalletTomanPayment>,
    private readonly accounts: AccountService,
    private readonly ledger: LedgerService,
    private readonly bitpin: BitpinService,
    private readonly nobitex: NobitexService,
    private readonly adminAlerts: AdminAlertService,
  ) {
    this.sandbox =
      (this.config.get<string>('ZARINPAL_SANDBOX') ?? 'true') !== 'false';
    this.merchantId =
      this.config.get<string>('ZARINPAL_MERCHANT_ID') ??
      'a8d19b6b-34af-4960-b76b-4798709714db';
    this.callbackUrl =
      this.config.get<string>('ZARINPAL_WALLET_CALLBACK_URL') ??
      'https://celorax.com/wallet/charge/callback';
  }

  private requestUrl() {
    return this.sandbox
      ? 'https://sandbox.zarinpal.com/pg/v4/payment/request.json'
      : 'https://payment.zarinpal.com/pg/v4/payment/request.json';
  }

  private verifyUrl() {
    return this.sandbox
      ? 'https://sandbox.zarinpal.com/pg/v4/payment/verify.json'
      : 'https://payment.zarinpal.com/pg/v4/payment/verify.json';
  }

  private startPayUrl(authority: string) {
    return this.sandbox
      ? `https://sandbox.zarinpal.com/pg/StartPay/${authority}`
      : `https://www.zarinpal.com/pg/StartPay/${authority}`;
  }

  async packages() {
    const board = await this.resolveFxBoard();
    const assets = [board.usdt, board.eur, board.gbp];
    return {
      assets,
      packages: WALLET_TOMAN_PACKAGES.map((p) => {
        const credits: Record<ChargeAssetId, number> = {
          USDT: this.tomanToAsset(p.amountToman, board.usdt.toman),
          EUR: this.tomanToAsset(p.amountToman, board.eur.toman),
          GBP: this.tomanToAsset(p.amountToman, board.gbp.toman),
        };
        return {
          ...p,
          amountRial: p.amountToman * 10,
          creditUsdt: credits.USDT,
          credits,
          usdtTomanRate: board.usdt.toman,
        };
      }),
      rate: {
        usdtToman: board.usdt.toman,
        usdtRial: board.usdt.toman * 10,
        source: board.usdt.source,
        field: board.usdt.field,
        fetchedAt: board.fetchedAt,
        stale: board.stale,
      },
      board,
    };
  }

  /** Prefer Bitpin FX board; USDT may fall back via Nobitex path inside Bitpin. */
  private async resolveFxBoard(): Promise<FxBoard> {
    const board = await this.bitpin.getFxBoard();
    if (board.usdt.source === 'bitpin' || board.usdt.toman > 0) return board;

    const nx = await this.nobitex.getUsdtTomanQuote();
    if (nx.source === 'nobitex') {
      const usdtToman = nx.usdtToman;
      return {
        usdt: {
          id: 'USDT',
          label: 'USDT',
          labelFa: 'تتر',
          toman: usdtToman,
          usd: 1,
          source: nx.source,
          field: nx.field,
        },
        eur: {
          id: 'EUR',
          label: 'EUR',
          labelFa: 'یورو',
          toman: Math.round(usdtToman * board.eur.usd),
          usd: board.eur.usd,
          source: `${nx.source}+fx`,
          field: 'EURUSD×USDT',
        },
        gbp: {
          id: 'GBP',
          label: 'GBP',
          labelFa: 'پوند',
          toman: Math.round(usdtToman * board.gbp.usd),
          usd: board.gbp.usd,
          source: `${nx.source}+fx`,
          field: 'GBPUSD×USDT',
        },
        fetchedAt: new Date().toISOString(),
        stale: nx.stale,
      };
    }
    return board;
  }

  private tomanToAsset(amountToman: number, assetTomanRate: number): number {
    const raw = amountToman / assetTomanRate;
    return Math.round(raw * 1e6) / 1e6;
  }

  private normalizeAsset(raw?: string): ChargeAssetId {
    const a = String(raw ?? 'USDT').toUpperCase();
    if (isChargeAsset(a)) return a;
    throw new BadRequestException('asset must be USDT, EUR, or GBP');
  }

  async createCharge(input: {
    userId: number;
    accountId: number;
    packageId?: string;
    amountToman?: number;
    asset?: string;
  }): Promise<{
    paymentUrl: string;
    authority: string;
    paymentId: number;
    amountToman: number;
    amountRial: number;
    creditUsdt: number;
    creditAsset: ChargeAssetId;
    creditAmount: number;
    usdtTomanRate: number;
  }> {
    const account = await this.accounts.findById(input.accountId);
    if (account.userId !== input.userId) {
      throw new ForbiddenException('You do not own this account');
    }

    const creditAsset = this.normalizeAsset(input.asset);

    let amountToman: number;
    let packageId: string | null = null;

    if (input.packageId) {
      const pack = WALLET_TOMAN_PACKAGES.find((p) => p.id === input.packageId);
      if (!pack) throw new BadRequestException('Invalid package');
      amountToman = pack.amountToman;
      packageId = pack.id;
    } else if (input.amountToman != null) {
      amountToman = Math.floor(Number(input.amountToman));
      if (!Number.isFinite(amountToman) || amountToman < 100_000) {
        throw new BadRequestException('حداقل مبلغ ۱۰۰ هزار تومان است');
      }
      if (amountToman > 50_000_000) {
        throw new BadRequestException('حداکثر مبلغ ۵۰ میلیون تومان است');
      }
    } else {
      throw new BadRequestException('packageId or amountToman required');
    }

    const board = await this.resolveFxBoard();
    const assetQuote =
      creditAsset === 'EUR'
        ? board.eur
        : creditAsset === 'GBP'
          ? board.gbp
          : board.usdt;
    const usdtTomanRate = board.usdt.toman;
    const amountRial = amountToman * 10;
    const creditAmount = this.tomanToAsset(amountToman, assetQuote.toman);
    // USDT-equivalent for reporting; actual credit goes to the chosen asset wallet
    const creditUsdt =
      creditAsset === 'USDT'
        ? creditAmount
        : Math.round(creditAmount * assetQuote.usd * 1e6) / 1e6;

    const user = await this.userRepo.findOne({ where: { id: input.userId } });
    if (!user) throw new NotFoundException('User not found');

    const payment = await this.paymentRepo.save(
      this.paymentRepo.create({
        userId: input.userId,
        accountId: input.accountId,
        amountToman,
        amountRial,
        creditUsdt,
        creditAsset,
        creditAmount,
        packageId,
        status: 'PENDING',
        gateway: this.sandbox ? 'zarinpal-sandbox' : 'zarinpal',
        authority: null,
      }),
    );

    try {
      const res = await axios.post(
        this.requestUrl(),
        {
          merchant_id: this.merchantId,
          amount: amountRial,
          callback_url: `${this.callbackUrl}?paymentId=${payment.id}&accountId=${input.accountId}`,
          description: `CELORAX wallet — ${amountToman} Toman → ${creditAmount} ${creditAsset} (~${creditUsdt} USDT)`,
          metadata: {
            email: user.email,
            payment_id: String(payment.id),
            account_id: String(input.accountId),
            asset: creditAsset,
          },
        },
        { timeout: 20_000 },
      );

      const authority = res.data?.data?.authority as string | undefined;
      const code = res.data?.data?.code ?? res.data?.errors?.code;
      if (!authority || code !== 100) {
        payment.status = 'FAILED';
        await this.paymentRepo.save(payment);
        const msg =
          res.data?.errors?.message ??
          res.data?.errors?.validations?.[0] ??
          `ZarinPal request failed (code=${code})`;
        throw new BadRequestException(String(msg));
      }

      payment.authority = authority;
      await this.paymentRepo.save(payment);

      this.adminAlerts.notifyTomanCharge({
        kind: 'started',
        userName: user.name ?? 'User',
        userEmail: user.email,
        userId: user.id,
        paymentId: payment.id,
        accountId: payment.accountId,
        amountToman,
        creditAsset,
        creditAmount,
        creditUsdt,
      });

      return {
        paymentUrl: this.startPayUrl(authority),
        authority,
        paymentId: payment.id,
        amountToman,
        amountRial,
        creditUsdt,
        creditAsset,
        creditAmount,
        usdtTomanRate,
      };
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      this.logger.error(`ZarinPal request error: ${(err as Error).message}`);
      payment.status = 'FAILED';
      await this.paymentRepo.save(payment);
      throw new BadRequestException(
        `ZarinPal error: ${(err as Error).message}`,
      );
    }
  }

  async verifyCallback(params: {
    Authority?: string;
    Status?: string;
    paymentId?: string;
  }): Promise<{
    ok: boolean;
    creditUsdt: number;
    creditAsset?: string;
    creditAmount?: number;
    balance: number;
    balanceEur: number;
    balanceGbp: number;
    accountId: number;
    message: string;
  }> {
    const authority = params.Authority;
    const status = params.Status;
    if (!authority) throw new BadRequestException('Authority missing');

    const payment = await this.paymentRepo.findOne({
      where: params.paymentId
        ? { id: parseInt(params.paymentId, 10) }
        : { authority },
    });
    if (!payment) throw new NotFoundException('Payment not found');

    const account = await this.accounts.findById(payment.accountId);
    const balances = () => ({
      balance: Number(account.balance),
      balanceEur: Number(account.balanceEur ?? 0),
      balanceGbp: Number(account.balanceGbp ?? 0),
    });

    if (payment.status === 'PAID') {
      return {
        ok: true,
        creditUsdt: Number(payment.creditUsdt),
        creditAsset: payment.creditAsset ?? 'USDT',
        creditAmount: Number(payment.creditAmount ?? payment.creditUsdt),
        ...balances(),
        accountId: payment.accountId,
        message: 'Already verified',
      };
    }

    if (status !== 'OK') {
      payment.status = 'CANCELLED';
      await this.paymentRepo.save(payment);
      return {
        ok: false,
        creditUsdt: 0,
        ...balances(),
        accountId: payment.accountId,
        message: 'Payment cancelled',
      };
    }

    try {
      const res = await axios.post(
        this.verifyUrl(),
        {
          merchant_id: this.merchantId,
          amount: payment.amountRial,
          authority: payment.authority ?? authority,
        },
        { timeout: 20_000 },
      );

      const code = res.data?.data?.code;
      const refId = res.data?.data?.ref_id;
      if (code !== 100 && code !== 101) {
        payment.status = 'FAILED';
        await this.paymentRepo.save(payment);
        return {
          ok: false,
          creditUsdt: 0,
          balance: Number(account.balance),
          balanceEur: Number(account.balanceEur ?? 0),
          balanceGbp: Number(account.balanceGbp ?? 0),
          accountId: payment.accountId,
          message: `Verify failed (code=${code})`,
        };
      }

      payment.status = 'PAID';
      payment.refId = refId != null ? String(refId) : null;
      await this.paymentRepo.save(payment);

      const payer = await this.userRepo.findOne({
        where: { id: payment.userId },
      });
      this.adminAlerts.notifyTomanCharge({
        kind: 'paid',
        userName: payer?.name ?? 'User',
        userEmail: payer?.email ?? '',
        userId: payment.userId,
        paymentId: payment.id,
        accountId: payment.accountId,
        amountToman: Number(payment.amountToman),
        creditAsset: String(payment.creditAsset ?? 'USDT'),
        creditAmount: Number(
          payment.creditAmount ?? payment.creditUsdt ?? 0,
        ),
        creditUsdt: Number(payment.creditUsdt ?? 0),
        refId: payment.refId,
      });

      const asset = String(payment.creditAsset ?? 'USDT').toUpperCase() as
        | 'USDT'
        | 'EUR'
        | 'GBP';
      const credit =
        asset === 'USDT'
          ? Number(payment.creditUsdt)
          : Number(payment.creditAmount || payment.creditUsdt);
      if (code === 100 && credit > 0) {
        await this.accounts.addAssetBalance(
          payment.accountId,
          asset === 'EUR' || asset === 'GBP' ? asset : 'USDT',
          credit,
        );
        try {
          const updatedAcc = await this.accounts.findById(payment.accountId);
          const balanceAfter =
            asset === 'EUR'
              ? Number(updatedAcc.balanceEur ?? 0)
              : asset === 'GBP'
                ? Number(updatedAcc.balanceGbp ?? 0)
                : Number(updatedAcc.balance);
          await this.ledger.post({
            type: 'deposit',
            direction: 'credit',
            amount: credit,
            accountId: payment.accountId,
            userId: payment.userId,
            currency: asset,
            balanceAfter,
            refTable: 'wallet_toman_payment',
            refId: payment.id,
            externalTxId: payment.refId,
            meta: {
              source: 'zarinpal',
              amountToman: payment.amountToman,
              amountRial: payment.amountRial,
              gateway: payment.gateway,
              creditAsset: asset,
              creditUsdtEquiv: Number(payment.creditUsdt),
            },
          });
        } catch (err) {
          this.logger.warn(`ledger deposit failed: ${String(err)}`);
        }
        this.logger.log(
          `Wallet toman +${credit} ${asset} account=#${payment.accountId} ref=${refId}`,
        );
      }

      const updated = await this.accounts.findById(payment.accountId);
      return {
        ok: true,
        creditUsdt: code === 100 ? Number(payment.creditUsdt) : 0,
        creditAsset: asset,
        creditAmount: code === 100 ? credit : 0,
        balance: Number(updated.balance),
        balanceEur: Number(updated.balanceEur ?? 0),
        balanceGbp: Number(updated.balanceGbp ?? 0),
        accountId: payment.accountId,
        message: code === 100 ? 'Payment verified' : 'Already verified',
      };
    } catch (err) {
      this.logger.error(`ZarinPal verify error: ${(err as Error).message}`);
      throw new BadRequestException(`Verify error: ${(err as Error).message}`);
    }
  }

  async listAdmin(limit = 100) {
    const rows = await this.paymentRepo.find({
      order: { id: 'DESC' },
      take: Math.min(500, Math.max(1, limit)),
    });
    if (rows.length === 0) return [];

    const userIds = [...new Set(rows.map((r) => r.userId))];
    const accountIds = [...new Set(rows.map((r) => r.accountId))];
    const users = await this.userRepo.find({ where: { id: In(userIds) } });
    const userMap = new Map(users.map((u) => [u.id, u]));

    const accountMap = new Map<number, { label: string | null }>();
    await Promise.all(
      accountIds.map(async (id) => {
        try {
          const a = await this.accounts.findById(id);
          accountMap.set(id, { label: a.label ?? null });
        } catch {
          accountMap.set(id, { label: null });
        }
      }),
    );

    return rows.map((r) => {
      const user = userMap.get(r.userId);
      const account = accountMap.get(r.accountId);
      return {
        id: r.id,
        authority: r.authority,
        refId: r.refId != null ? String(r.refId) : null,
        packageId: r.packageId ?? '',
        amountToman: r.amountToman,
        amountRial: r.amountRial,
        creditUsdt: Number(r.creditUsdt),
        creditAsset: r.creditAsset ?? 'USDT',
        creditAmount: Number(r.creditAmount ?? r.creditUsdt),
        status: String(r.status).toLowerCase(),
        gateway: r.gateway,
        accountId: r.accountId,
        accountLabel: account?.label ?? null,
        userId: r.userId,
        userEmail: user?.email ?? null,
        userPhone: null as string | null,
        errorMessage: null as string | null,
        paidAt: r.status === 'PAID' ? r.updatedAt : null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    });
  }
}
