const LABELED_SECRET_REGEX =
  /\b(pin|otp|passcode|password|verification\s*code|secret\s*code|nid|national\s*id)\b(\s*(?:is|number|no\.?|:|-)?\s*)(\d[\d\s-]{2,16}\d)/gi;

const BANGLA_SECRET_REGEX =
  /(পিন|ওটিপি|কোড|পাসওয়ার্ড|পাসওয়ার্ড|এনআইডি)(\s*(?:নম্বর|নাম্বার|হলো|হল|:|-)?\s*)([0-9০-৯][0-9০-৯\s-]{2,16}[0-9০-৯])/gi;

const LONG_ID_OR_CARD_REGEX =
  /(?<!\+)\b(?:\d{4}[\s-]?){3}\d{4}\b|\b\d{10}\b|\b\d{13}\b|\b\d{17}\b/g;

export function redactSensitiveText(input: string): string {
  if (!input) {
    return input;
  }

  return input
    .replace(LABELED_SECRET_REGEX, '$1$2[REDACTED]')
    .replace(BANGLA_SECRET_REGEX, '$1$2[REDACTED]')
    .replace(LONG_ID_OR_CARD_REGEX, '[REDACTED]');
}
