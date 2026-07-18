import { Controller, Get, Post, Param, Body, Patch, Query } from '@nestjs/common';
import { BotBetService } from './bot-bet.service';
import { BotBet } from './bot-bet.entity';
import { Bet } from './bet.entity';

@Controller('bot-bets')
export class BotBetController {
  constructor(private readonly botBetService: BotBetService) {}

  // --- Bot Management ---

  @Get()
  async findAllBots(): Promise<BotBet[]> {
    return this.botBetService.findAllBots();
  }

  @Get(':botName')
  async findBot(@Param('botName') botName: string): Promise<BotBet | null> {
    return this.botBetService.findBotByName(botName);
  }

  @Patch(':botName')
  async updateBot(
    @Param('botName') botName: string,
    @Body() body: Partial<BotBet>,
  ): Promise<BotBet | null> {
    return this.botBetService.updateBot(botName, body);
  }

  // --- Bot Bets ---

  @Get(':botName/bets')
  async getBotBets(
    @Param('botName') botName: string,
    @Query('limit') limit?: string,
  ): Promise<Bet[]> {
    return this.botBetService.getBotBets(botName, limit ? parseInt(limit) : 50);
  }

  @Post(':botName/bet')
  async placeManualBet(
    @Param('botName') botName: string,
    @Body() body: { amount?: number },
  ): Promise<Bet> {
    return this.botBetService.placeManualBet(botName, body.amount);
  }

  // --- Stats ---

  @Get(':botName/stats')
  async getBotStats(@Param('botName') botName: string) {
    return this.botBetService.getBotStats(botName);
  }

  @Get('stats/all')
  async getAllBotsStats() {
    return this.botBetService.getAllBotsStats();
  }
}
