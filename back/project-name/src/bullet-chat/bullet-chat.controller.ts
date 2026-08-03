import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../user/user.entity';
import { BulletChatService } from './bullet-chat.service';
import { BulletChatGateway } from './bullet-chat.gateway';
import { SendBulletDto } from './dto/send-bullet.dto';

@ApiTags('bullet-chat')
@Controller('bullet-chat')
export class BulletChatController {
  constructor(
    private readonly service: BulletChatService,
    private readonly gateway: BulletChatGateway,
  ) {}

  @Get('recent')
  @ApiOperation({ summary: 'Recent bullet comments for a symbol' })
  recent(
    @Query('symbol') symbol: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.recent(symbol, limit ? Number(limit) : 40);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send a bullet comment (auth required)' })
  async send(@Request() req: { user: User }, @Body() dto: SendBulletDto) {
    const view = await this.service.send(req.user, {
      symbol: dto.symbol,
      body: dto.body,
      sentiment: dto.sentiment,
    });
    this.gateway.broadcast(view.symbol, view);
    return view;
  }
}
