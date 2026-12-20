import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { RelayGateway } from './relay.gateway';

@Module({
  imports: [],
  controllers: [AppController],
  providers: [RelayGateway],
})
export class AppModule {}
