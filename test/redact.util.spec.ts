import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { redactSensitiveText } from '../src/common/redact.util';

describe('redactSensitiveText', () => {
  it('masks spoken English and Bangla PIN, OTP, and NID sequences', () => {
    assert.equal(
      redactSensitiveText('My OTP is 482910 and PIN: 12345'),
      'My OTP is [REDACTED] and PIN: [REDACTED]',
    );
    assert.equal(
      redactSensitiveText('আমার পিন নম্বর ৫৪৩২১ এবং ওটিপি: 998877'),
      'আমার পিন নম্বর [REDACTED] এবং ওটিপি: [REDACTED]',
    );
    assert.equal(
      redactSensitiveText('NID 19951234567890123'),
      'NID [REDACTED]',
    );
  });

  it('preserves helplines and ordinary speech without false positives', () => {
    const helplineText = 'Helplines: bKash 16247 | Nagad 16167';
    assert.equal(redactSensitiveText(helplineText), helplineText);
    const normalText = 'Please share your employee ID and branch name.';
    assert.equal(redactSensitiveText(normalText), normalText);
  });
});
