import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { LoginResponseDto } from './dto/login-response.dto';
import {
  ChangePasswordDto,
  DeleteAccountDto,
  UpdateProfileDto,
} from './dto/profile.dto';
import {
  GoogleAuthDto,
  KycReviewDto,
  LoginTotpDto,
  NotifyPrefsDto,
  TelegramAuthDto,
  TotpDisableDto,
  TotpEnableDto,
} from './dto/oauth.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly service: AuthService) {}

  @Post('login')
  @ApiOperation({ summary: 'Authenticate and receive a JWT' })
  @ApiResponse({ status: 201, type: LoginResponseDto })
  login(@Body() dto: LoginDto & { totpCode?: string }) {
    return this.service.login(dto);
  }

  @Post('login/totp')
  @ApiOperation({ summary: 'Complete login with Google Authenticator code' })
  completeTotp(@Body() dto: LoginTotpDto) {
    return this.service.completeTotpLogin(dto);
  }

  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiResponse({ status: 201, type: LoginResponseDto })
  register(@Body() dto: RegisterDto) {
    return this.service.register(dto);
  }

  @Post('telegram')
  @ApiOperation({ summary: 'Login / register via Telegram Mini App or Login Widget' })
  telegram(@Body() dto: TelegramAuthDto) {
    return this.service.loginWithTelegram(dto);
  }

  @Post('link/telegram')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  linkTelegram(@Request() req: any, @Body() dto: TelegramAuthDto) {
    return this.service.linkTelegram(req.user.id, dto);
  }

  @Post('telegram/link-url')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Create a t.me deep-link that attaches Telegram to the current email account',
  })
  telegramLinkUrl(@Request() req: any) {
    return this.service.createTelegramLinkDeepLink(req.user.id);
  }

  @Get('google')
  @ApiOperation({ summary: 'Redirect URL for Google OAuth' })
  googleStart(
    @Query('redirect_uri') redirectUri: string,
    @Query('state') state: string | undefined,
    @Res() res: Response,
  ) {
    const uri =
      redirectUri ||
      process.env.GOOGLE_REDIRECT_URI ||
      `${process.env.PUBLIC_APP_URL ?? 'http://localhost:3000'}/api/auth/google/callback`;
    const url = this.service.googleAuthUrl(uri, state);
    return res.redirect(url);
  }

  @Post('google')
  @ApiOperation({ summary: 'Exchange Google OAuth code for JWT' })
  google(@Body() dto: GoogleAuthDto) {
    return this.service.loginWithGoogle(dto);
  }

  @Post('link/google')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  linkGoogle(@Request() req: any, @Body() dto: GoogleAuthDto) {
    return this.service.linkGoogle(req.user.id, dto);
  }

  @Post('totp/setup')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  totpSetup(@Request() req: any) {
    return this.service.setupTotp(req.user.id);
  }

  @Post('totp/enable')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  totpEnable(@Request() req: any, @Body() dto: TotpEnableDto) {
    return this.service.enableTotp(req.user.id, dto);
  }

  @Post('totp/verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify TOTP for sensitive actions (AI trade confirm)' })
  totpVerify(@Request() req: any, @Body() body: { code?: string }) {
    return this.service.verifyTotpForUser(req.user.id, body?.code);
  }

  @Get('totp/status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  totpStatus(@Request() req: any) {
    return this.service.totpStatus(req.user.id);
  }

  @Post('totp/disable')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  totpDisable(@Request() req: any, @Body() dto: TotpDisableDto) {
    return this.service.disableTotp(req.user.id, dto);
  }

  @Patch('notify-prefs')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  notifyPrefs(@Request() req: any, @Body() dto: NotifyPrefsDto) {
    return this.service.updateNotifyPrefs(req.user.id, dto);
  }

  @Post('kyc')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  submitKyc(
    @Request() req: any,
    @UploadedFile() file: { buffer: Buffer; originalname: string },
  ) {
    return this.service.submitKyc(req.user.id, file as any);
  }

  @Get('kyc/pending')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  pendingKyc() {
    return this.service.listPendingKyc();
  }

  @Post('kyc/:userId/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  reviewKyc(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: KycReviewDto,
  ) {
    return this.service.reviewKyc(userId, dto.status, dto.note);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get the authenticated user (any role; callers enforce staff)',
  })
  me(@Request() req: any) {
    return req.user;
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user profile (any role)' })
  profile(@Request() req: any) {
    return req.user;
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update own name / email' })
  updateProfile(@Request() req: any, @Body() dto: UpdateProfileDto) {
    return this.service.updateProfile(req.user.id, dto);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change password (requires current password)' })
  async changePassword(@Request() req: any, @Body() dto: ChangePasswordDto) {
    await this.service.changePassword(req.user.id, dto);
    return { ok: true, message: 'رمز عبور تغییر کرد.' };
  }

  @Delete('account')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Permanently delete own account' })
  deleteAccount(@Request() req: any, @Body() dto: DeleteAccountDto) {
    return this.service.deleteAccount(req.user.id, dto);
  }
}
