import { Module } from '@nestjs/common';
import { RiskScorerService } from './risk-scorer.service';

@Module({
  providers: [RiskScorerService],
  exports: [RiskScorerService],
})
export class CallsModule {}
