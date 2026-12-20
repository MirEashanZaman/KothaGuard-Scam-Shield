import { Module } from '@nestjs/common';
import { AiModule } from './ai/ai.module';
import { AppController } from './app.controller';
import { CallsModule } from './calls/calls.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RelayGateway } from './relay.gateway';

@Module({
  imports: [AiModule, CallsModule, NotificationsModule],
  controllers: [AppController],
  providers: [RelayGateway],
})
export class AppModule {}
