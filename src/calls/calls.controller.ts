import { Body, Controller, Get, Header, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { SmsService } from '../notifications/sms.service';
import { RiskScorerService } from './risk-scorer.service';

interface TwilioVoiceWebhookBody {
  CallSid?: string;
  From?: string;
  CallStatus?: string;
}

@Controller('voice')
export class CallsController {
  constructor(
    private readonly riskScorerService: RiskScorerService,
    private readonly smsService: SmsService,
  ) {}

  @Post('incoming')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml')
  handleIncoming(
    @Body() body: TwilioVoiceWebhookBody,
    @Req() req: Request,
  ): string {
    if (body?.CallSid) {
      this.riskScorerService.createSession(
        body.CallSid,
        body.From || 'unknown',
      );
    }

    const relayUrl = this.resolveRelayUrl(req);
    const welcomeGreeting =
      'হ্যালো, কে বলছেন? বাংলার জন্য ১, আর ইংরেজির জন্য ২ চাপুন। Hello, press 1 for Bangla or 2 for English.';

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<Response>',
      '  <Connect>',
      `    <ConversationRelay url="${this.escapeXml(relayUrl)}" welcomeGreeting="${this.escapeXml(welcomeGreeting)}" ttsProvider="Google" transcriptionProvider="Google" language="bn-IN" dtmfDetection="true">`,
      '      <Language code="bn-IN" ttsProvider="Google" transcriptionProvider="Google" />',
      '      <Language code="en-US" ttsProvider="Google" transcriptionProvider="Google" />',
      '    </ConversationRelay>',
      '  </Connect>',
      '</Response>',
    ].join('\n');
  }

  @Post('status')
  @HttpCode(200)
  async handleStatus(@Body() body: TwilioVoiceWebhookBody) {
    const callSid = body?.CallSid;
    if (!callSid) {
      return { ok: false, reason: 'Missing CallSid' };
    }

    const existing =
      this.riskScorerService.getSession(callSid) ||
      this.riskScorerService.createSession(callSid, body.From || 'unknown');

    const ended = this.riskScorerService.endSession(existing.callSid) || existing;

    if (!ended.alertSent) {
      const payload = await this.smsService.sendAlert(ended);
      if (payload) {
        this.riskScorerService.recordAlertSent(ended.callSid, payload);
      }
    }

    const latest = this.riskScorerService.getSession(callSid) || ended;
    return {
      ok: true,
      callSid: latest.callSid,
      callStatus: body.CallStatus || latest.status,
      riskScore: latest.riskScore,
      alertSent: latest.alertSent,
    };
  }

  @Get('sessions')
  getVoiceSessions() {
    const sessions = this.riskScorerService.getAllSessions();
    return {
      count: sessions.length,
      sessions,
    };
  }

  @Get('alerts')
  getVoiceAlerts() {
    const alerts = this.smsService.getAlertLogs();
    return {
      count: alerts.length,
      alerts,
    };
  }

  private resolveRelayUrl(req: Request): string {
    const configured = process.env.PUBLIC_WSS_URL?.trim();
    if (configured) {
      return configured;
    }
    const host = req.headers.host || 'localhost:3000';
    return `wss://${host}/relay`;
  }

  private escapeXml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }
}
