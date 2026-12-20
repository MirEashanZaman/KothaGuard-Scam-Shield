import { Module } from '@nestjs/common';
import { AiModule } from './ai/ai.module';
import { AppController } from './app.controller';
import { CallsModule } from './calls/calls.module';
import { RelayGateway } from './relay.gateway';

@Module({
  imports: [AiModule, CallsModule],
  controllers: [AppController],
  providers: [RelayGateway],
})
export class AppModule {}
