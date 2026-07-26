import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/user.entity';
import { LBankModule } from '../lbank/lbank.module';
import { MailService } from './mail.service';
import { NotificationService } from './notification.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([User]), LBankModule],
  providers: [MailService, NotificationService],
  exports: [MailService, NotificationService],
})
export class NotificationModule {}
