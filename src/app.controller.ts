import { Controller, Get } from '@nestjs/common';
import { RiskScorerService } from './calls/risk-scorer.service';

@Controller()
export class AppController {
  constructor(private readonly riskScorerService: RiskScorerService) {}

  @Get('health')
  getHealth() {
    return {
      status: 'ok',
      service: 'kothaguard-scam-shield',
    };
  }

  @Get('voice/sessions')
  getVoiceSessions() {
    const sessions = this.riskScorerService.getAllSessions();
    return {
      count: sessions.length,
      sessions,
    };
  }
}
