import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/user.entity';
import { LBankModule } from '../lbank/lbank.module';
import { MailService } from './mail.service';
import { NotificationService } from './notification.service';
import { AdminAlertService } from './admin-alert.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([User]), LBankModule],
  providers: [MailService, NotificationService, AdminAlertService],
  exports: [MailService, NotificationService, AdminAlertService],
})
export class NotificationModule {}
