import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { BulletChatMessage } from './bullet-chat.entity';
import { BulletChatService } from './bullet-chat.service';
import { BulletChatController } from './bullet-chat.controller';
import { BulletChatGateway } from './bullet-chat.gateway';

@Module({
  imports: [TypeOrmModule.forFeature([BulletChatMessage]), AuthModule],
  controllers: [BulletChatController],
  providers: [BulletChatService, BulletChatGateway],
  exports: [BulletChatService],
})
export class BulletChatModule {}
