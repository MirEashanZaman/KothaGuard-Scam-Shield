import { Injectable, Logger } from '@nestjs/common';
import { Twilio } from 'twilio';
import type { CallSessionState, RiskFlags } from '../calls/risk-scorer.service';
import { redactSensitiveText } from '../common/redact.util';

export interface SmsAlertPayload {
  callSid: string;
  to: string;
  from: string;
  body: string;
  riskScore: number;
  activeFlags: Array<keyof RiskFlags>;
  shortReason: string;
  deliveryStatus: 'sent' | 'simulated' | 'failed';
  messageSid?: string;
  error?: string;
  createdAt: string;
}

const HELPLINES = 'bKash 16247 | Nagad 16167';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly sentCallSids = new Set<string>();
  private readonly alertLogs: SmsAlertPayload[] = [];
  private readonly twilioClient: Twilio | null;
  private readonly fromNumber: string;
  private readonly alertPhone: string;

  constructor() {
    const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    this.fromNumber = process.env.TWILIO_FROM_NUMBER?.trim() || '';
    this.alertPhone = process.env.USER_ALERT_PHONE?.trim() || '';

    this.twilioClient =
      accountSid && authToken ? new Twilio(accountSid, authToken) : null;
  }

  getAlertLogs(): SmsAlertPayload[] {
    return [...this.alertLogs];
  }

  hasSentAlert(callSid: string): boolean {
    return this.sentCallSids.has(callSid);
  }

  async sendAlert(session: CallSessionState): Promise<SmsAlertPayload | null> {
    if (session.alertSent || this.sentCallSids.has(session.callSid)) {
      this.logger.log(
        `Skipping duplicate SMS alert for callSid=${session.callSid}`,
      );
      return null;
    }

    this.sentCallSids.add(session.callSid);

    const safeReason = redactSensitiveText(session.shortReason);
    const activeFlags = this.extractActiveFlags(session.flags);
    const body = this.formatSmsBody(session, activeFlags, safeReason);
    const payload: SmsAlertPayload = {
      callSid: session.callSid,
      to: this.alertPhone || 'unconfigured',
      from: this.fromNumber || 'unconfigured',
      body,
      riskScore: session.riskScore,
      activeFlags,
      shortReason: safeReason,
      deliveryStatus: 'simulated',
      createdAt: new Date().toISOString(),
    };

    if (this.twilioClient && this.fromNumber && this.alertPhone) {
      try {
        const message = await this.twilioClient.messages.create({
          to: this.alertPhone,
          from: this.fromNumber,
          body,
        });
        payload.deliveryStatus = 'sent';
        payload.messageSid = message.sid;
      } catch (error) {
        payload.deliveryStatus = 'failed';
        payload.error = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Twilio SMS send failed for callSid=${session.callSid}: ${payload.error}`,
        );
      }
    } else {
      this.logger.warn(
        `Twilio SMS credentials incomplete; logging simulated SMS payload for callSid=${session.callSid}`,
      );
    }

    this.alertLogs.push(payload);
    this.logger.log(`SMS_ALERT_PAYLOAD ${JSON.stringify(payload)}`);
    return payload;
  }

  private extractActiveFlags(flags: RiskFlags): Array<keyof RiskFlags> {
    return (Object.keys(flags) as Array<keyof RiskFlags>).filter(
      (key) => flags[key],
    );
  }

  private formatSmsBody(
    session: CallSessionState,
    activeFlags: Array<keyof RiskFlags>,
    safeReason: string,
  ): string {
    const flagSummary =
      activeFlags.length > 0 ? activeFlags.join(', ') : 'none';
    return [
      `KothaGuard Alert | Risk: ${session.riskScore}/100`,
      `Caller: ${session.from}`,
      `Flags: ${flagSummary}`,
      `Summary: ${safeReason}`,
      `Helplines: ${HELPLINES}`,
    ].join('\n');
  }
}
