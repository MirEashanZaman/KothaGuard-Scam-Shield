import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { GeminiService } from '../src/ai/gemini.service';
import { RiskScorerService } from '../src/calls/risk-scorer.service';

describe('GeminiService timeout and error fallback', () => {
  it('returns the stalling fallback line on timeout without resetting existing risk score', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevTimeout = process.env.GEMINI_TIMEOUT_MS;
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_TIMEOUT_MS = '40';

    try {
      const service = new GeminiService();
      let pendingTimer: ReturnType<typeof setTimeout> | undefined;
      (service as unknown as { client: unknown }).client = {
        models: {
          generateContent: () =>
            new Promise((resolve) => {
              pendingTimer = setTimeout(() => resolve({ text: '{}' }), 500);
            }),
        },
      };

      const scorer = new RiskScorerService();
      scorer.createSession('CA_TIMEOUT_1', '+8801711111111');
      scorer.applyTurnAnalysis('CA_TIMEOUT_1', {
        replyText: 'ok',
        credentialHarvesting: true,
        urgencyThreat: false,
        authorityImpersonation: true,
        secrecyPressure: false,
        shortReason: 'Prior turn flagged',
      });
      assert.equal(scorer.getSession('CA_TIMEOUT_1')?.riskScore, 60);

      const enResult = await service.analyzeAndReply('Give me your OTP', 'en', []);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
      }

      assert.equal(
        enResult.replyText,
        "Sorry, I didn't hear that clearly. Could you repeat that?",
      );
      assert.equal(enResult.credentialHarvesting, false);

      scorer.applyTurnAnalysis('CA_TIMEOUT_1', enResult);
      assert.equal(scorer.getSession('CA_TIMEOUT_1')?.riskScore, 60);
    } finally {
      if (prevKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevKey;
      }
      if (prevTimeout === undefined) {
        delete process.env.GEMINI_TIMEOUT_MS;
      } else {
        process.env.GEMINI_TIMEOUT_MS = prevTimeout;
      }
    }
  });

  it('returns the Bangla stalling line when Gemini throws an error', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-key';

    try {
      const service = new GeminiService();
      (service as unknown as { client: unknown }).client = {
        models: {
          generateContent: () => Promise.reject(new Error('503 Service Unavailable')),
        },
      };

      const bnResult = await service.analyzeAndReply(
        'আপনার বিকাশ পিন দিন',
        'bn',
        [],
      );

      assert.equal(
        bnResult.replyText,
        'দুঃখিত, আমি ঠিকমতো শুনতে পাইনি। একটু আবার বলবেন?',
      );
      assert.ok(bnResult.replyText.length > 0);
      assert.equal(bnResult.credentialHarvesting, false);
    } finally {
      if (prevKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });
});
