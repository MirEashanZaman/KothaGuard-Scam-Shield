import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { CallsController } from './calls.controller';
import { JsonSessionRepository } from './json-session.repository';
import { RiskScorerService } from './risk-scorer.service';
import { SESSION_REPOSITORY } from './session-repository.interface';

@Module({
  imports: [NotificationsModule],
  controllers: [CallsController],
  providers: [
    {
      provide: SESSION_REPOSITORY,
      useClass: JsonSessionRepository,
    },
    RiskScorerService,
  ],
  exports: [RiskScorerService],
})
export class CallsModule {}
