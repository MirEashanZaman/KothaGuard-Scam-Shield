import { Injectable } from '@nestjs/common';
import type {
  CallLanguage,
  ConversationTurn,
  GeminiTurnAnalysis,
} from '../ai/gemini.service';

export interface RiskFlags {
  credentialHarvesting: boolean;
  urgencyThreat: boolean;
  authorityImpersonation: boolean;
  secrecyPressure: boolean;
}

export interface CallSessionState {
  callSid: string;
  from: string;
  language: CallLanguage;
  status: 'active' | 'ended';
  startedAt: string;
  endedAt?: string;
  riskScore: number;
  alertTriggered: boolean;
  flags: RiskFlags;
  shortReason: string;
  transcript: ConversationTurn[];
}

const RISK_WEIGHTS: Record<keyof RiskFlags, number> = {
  credentialHarvesting: 40,
  urgencyThreat: 25,
  authorityImpersonation: 20,
  secrecyPressure: 15,
};

const ALERT_THRESHOLD = 75;

@Injectable()
export class RiskScorerService {
  private readonly sessions = new Map<string, CallSessionState>();

  createSession(callSid: string, from: string): CallSessionState {
    const existing = this.sessions.get(callSid);
    if (existing) {
      return existing;
    }

    const session: CallSessionState = {
      callSid,
      from: from || 'unknown',
      language: 'bn',
      status: 'active',
      startedAt: new Date().toISOString(),
      riskScore: 0,
      alertTriggered: false,
      flags: {
        credentialHarvesting: false,
        urgencyThreat: false,
        authorityImpersonation: false,
        secrecyPressure: false,
      },
      shortReason: 'Call started',
      transcript: [],
    };

    this.sessions.set(callSid, session);
    return session;
  }

  getSession(callSid: string): CallSessionState | undefined {
    return this.sessions.get(callSid);
  }

  getAllSessions(): CallSessionState[] {
    return Array.from(this.sessions.values());
  }

  setLanguage(
    callSid: string,
    language: CallLanguage,
  ): CallSessionState | undefined {
    const session = this.sessions.get(callSid);
    if (!session) {
      return undefined;
    }
    session.language = language;
    return session;
  }

  appendTranscript(
    callSid: string,
    role: ConversationTurn['role'],
    text: string,
  ): CallSessionState | undefined {
    const session = this.sessions.get(callSid);
    if (!session) {
      return undefined;
    }
    session.transcript.push({
      role,
      text,
      timestamp: new Date().toISOString(),
    });
    return session;
  }

  applyTurnAnalysis(
    callSid: string,
    analysis: GeminiTurnAnalysis,
  ): CallSessionState | undefined {
    const session = this.sessions.get(callSid);
    if (!session) {
      return undefined;
    }

    session.flags.credentialHarvesting =
      session.flags.credentialHarvesting || analysis.credentialHarvesting;
    session.flags.urgencyThreat =
      session.flags.urgencyThreat || analysis.urgencyThreat;
    session.flags.authorityImpersonation =
      session.flags.authorityImpersonation || analysis.authorityImpersonation;
    session.flags.secrecyPressure =
      session.flags.secrecyPressure || analysis.secrecyPressure;

    let score = 0;
    if (session.flags.credentialHarvesting) {
      score += RISK_WEIGHTS.credentialHarvesting;
    }
    if (session.flags.urgencyThreat) {
      score += RISK_WEIGHTS.urgencyThreat;
    }
    if (session.flags.authorityImpersonation) {
      score += RISK_WEIGHTS.authorityImpersonation;
    }
    if (session.flags.secrecyPressure) {
      score += RISK_WEIGHTS.secrecyPressure;
    }

    session.riskScore = Math.min(100, score);
    if (session.riskScore >= ALERT_THRESHOLD) {
      session.alertTriggered = true;
    }
    if (analysis.shortReason) {
      session.shortReason = analysis.shortReason;
    }

    return session;
  }

  endSession(callSid: string): CallSessionState | undefined {
    const session = this.sessions.get(callSid);
    if (!session) {
      return undefined;
    }
    if (session.status !== 'ended') {
      session.status = 'ended';
      session.endedAt = new Date().toISOString();
    }
    return session;
  }
}
