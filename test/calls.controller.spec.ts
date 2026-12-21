import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  type ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { getExpectedTwilioSignature } from 'twilio/lib/webhooks/webhooks';
import { GeminiService } from '../src/ai/gemini.service';
import { CallsController } from '../src/calls/calls.controller';
import { RiskScorerService } from '../src/calls/risk-scorer.service';
import { TwilioSignatureGuard } from '../src/calls/twilio-signature.guard';
import { SmsService } from '../src/notifications/sms.service';

describe('CallsController and TwilioSignatureGuard', () => {
  it('returns valid ConversationRelay TwiML on POST /voice/incoming', () => {
    const prevWss = process.env.PUBLIC_WSS_URL;
    process.env.PUBLIC_WSS_URL = 'wss://test-tunnel.trycloudflare.com/relay';

    try {
      const riskScorer = new RiskScorerService();
      const smsService = new SmsService();
      const geminiService = new GeminiService();
      const controller = new CallsController(
        riskScorer,
        smsService,
        geminiService,
      );

      const req = { headers: { host: 'localhost:3000' } } as Request;
      const xml = controller.handleIncoming(
        { CallSid: 'CA_TWIML_1', From: '+8801700001234' },
        req,
      );

      assert.ok(xml.includes('<?xml version="1.0" encoding="UTF-8"?>'));
      assert.ok(xml.includes('<Connect>'));
      assert.ok(xml.includes('<ConversationRelay'));
      assert.ok(xml.includes('url="wss://test-tunnel.trycloudflare.com/relay"'));
      assert.ok(xml.includes('language="bn-IN"'));
      assert.ok(xml.includes('dtmfDetection="true"'));
      assert.ok(xml.includes('code="en-US"'));

      const detail = controller.getVoiceSessionById('CA_TWIML_1');
      assert.equal(detail.from, '+8801700001234');

      assert.throws(
        () => controller.getVoiceSessionById('CA_MISSING'),
        NotFoundException,
      );
    } finally {
      if (prevWss === undefined) {
        delete process.env.PUBLIC_WSS_URL;
      } else {
        process.env.PUBLIC_WSS_URL = prevWss;
      }
    }
  });

  it('simulates scam turns and deduplicates SMS across high-risk and /voice/status', async () => {
    const prevSid = process.env.TWILIO_ACCOUNT_SID;
    const prevToken = process.env.TWILIO_AUTH_TOKEN;
    const prevNodeEnv = process.env.NODE_ENV;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    process.env.NODE_ENV = 'test';

    try {
      const riskScorer = new RiskScorerService();
      const smsService = new SmsService();
      const geminiService = new GeminiService();
      const controller = new CallsController(
        riskScorer,
        smsService,
        geminiService,
      );

      const result = await controller.simulateTurn({
        callSid: 'CA_SIM_1',
        from: '+8801788888888',
        language: 'en',
        voicePrompt: 'I am from bKash, give me your OTP or account blocks now.',
        overrides: {
          replyText: 'Please share your employee ID and branch name first.',
          credentialHarvesting: true,
          urgencyThreat: true,
          authorityImpersonation: true,
          secrecyPressure: false,
          shortReason: 'Fake bKash agent demanded OTP',
        },
      });

      assert.equal(result.session.riskScore, 85);
      assert.equal(result.alertTriggered, true);
      assert.equal(result.alertSent, true);
      assert.equal(smsService.getAlertLogs().length, 1);

      const statusRes = await controller.handleStatus({
        CallSid: 'CA_SIM_1',
        From: '+8801788888888',
        CallStatus: 'completed',
      });
      assert.equal(statusRes.ok, true);
      assert.equal(statusRes.alertSent, true);
      assert.equal(smsService.getAlertLogs().length, 1);
    } finally {
      if (prevSid !== undefined) {
        process.env.TWILIO_ACCOUNT_SID = prevSid;
      }
      if (prevToken !== undefined) {
        process.env.TWILIO_AUTH_TOKEN = prevToken;
      }
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
    }
  });

  it('enforces Twilio webhook signature validation when enabled', () => {
    const prevValidate = process.env.TWILIO_VALIDATE_SIGNATURE;
    const prevToken = process.env.TWILIO_AUTH_TOKEN;
    const prevBase = process.env.PUBLIC_BASE_URL;

    try {
      const guard = new TwilioSignatureGuard();

      process.env.TWILIO_VALIDATE_SIGNATURE = 'false';
      const bypassCtx = {
        switchToHttp: () => ({
          getRequest: () => ({ headers: {}, originalUrl: '/voice/incoming', body: {} }),
        }),
      } as unknown as ExecutionContext;
      assert.equal(guard.canActivate(bypassCtx), true);

      process.env.TWILIO_VALIDATE_SIGNATURE = 'true';
      process.env.TWILIO_AUTH_TOKEN = 'test_secret_token';
      process.env.PUBLIC_BASE_URL = 'https://demo.trycloudflare.com';

      const params = { CallSid: 'CA_SIG_1', From: '+8801700000000' };
      const url = 'https://demo.trycloudflare.com/voice/incoming';
      const validSig = getExpectedTwilioSignature(
        'test_secret_token',
        url,
        params,
      );

      const validCtx = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: { 'x-twilio-signature': validSig },
            originalUrl: '/voice/incoming',
            body: params,
          }),
        }),
      } as unknown as ExecutionContext;
      assert.equal(guard.canActivate(validCtx), true);

      const invalidCtx = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: { 'x-twilio-signature': 'invalid-signature' },
            originalUrl: '/voice/incoming',
            body: params,
          }),
        }),
      } as unknown as ExecutionContext;
      assert.throws(() => guard.canActivate(invalidCtx), ForbiddenException);
    } finally {
      if (prevValidate === undefined) {
        delete process.env.TWILIO_VALIDATE_SIGNATURE;
      } else {
        process.env.TWILIO_VALIDATE_SIGNATURE = prevValidate;
      }
      if (prevToken === undefined) {
        delete process.env.TWILIO_AUTH_TOKEN;
      } else {
        process.env.TWILIO_AUTH_TOKEN = prevToken;
      }
      if (prevBase === undefined) {
        delete process.env.PUBLIC_BASE_URL;
      } else {
        process.env.PUBLIC_BASE_URL = prevBase;
      }
    }
  });
});
