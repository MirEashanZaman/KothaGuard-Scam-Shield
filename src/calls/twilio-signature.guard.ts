import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Request } from 'express';
import { validateRequest } from 'twilio';

@Injectable()
export class TwilioSignatureGuard implements CanActivate {
  private readonly logger = new Logger(TwilioSignatureGuard.name);

  canActivate(context: ExecutionContext): boolean {
    if (process.env.TWILIO_VALIDATE_SIGNATURE !== 'true') {
      return true;
    }

    const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    if (!authToken) {
      this.logger.error(
        'TWILIO_VALIDATE_SIGNATURE is enabled but TWILIO_AUTH_TOKEN is missing',
      );
      throw new ForbiddenException('Twilio signature validation misconfigured');
    }

    const req = context.switchToHttp().getRequest<Request>();
    const signatureHeader = req.headers['x-twilio-signature'];
    const signature = Array.isArray(signatureHeader)
      ? signatureHeader[0]
      : signatureHeader;

    if (!signature) {
      throw new ForbiddenException('Missing Twilio signature header');
    }

    const url = this.resolveWebhookUrl(req);
    const params =
      req.body && typeof req.body === 'object'
        ? (req.body as Record<string, string>)
        : {};

    const valid = validateRequest(authToken, signature, url, params);
    if (!valid) {
      this.logger.warn(`Invalid Twilio signature for ${url}`);
      throw new ForbiddenException('Invalid Twilio webhook signature');
    }

    return true;
  }

  private resolveWebhookUrl(req: Request): string {
    const baseUrl = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
    if (baseUrl) {
      return `${baseUrl}${req.originalUrl}`;
    }
    const forwardedProto = req.headers['x-forwarded-proto'];
    const proto = Array.isArray(forwardedProto)
      ? forwardedProto[0]
      : forwardedProto || req.protocol || 'https';
    const forwardedHost = req.headers['x-forwarded-host'];
    const host = Array.isArray(forwardedHost)
      ? forwardedHost[0]
      : forwardedHost || req.headers.host || 'localhost:3000';
    return `${proto}://${host}${req.originalUrl}`;
  }
}
