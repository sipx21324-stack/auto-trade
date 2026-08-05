import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard';
import { User } from '../user/user.entity';
import { MarketplaceService } from './marketplace.service';

class PublishDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  leanRunId?: number;

  @IsOptional()
  @IsString()
  visibility?: 'public' | 'private' | 'unlisted';
}

@ApiTags('marketplace')
@Controller('marketplace/strategies')
export class MarketplaceController {
  constructor(private readonly market: MarketplaceService) {}

  @Get()
  @ApiOperation({ summary: 'Public strategy marketplace feed' })
  list(@Query('limit') limit?: string) {
    return this.market.listPublic(Number(limit ?? 30));
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  mine(@Request() req: { user: User }) {
    return this.market.listMine(req.user.id);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.market.get(id);
  }

  @Post('publish')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Publish a Lean run / strategy to marketplace' })
  publish(@Request() req: { user: User }, @Body() body: PublishDto) {
    return this.market.publish({
      user: req.user,
      title: body.title,
      description: body.description,
      leanRunId: body.leanRunId,
      visibility: body.visibility,
    });
  }

  @Post(':id/like')
  @UseGuards(OptionalJwtGuard)
  like(@Param('id', ParseIntPipe) id: number) {
    return this.market.like(id);
  }

  @Post(':id/clone')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  clone(@Request() req: { user: User }, @Param('id', ParseIntPipe) id: number) {
    return this.market.clone(id, req.user);
  }
}
