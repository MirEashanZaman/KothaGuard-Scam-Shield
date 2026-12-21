import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { JsonSessionRepository } from '../src/calls/json-session.repository';
import { RiskScorerService } from '../src/calls/risk-scorer.service';

describe('RiskScorerService', () => {
  it('computes cumulative weighted risk scores (40/25/20/15) capped at 100', () => {
    const scorer = new RiskScorerService();
    const session = scorer.createSession('CA_RISK_1', '+8801711111111');

    assert.equal(session.riskScore, 0);
    assert.equal(session.language, 'bn');
    assert.equal(session.alertTriggered, false);
    assert.equal(session.alertSent, false);

    scorer.applyTurnAnalysis('CA_RISK_1', {
      replyText: 'আপনার এজেন্ট আইডি বলুন।',
      credentialHarvesting: false,
      urgencyThreat: false,
      authorityImpersonation: true,
      secrecyPressure: false,
      shortReason: 'Impersonated bKash agent',
    });
    assert.equal(scorer.getSession('CA_RISK_1')?.riskScore, 20);
    assert.equal(scorer.getSession('CA_RISK_1')?.alertTriggered, false);

    scorer.applyTurnAnalysis('CA_RISK_1', {
      replyText: 'একটু অপেক্ষা করুন।',
      credentialHarvesting: false,
      urgencyThreat: true,
      authorityImpersonation: true,
      secrecyPressure: false,
      shortReason: 'Threatened account suspension',
    });
    assert.equal(scorer.getSession('CA_RISK_1')?.riskScore, 45);

    scorer.applyTurnAnalysis('CA_RISK_1', {
      replyText: 'আমি পিন জানি না।',
      credentialHarvesting: true,
      urgencyThreat: false,
      authorityImpersonation: false,
      secrecyPressure: false,
      shortReason: 'Requested bKash PIN/OTP',
    });
    assert.equal(scorer.getSession('CA_RISK_1')?.riskScore, 85);
    assert.equal(scorer.getSession('CA_RISK_1')?.alertTriggered, true);

    scorer.applyTurnAnalysis('CA_RISK_1', {
      replyText: 'ব্রাঞ্চের নাম বলুন।',
      credentialHarvesting: true,
      urgencyThreat: true,
      authorityImpersonation: true,
      secrecyPressure: true,
      shortReason: 'Full scam pattern detected',
    });
    assert.equal(scorer.getSession('CA_RISK_1')?.riskScore, 100);
  });

  it('persists sessions atomically and marks stale active sessions as ended', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kothaguard-test-'));
    const storeFile = path.join(tempDir, 'sessions.json');
    const prevStore = process.env.SESSION_STORE_PATH;
    const prevStale = process.env.SESSION_STALE_MS;

    try {
      process.env.SESSION_STORE_PATH = storeFile;
      process.env.SESSION_STALE_MS = '1000';

      const repo1 = new JsonSessionRepository();
      const scorer1 = new RiskScorerService(repo1);
      const created = scorer1.createSession('CA_PERSIST_1', '+8801722222222');
      created.startedAt = new Date(Date.now() - 10_000).toISOString();
      repo1.saveAll([created]);

      const repo2 = new JsonSessionRepository();
      const scorer2 = new RiskScorerService(repo2);
      const reloaded = scorer2.getSession('CA_PERSIST_1');

      assert.ok(reloaded);
      assert.equal(reloaded.status, 'ended');
      assert.ok(reloaded.endedAt);
    } finally {
      if (prevStore === undefined) {
        delete process.env.SESSION_STORE_PATH;
      } else {
        process.env.SESSION_STORE_PATH = prevStore;
      }
      if (prevStale === undefined) {
        delete process.env.SESSION_STALE_MS;
      } else {
        process.env.SESSION_STALE_MS = prevStale;
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
