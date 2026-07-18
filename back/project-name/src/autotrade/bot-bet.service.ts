import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BotBet } from './bot-bet.entity';
import { Bet } from './bet.entity';
import { AutotradeSignal } from './autotrade-signal.entity';
import { LBankService } from '../lbank/lbank.service';

@Injectable()
export class BotBetService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BotBetService.name);
  private readonly botsEnabled: boolean;

  constructor(
    @InjectRepository(BotBet)
    private readonly botBetRepository: Repository<BotBet>,
    @InjectRepository(Bet)
    private readonly betRepository: Repository<Bet>,
    @InjectRepository(AutotradeSignal)
    private readonly signalRepository: Repository<AutotradeSignal>,
    private readonly lbankService: LBankService,
    private readonly config: ConfigService,
  ) {
    this.botsEnabled = this.config.get<string>('BOTS_ENABLED') === 'true';
  }

  async onApplicationBootstrap() {
    if (!this.botsEnabled) {
      this.logger.warn('Bot bets are DISABLED via BOTS_ENABLED=false');
      return;
    }
    await this.seedBots();
  }

  private async seedBots() {
    const count = await this.botBetRepository.count();
    if (count === 0) {
      const bots = [
        { botName: 'Bot-1', userId: 'bot_1_autotrade', betAmount: 10 },
        { botName: 'Bot-2', userId: 'bot_2_autotrade', betAmount: 25 },
        { botName: 'Bot-3', userId: 'bot_3_autotrade', betAmount: 50 },
      ];
      for (const bot of bots) {
        await this.botBetRepository.save(this.botBetRepository.create(bot));
      }
      this.logger.log('Seeded 3 bots');
    }
  }

  // Bot-1: Every 1 minute
  @Cron(CronExpression.EVERY_MINUTE)
  async handleBot1() {
    if (!this.botsEnabled) return;
    await this.runBotBet('Bot-1', '1');
  }

  // Bot-2: Every 5 minutes
  @Cron('0 */5 * * * *')
  async handleBot2() {
    if (!this.botsEnabled) return;
    await this.runBotBet('Bot-2', '5');
  }

  // Bot-3: Every 30 minutes
  @Cron(CronExpression.EVERY_30_MINUTES)
  async handleBot3() {
    if (!this.botsEnabled) return;
    await this.runBotBet('Bot-3', '30');
  }

  private async runBotBet(botName: string, resolution: string) {
    const bot = await this.botBetRepository.findOne({ where: { botName } });
    if (!bot || !bot.isActive) {
      return;
    }

    // Get latest active signal for this resolution
    const latestSignal = await this.signalRepository.findOne({
      where: { resolution, status: 'ACTIVE' },
      order: { timestamp: 'DESC' },
    });

    if (!latestSignal) {
      return;
    }

    // Skip if already bet on this signal
    if (bot.lastBetSignalId === latestSignal.id) {
      return;
    }

    // Get current price
    const ticker = await this.lbankService.getTicker('btc_usdt');
    const price = parseFloat(ticker.price);

    // Create bet
    const bet = this.betRepository.create({
      userId: bot.userId,
      betDirection: 'AUTO',
      amount: bot.betAmount,
      entryPrice: price,
      status: 'PENDING',
      signalId: latestSignal.id,
      message: `${botName} bet $${bot.betAmount} at $${price} (Signal: ${latestSignal.signalType})`,
    });

    await this.betRepository.save(bet);

    // Update bot's last bet signal
    bot.lastBetSignalId = latestSignal.id;
    await this.botBetRepository.save(bot);

    this.logger.log(`${botName} placed bet #${bet.id}: $${bot.betAmount} at $${price}`);
  }

  // --- API methods ---

  async findAllBots(): Promise<BotBet[]> {
    return this.botBetRepository.find({ order: { id: 'ASC' } });
  }

  async findBotByName(botName: string): Promise<BotBet | null> {
    return this.botBetRepository.findOne({ where: { botName } });
  }

  async updateBot(botName: string, updates: Partial<BotBet>): Promise<BotBet | null> {
    const bot = await this.botBetRepository.findOne({ where: { botName } });
    if (!bot) return null;

    Object.assign(bot, updates);
    return this.botBetRepository.save(bot);
  }

  async getBotBets(botName: string, limit = 50): Promise<Bet[]> {
    const bot = await this.botBetRepository.findOne({ where: { botName } });
    if (!bot) return [];

    return this.betRepository.find({
      where: { userId: bot.userId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async getBotStats(botName: string) {
    const bot = await this.botBetRepository.findOne({ where: { botName } });
    if (!bot) return null;

    const bets = await this.betRepository.find({
      where: { userId: bot.userId },
    });

    const won = bets.filter((b) => b.status === 'WON').length;
    const lost = bets.filter((b) => b.status === 'LOST').length;
    const pending = bets.filter((b) => b.status === 'PENDING').length;
    const totalWagered = bets.reduce((sum, b) => sum + Number(b.amount), 0);
    const totalPnl = bets
      .filter((b) => b.pnlPercentage != null)
      .reduce((sum, b) => sum + Number(b.pnlPercentage), 0);

    return {
      botName: bot.botName,
      isActive: bot.isActive,
      betAmount: bot.betAmount,
      totalBets: bets.length,
      won,
      lost,
      pending,
      winRate: bets.length > 0 ? ((won / (won + lost)) * 100).toFixed(1) : '0',
      totalWagered,
      totalPnl: parseFloat(totalPnl.toFixed(2)),
    };
  }

  async getAllBotsStats() {
    const bots = await this.botBetRepository.find({ order: { id: 'ASC' } });
    const stats = await Promise.all(
      bots.map((bot) => this.getBotStats(bot.botName)),
    );
    return stats.filter(Boolean);
  }

  async placeManualBet(botName: string, amount?: number) {
    const bot = await this.botBetRepository.findOne({ where: { botName } });
    if (!bot) throw new Error('Bot not found');
    if (!bot.isActive) throw new Error('Bot is disabled');

    const ticker = await this.lbankService.getTicker('btc_usdt');
    const price = parseFloat(ticker.price);
    const betAmount = amount || bot.betAmount;

    const bet = this.betRepository.create({
      userId: bot.userId,
      betDirection: 'AUTO',
      amount: betAmount,
      entryPrice: price,
      status: 'PENDING',
      message: `${botName} manual bet $${betAmount} at $${price}`,
    });

    return this.betRepository.save(bet);
  }
}
