import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { WebSocket } from 'ws';
import { GeminiService } from './ai/gemini.service';
import { RiskScorerService } from './calls/risk-scorer.service';
import { SmsService } from './notifications/sms.service';

interface RelayEvent {
  type?: string;
  callSid?: string;
  from?: string;
  voicePrompt?: string;
  digit?: string;
  utteranceUntilInterrupt?: string;
}

@WebSocketGateway({ path: '/relay' })
export class RelayGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RelayGateway.name);
  private readonly clientCallSids = new WeakMap<WebSocket, string>();
  private readonly clientTurnSeq = new WeakMap<WebSocket, number>();

  constructor(
    private readonly geminiService: GeminiService,
    private readonly riskScorerService: RiskScorerService,
    private readonly smsService: SmsService,
  ) {}

  handleConnection(client: WebSocket) {
    this.logger.log('WebSocket client connected on /relay');
    this.clientTurnSeq.set(client, 0);

    client.on('message', (raw: Buffer | string) => {
      const payload = typeof raw === 'string' ? raw : raw.toString('utf8');
      void this.handleMessage(client, payload);
    });
  }

  handleDisconnect(client: WebSocket) {
    const callSid = this.clientCallSids.get(client);
    if (callSid) {
      const ended = this.riskScorerService.endSession(callSid);
      this.logger.log(`Session ended on close for callSid=${callSid}`);
      if (ended && !ended.alertSent) {
        void this.dispatchAlertOnce(callSid);
      }
    } else {
      this.logger.log('WebSocket client disconnected from /relay');
    }
  }

  private async handleMessage(client: WebSocket, rawPayload: string) {
    let event: RelayEvent;
    try {
      event = JSON.parse(rawPayload) as RelayEvent;
    } catch {
      this.logger.warn('Ignoring non-JSON message on /relay');
      return;
    }

    switch (event.type) {
      case 'setup':
        this.handleSetup(client, event);
        break;
      case 'dtmf':
        this.handleDtmf(client, event);
        break;
      case 'prompt':
        await this.handlePrompt(client, event);
        break;
      case 'interrupt':
        this.handleInterrupt(client, event);
        break;
      default:
        this.logger.log(`Unhandled relay event type: ${String(event.type)}`);
        break;
    }
  }

  private handleSetup(client: WebSocket, event: RelayEvent) {
    const callSid = event.callSid || `call-${Date.now()}`;
    const from = event.from || 'unknown';
    this.clientCallSids.set(client, callSid);
    this.riskScorerService.createSession(callSid, from);
    this.riskScorerService.appendTranscript(
      callSid,
      'system',
      `Call connected from ${from}`,
    );
    this.logger.log(`Relay setup initialized for callSid=${callSid}`);
  }

  private handleDtmf(client: WebSocket, event: RelayEvent) {
    const callSid = this.ensureCallSid(client);
    const digit = event.digit;

    if (digit === '1') {
      this.riskScorerService.setLanguage(callSid, 'bn');
      this.riskScorerService.appendTranscript(
        callSid,
        'system',
        'Language switched to Bangla via DTMF 1',
      );
      this.sendLanguageSwitch(client, 'bn-IN');
      this.sendTextReply(client, 'জি, আমি বাংলায় কথা বলছি। বলুন?');
      return;
    }

    if (digit === '2') {
      this.riskScorerService.setLanguage(callSid, 'en');
      this.riskScorerService.appendTranscript(
        callSid,
        'system',
        'Language switched to English via DTMF 2',
      );
      this.sendLanguageSwitch(client, 'en-US');
      this.sendTextReply(
        client,
        'Okay, I can speak in English now. Who is calling please?',
      );
    }
  }

  private async handlePrompt(client: WebSocket, event: RelayEvent) {
    const voicePrompt = event.voicePrompt?.trim();
    if (!voicePrompt) {
      return;
    }

    const callSid = this.ensureCallSid(client);
    const session = this.riskScorerService.createSession(callSid, 'unknown');
    const turnSeq = (this.clientTurnSeq.get(client) || 0) + 1;
    this.clientTurnSeq.set(client, turnSeq);

    this.riskScorerService.appendTranscript(callSid, 'caller', voicePrompt);

    const analysis = await this.geminiService.analyzeAndReply(
      voicePrompt,
      session.language,
      session.transcript,
    );

    const updated = this.riskScorerService.applyTurnAnalysis(callSid, analysis);
    if (updated) {
      this.logger.log(
        `callSid=${callSid} riskScore=${updated.riskScore} reason="${updated.shortReason}"`,
      );
      if (updated.riskScore >= 75 && !updated.alertSent) {
        void this.dispatchAlertOnce(callSid);
      }
    }

    if (this.clientTurnSeq.get(client) !== turnSeq) {
      this.logger.log(
        `Superseded reply ignored after interrupt for callSid=${callSid}`,
      );
      return;
    }

    this.riskScorerService.appendTranscript(callSid, 'agent', analysis.replyText);
    this.sendTextReply(client, analysis.replyText);
  }

  private handleInterrupt(client: WebSocket, event: RelayEvent) {
    const callSid = this.clientCallSids.get(client);
    const nextSeq = (this.clientTurnSeq.get(client) || 0) + 1;
    this.clientTurnSeq.set(client, nextSeq);

    if (callSid) {
      const note = event.utteranceUntilInterrupt
        ? `Caller interrupted after: ${event.utteranceUntilInterrupt}`
        : 'Caller interrupted agent response';
      this.riskScorerService.appendTranscript(callSid, 'system', note);
      this.logger.log(`Interrupt handled for callSid=${callSid}`);
    }
  }

  private async dispatchAlertOnce(callSid: string) {
    const session = this.riskScorerService.getSession(callSid);
    if (!session || session.alertSent) {
      return;
    }
    const payload = await this.smsService.sendAlert(session);
    if (payload) {
      this.riskScorerService.recordAlertSent(callSid, payload);
    }
  }

  private ensureCallSid(client: WebSocket): string {
    const existing = this.clientCallSids.get(client);
    if (existing) {
      return existing;
    }
    const callSid = `call-${Date.now()}`;
    this.clientCallSids.set(client, callSid);
    this.riskScorerService.createSession(callSid, 'unknown');
    return callSid;
  }

  private sendLanguageSwitch(client: WebSocket, languageCode: 'bn-IN' | 'en-US') {
    if (client.readyState !== WebSocket.OPEN) {
      return;
    }
    client.send(
      JSON.stringify({
        type: 'language',
        ttsLanguage: languageCode,
        transcriptionLanguage: languageCode,
      }),
    );
  }

  private sendTextReply(client: WebSocket, token: string) {
    if (client.readyState !== WebSocket.OPEN) {
      return;
    }
    client.send(
      JSON.stringify({
        type: 'text',
        token,
        last: true,
      }),
    );
  }
}
