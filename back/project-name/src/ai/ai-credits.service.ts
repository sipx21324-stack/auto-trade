import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import axios from 'axios';
import { Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { AiPayment } from './ai-payment.entity';

export const AI_CREDIT_PACKAGES = [
  { id: 'p50', credits: 50, amountRial: 50_000, label: '۵۰ توکن' },
  { id: 'p100', credits: 100, amountRial: 90_000, label: '۱۰۰ توکن' },
  { id: 'p200', credits: 200, amountRial: 160_000, label: '۲۰۰ توکن' },
] as const;

@Injectable()
export class AiCreditsService {
  private readonly logger = new Logger(AiCreditsService.name);
  private readonly merchantId: string;
  private readonly sandbox: boolean;
  private readonly callbackUrl: string;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(AiPayment)
    private readonly paymentRepo: Repository<AiPayment>,
  ) {
    this.sandbox = (this.config.get<string>('ZARINPAL_SANDBOX') ?? 'true') !== 'false';
    this.merchantId =
      this.config.get<string>('ZARINPAL_MERCHANT_ID') ??
      'XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX';
    this.callbackUrl =
      this.config.get<string>('ZARINPAL_CALLBACK_URL') ??
      'http://localhost:3000/ai/credits/callback';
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

  packages() {
    return AI_CREDIT_PACKAGES.map((p) => ({ ...p }));
  }

  async getBalance(userId: number): Promise<{ credits: number }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    return { credits: user.aiCredits ?? 0 };
  }

  async requireCredits(userId: number, need = 1): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if ((user.aiCredits ?? 0) < need) {
      throw new BadRequestException(
        'موجودی توکن هوش مصنوعی کافی نیست. از منو شارژ کنید.',
      );
    }
  }

  async deduct(userId: number, amount = 1): Promise<number> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if ((user.aiCredits ?? 0) < amount) {
      throw new BadRequestException(
        'موجودی توکن هوش مصنوعی کافی نیست. از منو شارژ کنید.',
      );
    }
    user.aiCredits = (user.aiCredits ?? 0) - amount;
    await this.userRepo.save(user);
    return user.aiCredits;
  }

  async createCharge(
    userId: number,
    packageId: string,
  ): Promise<{ paymentUrl: string; authority: string; credits: number; amountRial: number }> {
    const pack = AI_CREDIT_PACKAGES.find((p) => p.id === packageId);
    if (!pack) throw new BadRequestException('Invalid package');

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const payment = await this.paymentRepo.save(
      this.paymentRepo.create({
        userId,
        credits: pack.credits,
        amountRial: pack.amountRial,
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
          amount: pack.amountRial,
          callback_url: `${this.callbackUrl}?paymentId=${payment.id}`,
          description: `CELORAX AI tokens — ${pack.credits} credits`,
          metadata: { email: user.email, payment_id: String(payment.id) },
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

      return {
        paymentUrl: this.startPayUrl(authority),
        authority,
        credits: pack.credits,
        amountRial: pack.amountRial,
      };
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      this.logger.error(`ZarinPal request error: ${(err as Error).message}`);
      payment.status = 'FAILED';
      await this.paymentRepo.save(payment);
      throw new BadRequestException(
        `ZarinPal sandbox error: ${(err as Error).message}`,
      );
    }
  }

  async verifyCallback(params: {
    Authority?: string;
    Status?: string;
    paymentId?: string;
  }): Promise<{ ok: boolean; credits: number; balance: number; message: string }> {
    const authority = params.Authority;
    const status = params.Status;
    if (!authority) {
      throw new BadRequestException('Authority missing');
    }

    const payment = await this.paymentRepo.findOne({
      where: params.paymentId
        ? { id: parseInt(params.paymentId, 10) }
        : { authority },
    });
    if (!payment) throw new NotFoundException('Payment not found');

    if (payment.status === 'PAID') {
      const bal = await this.getBalance(payment.userId);
      return {
        ok: true,
        credits: payment.credits,
        balance: bal.credits,
        message: 'Already verified',
      };
    }

    if (status !== 'OK') {
      payment.status = 'CANCELLED';
      await this.paymentRepo.save(payment);
      return {
        ok: false,
        credits: 0,
        balance: (await this.getBalance(payment.userId)).credits,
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
      // 100 = OK, 101 = already verified
      if (code !== 100 && code !== 101) {
        payment.status = 'FAILED';
        await this.paymentRepo.save(payment);
        return {
          ok: false,
          credits: 0,
          balance: (await this.getBalance(payment.userId)).credits,
          message: `Verify failed (code=${code})`,
        };
      }

      payment.status = 'PAID';
      payment.refId = refId != null ? String(refId) : null;
      await this.paymentRepo.save(payment);

      const user = await this.userRepo.findOne({ where: { id: payment.userId } });
      if (!user) throw new NotFoundException('User not found');

      // code 100 = first verify; 101 = already verified at gateway (do not re-credit)
      if (code === 100) {
        user.aiCredits = (user.aiCredits ?? 0) + payment.credits;
        await this.userRepo.save(user);
        this.logger.log(
          `AI credits +${payment.credits} for user #${user.id} (ref=${refId})`,
        );
      }

      return {
        ok: true,
        credits: code === 100 ? payment.credits : 0,
        balance: user.aiCredits,
        message: code === 100 ? 'Payment verified' : 'Already verified',
      };
    } catch (err) {
      this.logger.error(`ZarinPal verify error: ${(err as Error).message}`);
      throw new BadRequestException(`Verify error: ${(err as Error).message}`);
    }
  }
}
