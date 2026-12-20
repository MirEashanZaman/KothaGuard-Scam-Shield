export type CallLanguage = 'bn' | 'en';

export interface RiskFlags {
  credentialHarvesting: boolean;
  urgencyThreat: boolean;
  authorityImpersonation: boolean;
  secrecyPressure: boolean;
}

export interface ConversationTurn {
  role: 'caller' | 'agent' | 'system';
  text: string;
  timestamp: string;
}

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

export interface CallSessionState {
  callSid: string;
  from: string;
  language: CallLanguage;
  status: 'active' | 'ended';
  startedAt: string;
  endedAt?: string;
  riskScore: number;
  alertTriggered: boolean;
  alertSent: boolean;
  alertPayload?: SmsAlertPayload;
  flags: RiskFlags;
  shortReason: string;
  transcript: ConversationTurn[];
}

export interface HealthResponse {
  status: string;
  service: string;
}

export interface SessionsResponse {
  count: number;
  sessions: CallSessionState[];
}

export interface AlertsResponse {
  count: number;
  alerts: SmsAlertPayload[];
}
