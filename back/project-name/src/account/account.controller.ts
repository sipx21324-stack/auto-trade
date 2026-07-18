import {
  Body,
  Controller,
  Delete,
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
import { Account } from './account.entity';
import { AccountService } from './account.service';
import { TransactionService } from './transaction.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { TransactionDto } from './dto/transaction.dto';
import { AmountDto } from './dto/amount.dto';

@ApiTags('accounts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('accounts')
export class AccountController {
  constructor(
    private readonly service: AccountService,
    private readonly transactions: TransactionService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a trading account (demo or real)' })
  @ApiResponse({ status: 201, type: Account })
  create(@Request() req: any, @Body() dto: CreateAccountDto) {
    return this.service.create(dto, req.user);
  }

  @Get()
  @ApiOperation({
    summary:
      'List accounts. Own accounts for users, all accounts for admins.',
  })
  @ApiResponse({ status: 200, type: [Account] })
  findAll(@Request() req: any) {
    return this.service.findAll(req.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single account (owner or admin)' })
  @ApiResponse({ status: 200, type: Account })
  findOne(@Request() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id, req.user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an account (owner or admin)' })
  @ApiResponse({ status: 200, type: Account })
  update(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.service.update(id, dto, req.user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an account (owner or admin)' })
  @ApiResponse({ status: 200, type: Object })
  remove(@Request() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id, req.user);
  }

  @Get(':id/transactions')
  @ApiOperation({ summary: 'List transactions for an account (owner or admin)' })
  listTransactions(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.transactions.listForAccount(id, req.user);
  }

  @Post(':id/deposit')
  @ApiOperation({ summary: 'Deposit into an account (demo or real)' })
  deposit(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AmountDto,
  ) {
    return this.transactions.create(id, { ...dto, kind: 'deposit' }, req.user);
  }

  @Post(':id/withdraw')
  @ApiOperation({ summary: 'Withdraw from a real account' })
  withdraw(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AmountDto,
  ) {
    return this.transactions.create(id, { ...dto, kind: 'withdrawal' }, req.user);
  }
}
