'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  AlertsResponse,
  CallSessionState,
  HealthResponse,
  RiskFlags,
  SessionsResponse,
  SmsAlertPayload,
} from '@/types/kothaguard';

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

const POLL_INTERVAL_MS = 2000;

const FLAG_DEFINITIONS: Array<{
  key: keyof RiskFlags;
  label: string;
  weight: number;
}> = [
  { key: 'credentialHarvesting', label: 'PIN/OTP request', weight: 40 },
  { key: 'urgencyThreat', label: 'Account block threat', weight: 25 },
  { key: 'authorityImpersonation', label: 'Agent/bank impersonation', weight: 20 },
  { key: 'secrecyPressure', label: 'Secrecy/pressure', weight: 15 },
];

function getRiskLevel(score: number): 'low' | 'medium' | 'high' {
  if (score >= 75) {
    return 'high';
  }
  if (score >= 40) {
    return 'medium';
  }
  return 'low';
}

function formatTime(iso?: string): string {
  if (!iso) {
    return '--:--:--';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function speakerLabel(role: 'caller' | 'agent' | 'system'): string {
  if (role === 'caller') {
    return 'Caller';
  }
  if (role === 'agent') {
    return 'KothaGuard';
  }
  return 'System';
}

export default function DashboardClient() {
  const [healthy, setHealthy] = useState(false);
  const [sessions, setSessions] = useState<CallSessionState[]>([]);
  const [alerts, setAlerts] = useState<SmsAlertPayload[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  useEffect(() => {
    let active = true;

    const poll = async () => {
      try {
        const [healthRes, sessionsRes, alertsRes] = await Promise.all([
          fetch(`${API_BASE_URL}/health`, { cache: 'no-store' }),
          fetch(`${API_BASE_URL}/voice/sessions`, { cache: 'no-store' }),
          fetch(`${API_BASE_URL}/voice/alerts`, { cache: 'no-store' }),
        ]);

        if (!active) {
          return;
        }

        if (healthRes.ok) {
          const healthJson = (await healthRes.json()) as HealthResponse;
          setHealthy(healthJson.status === 'ok');
        } else {
          setHealthy(false);
        }

        if (sessionsRes.ok) {
          const sessionsJson = (await sessionsRes.json()) as SessionsResponse;
          const sorted = [...sessionsJson.sessions].sort(
            (a, b) =>
              new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
          );
          setSessions(sorted);
        }

        if (alertsRes.ok) {
          const alertsJson = (await alertsRes.json()) as AlertsResponse;
          setAlerts(alertsJson.alerts);
        }

        setLastUpdated(new Date().toISOString());
      } catch {
        if (active) {
          setHealthy(false);
        }
      }
    };

    void poll();
    const timer = setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const mergedAlerts = useMemo(() => {
    const byCallSid = new Map<string, SmsAlertPayload>();
    for (const session of sessions) {
      if (session.alertPayload) {
        byCallSid.set(session.alertPayload.callSid, session.alertPayload);
      }
    }
    for (const alert of alerts) {
      byCallSid.set(alert.callSid, alert);
    }
    return Array.from(byCallSid.values()).sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [alerts, sessions]);

  const activeCallsCount = useMemo(
    () => sessions.filter((s) => s.status === 'active').length,
    [sessions],
  );

  const highRiskCount = useMemo(
    () => sessions.filter((s) => s.riskScore >= 75).length,
    [sessions],
  );

  return (
    <main className="page-shell">
      <header className="topbar">
        <div className="brand-group">
          <h1 className="brand-title">KothaGuard: Scam Shield</h1>
          <p className="brand-subtitle">
            Live forwarded-call screening, Bangla/English stalling transcripts,
            and Twilio SMS alerts
          </p>
        </div>

        <div className="status-row">
          <span
            className={`pill ${healthy ? 'pill-online' : 'pill-offline'}`}
          >
            <span className="status-dot" />
            {healthy ? 'Backend Online' : 'Backend Offline'}
          </span>
          <span className="pill">
            Total Calls: {sessions.length}
          </span>
        </div>
      </header>

      <section className="metrics-grid">
        <div className="metric-card">
          <div className="metric-label">Total Calls Handled</div>
          <div className="metric-value">{sessions.length}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Active Calls</div>
          <div className="metric-value">{activeCallsCount}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">High Risk (&ge; 75)</div>
          <div className="metric-value">{highRiskCount}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">SMS Alerts Logged</div>
          <div className="metric-value">{mergedAlerts.length}</div>
        </div>
      </section>

      <div className="content-grid">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Call Sessions</h2>
            <span className="panel-meta">
              {lastUpdated ? `Synced ${formatTime(lastUpdated)}` : 'Polling every 2s'}
            </span>
          </div>

          <div className="panel-body">
            {sessions.length === 0 ? (
              <div className="empty-state">
                No call sessions yet. Forward a suspicious call to your Twilio
                number or trigger a test relay session to watch transcripts and
                risk scores appear live.
              </div>
            ) : (
              sessions.map((session) => {
                const level = getRiskLevel(session.riskScore);
                return (
                  <article
                    key={session.callSid}
                    className={`session-card ${
                      level === 'high' ? 'session-card-high' : ''
                    }`}
                  >
                    <div className="session-top">
                      <div className="caller-block">
                        <span className="caller-number">{session.from}</span>
                        <span className="call-sid">{session.callSid}</span>
                      </div>

                      <div className="badge-row">
                        <span className="badge badge-lang">
                          {session.language === 'en' ? 'EN' : 'BN'}
                        </span>
                        <span
                          className={`badge ${
                            session.status === 'active'
                              ? 'badge-active'
                              : 'badge-ended'
                          }`}
                        >
                          {session.status === 'active' ? 'Live' : 'Ended'}
                        </span>
                        {session.alertSent ? (
                          <span className="badge">SMS Logged</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="risk-section">
                      <div className="risk-header">
                        <span className="risk-label">Live Fraud Risk Meter</span>
                        <span className={`risk-score-text risk-${level}`}>
                          {session.riskScore} / 100
                        </span>
                      </div>
                      <div className="risk-track">
                        <div
                          className={`risk-fill risk-fill-${level}`}
                          style={{
                            width: `${Math.max(0, Math.min(100, session.riskScore))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flags-grid">
                      {FLAG_DEFINITIONS.map((flag) => {
                        const isActive = Boolean(session.flags[flag.key]);
                        return (
                          <span
                            key={flag.key}
                            className={`flag-chip ${
                              isActive ? 'flag-chip-active' : ''
                            }`}
                          >
                            {flag.label} (+{flag.weight})
                          </span>
                        );
                      })}
                    </div>

                    <div className="reason-line">
                      <strong>Summary:</strong> {session.shortReason}
                    </div>

                    <div className="transcript-box">
                      {session.transcript.length === 0 ? (
                        <div className="turn-text">
                          Waiting for speech transcript...
                        </div>
                      ) : (
                        session.transcript.map((turn, idx) => (
                          <div
                            key={`${session.callSid}-${idx}`}
                            className={`turn-row turn-${turn.role}`}
                          >
                            <div className="turn-meta">
                              <span>{speakerLabel(turn.role)}</span>
                              <span>{formatTime(turn.timestamp)}</span>
                            </div>
                            <div className="turn-text">{turn.text}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        <aside className="panel">
          <div className="panel-header">
            <h2 className="panel-title">SMS Alerts</h2>
            <span className="panel-meta">{mergedAlerts.length} logged</span>
          </div>

          <div className="panel-body">
            <div className="helpline-banner">
              Bangladesh Helplines: bKash 16247 | Nagad 16167
            </div>

            {mergedAlerts.length === 0 ? (
              <div className="empty-state">
                No SMS alerts triggered yet. Alerts fire once when a call
                reaches risk score 75+ or completes.
              </div>
            ) : (
              mergedAlerts.map((alert) => (
                <article key={alert.callSid} className="alert-card">
                  <div className="alert-top">
                    <span className="alert-score">
                      Risk {alert.riskScore}/100
                    </span>
                    <span className="badge">
                      {alert.deliveryStatus.toUpperCase()}
                    </span>
                  </div>

                  <div className="flags-grid">
                    {alert.activeFlags.length > 0 ? (
                      alert.activeFlags.map((flagKey) => {
                        const def = FLAG_DEFINITIONS.find(
                          (item) => item.key === flagKey,
                        );
                        return (
                          <span
                            key={flagKey}
                            className="flag-chip flag-chip-active"
                          >
                            {def ? def.label : flagKey}
                          </span>
                        );
                      })
                    ) : (
                      <span className="flag-chip">No high-risk flags</span>
                    )}
                  </div>

                  <pre className="alert-body">{alert.body}</pre>

                  <div className="alert-footer">
                    <span>{alert.callSid}</span>
                    <span>{formatTime(alert.createdAt)}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
