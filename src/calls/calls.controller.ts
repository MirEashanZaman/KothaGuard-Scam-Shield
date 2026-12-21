import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  GeminiService,
  type CallLanguage,
  type GeminiTurnAnalysis,
} from '../ai/gemini.service';
import { SmsService } from '../notifications/sms.service';
import { RiskScorerService } from './risk-scorer.service';
import { TwilioSignatureGuard } from './twilio-signature.guard';

interface TwilioVoiceWebhookBody {
  CallSid?: string;
  From?: string;
  CallStatus?: string;
}

interface SimulateTurnBody {
  callSid?: string;
  from?: string;
  language?: CallLanguage;
  voicePrompt?: string;
  endCall?: boolean;
  overrides?: Partial<GeminiTurnAnalysis>;
}

@Controller('voice')
export class CallsController {
  constructor(
    private readonly riskScorerService: RiskScorerService,
    private readonly smsService: SmsService,
    private readonly geminiService: GeminiService,
  ) {}

  @Post('incoming')
  @UseGuards(TwilioSignatureGuard)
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
      `    <ConversationRelay url="${this.escapeXml(relayUrl)}" welcomeGreeting="${this.escapeXml(welcomeGreeting)}" ttsProvider="Google" voice="bn-IN-Standard-A" transcriptionProvider="Google" language="bn-IN" dtmfDetection="true">`,
      '      <Language code="bn-IN" ttsProvider="Google" voice="bn-IN-Standard-A" transcriptionProvider="Google" />',
      '      <Language code="en-US" ttsProvider="Google" voice="en-US-Standard-C" transcriptionProvider="Google" />',
      '    </ConversationRelay>',
      '  </Connect>',
      '</Response>',
    ].join('\n');
  }

  @Post('status')
  @UseGuards(TwilioSignatureGuard)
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

  @Get('sessions/:callSid')
  getVoiceSessionById(@Param('callSid') callSid: string) {
    const session = this.riskScorerService.getSession(callSid);
    if (!session) {
      throw new NotFoundException(`Session not found for callSid=${callSid}`);
    }
    return session;
  }

  @Get('alerts')
  getVoiceAlerts() {
    const alerts = this.smsService.getAlertLogs();
    return {
      count: alerts.length,
      alerts,
    };
  }

  @Post('simulate-turn')
  @HttpCode(200)
  async simulateTurn(@Body() body: SimulateTurnBody) {
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ENABLE_SIMULATION !== 'true'
    ) {
      throw new ForbiddenException(
        'Simulation endpoint is disabled in production',
      );
    }

    const callSid = body?.callSid?.trim() || `SIM_${Date.now()}`;
    const from = body?.from?.trim() || '+8801700000000';
    const session = this.riskScorerService.createSession(callSid, from);

    if (body?.language === 'bn' || body?.language === 'en') {
      this.riskScorerService.setLanguage(callSid, body.language);
    }

    const voicePrompt = body?.voicePrompt?.trim();
    let analysis: GeminiTurnAnalysis | null = null;

    if (voicePrompt) {
      this.riskScorerService.appendTranscript(callSid, 'caller', voicePrompt);
      const current = this.riskScorerService.getSession(callSid) || session;

      if (body.overrides) {
        analysis = {
          replyText:
            body.overrides.replyText ||
            (current.language === 'en'
              ? 'Could you share your employee ID and branch name first?'
              : 'আগে আপনার এজেন্ট আইডি আর ব্রাঞ্চের নামটা বলবেন?'),
          credentialHarvesting: Boolean(body.overrides.credentialHarvesting),
          urgencyThreat: Boolean(body.overrides.urgencyThreat),
          authorityImpersonation: Boolean(body.overrides.authorityImpersonation),
          secrecyPressure: Boolean(body.overrides.secrecyPressure),
          shortReason:
            body.overrides.shortReason || 'Simulated scam turn evaluated',
        };
      } else {
        analysis = await this.geminiService.analyzeAndReply(
          voicePrompt,
          current.language,
          current.transcript,
        );
      }

      const updated = this.riskScorerService.applyTurnAnalysis(callSid, analysis);
      this.riskScorerService.appendTranscript(
        callSid,
        'agent',
        analysis.replyText,
      );

      if (updated && updated.riskScore >= 75 && !updated.alertSent) {
        const payload = await this.smsService.sendAlert(updated);
        if (payload) {
          this.riskScorerService.recordAlertSent(callSid, payload);
        }
      }
    }

    if (body?.endCall) {
      const ended = this.riskScorerService.endSession(callSid);
      if (ended && !ended.alertSent) {
        const payload = await this.smsService.sendAlert(ended);
        if (payload) {
          this.riskScorerService.recordAlertSent(callSid, payload);
        }
      }
    }

    const latest = this.riskScorerService.getSession(callSid) || session;
    return {
      session: latest,
      analysis,
      alertTriggered: latest.alertTriggered,
      alertSent: latest.alertSent,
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
