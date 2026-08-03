import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Position } from './position.entity';
import { PositionService } from './position.service';
import { OpenPositionDto, ClosePositionDto } from './dto/open-position.dto';
import { UpdatePositionDto } from './dto/update-position.dto';

@ApiTags('positions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('positions')
export class PositionController {
  constructor(private readonly service: PositionService) {}

  @Post()
  @ApiOperation({ summary: 'Open a position (market / limit / stop)' })
  @ApiResponse({ status: 201, type: Position })
  open(@Request() req: any, @Body() dto: OpenPositionDto) {
    return this.service.open(dto, req.user);
  }

  @Get()
  @ApiOperation({
    summary: 'List positions. Own for users, all for admins.',
  })
  @ApiResponse({ status: 200, type: [Position] })
  findAll(@Request() req: any) {
    return this.service.findAll(req.user);
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'List open positions for a user (admin)' })
  findOpenForUser(
    @Request() req: any,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.service.findOpenForUser(userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a position (owner or admin)' })
  @ApiResponse({ status: 200, type: Position })
  findOne(@Request() req: any, @Param('id', ParseIntPipe) id: number) {
    const all = this.service.findAll(req.user);
    return all.then((list) => list.find((p) => p.id === id));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update stop-loss / take-profit on an open position' })
  @ApiResponse({ status: 200, type: Position })
  updateLevels(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePositionDto,
  ) {
    return this.service.updateLevels(id, dto, req.user);
  }

  @Post(':id/close')
  @ApiOperation({ summary: 'Close a position at market or given price' })
  @ApiResponse({ status: 200, type: Position })
  close(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ClosePositionDto,
  ) {
    return this.service.close(id, dto, req.user);
  }
}
