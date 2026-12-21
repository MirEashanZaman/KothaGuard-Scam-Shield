import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import type { CallSessionState } from '../src/calls/risk-scorer.service';
import { SmsService } from '../src/notifications/sms.service';

describe('SmsService', () => {
  it('formats scam alert with helplines and deduplicates repeat sends per callSid', async () => {
    const prevSid = process.env.TWILIO_ACCOUNT_SID;
    const prevToken = process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;

    try {
      const smsService = new SmsService();
      const session: CallSessionState = {
        callSid: 'CA_SMS_DEDUP_1',
        from: '+8801799999999',
        language: 'bn',
        status: 'active',
        startedAt: new Date().toISOString(),
        riskScore: 85,
        alertTriggered: true,
        alertSent: false,
        flags: {
          credentialHarvesting: true,
          urgencyThreat: true,
          authorityImpersonation: true,
          secrecyPressure: false,
        },
        shortReason: 'Fake Nagad agent requested OTP',
        transcript: [],
      };

      const first = await smsService.sendAlert(session);
      assert.ok(first);
      assert.equal(first.callSid, 'CA_SMS_DEDUP_1');
      assert.equal(first.riskScore, 85);
      assert.equal(first.deliveryStatus, 'simulated');
      assert.ok(first.body.includes('Risk: 85/100'));
      assert.ok(first.body.includes('+8801799999999'));
      assert.ok(first.body.includes('credentialHarvesting'));
      assert.ok(first.body.includes('Fake Nagad agent requested OTP'));
      assert.ok(first.body.includes('bKash 16247 | Nagad 16167'));

      const duplicate = await smsService.sendAlert(session);
      assert.equal(duplicate, null);
      assert.equal(smsService.getAlertLogs().length, 1);
      assert.equal(smsService.hasSentAlert('CA_SMS_DEDUP_1'), true);
    } finally {
      if (prevSid !== undefined) {
        process.env.TWILIO_ACCOUNT_SID = prevSid;
      }
      if (prevToken !== undefined) {
        process.env.TWILIO_AUTH_TOKEN = prevToken;
      }
    }
  });
});
