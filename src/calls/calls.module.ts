import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CallsController } from './calls.controller';
import { JsonSessionRepository } from './json-session.repository';
import { RiskScorerService } from './risk-scorer.service';
import { SESSION_REPOSITORY } from './session-repository.interface';
import { TwilioSignatureGuard } from './twilio-signature.guard';

@Module({
  imports: [AiModule, NotificationsModule],
  controllers: [CallsController],
  providers: [
    {
      provide: SESSION_REPOSITORY,
      useClass: JsonSessionRepository,
    },
    RiskScorerService,
    TwilioSignatureGuard,
  ],
  exports: [RiskScorerService],
})
export class CallsModule {}
