import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import type { CallSessionState } from './risk-scorer.service';
import type { SessionRepository } from './session-repository.interface';

const DEFAULT_STALE_ACTIVE_MS = 30 * 60 * 1000;
const DEFAULT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_RECORDS = 200;

@Injectable()
export class JsonSessionRepository implements SessionRepository {
  private readonly logger = new Logger(JsonSessionRepository.name);
  private readonly filePath: string;
  private readonly staleActiveMs: number;
  private readonly retentionMs: number;
  private readonly maxRecords: number;
  private writeCounter = 0;

  constructor() {
    const configured = process.env.SESSION_STORE_PATH || 'data/sessions.json';
    this.filePath = path.resolve(process.cwd(), configured);
    this.staleActiveMs =
      Number(process.env.SESSION_STALE_MS) || DEFAULT_STALE_ACTIVE_MS;
    this.retentionMs =
      Number(process.env.SESSION_RETENTION_MS) || DEFAULT_RETENTION_MS;
    this.maxRecords =
      Number(process.env.SESSION_MAX_RECORDS) || DEFAULT_MAX_RECORDS;
  }

  loadAll(): CallSessionState[] {
    try {
      if (!fs.existsSync(this.filePath)) {
        return [];
      }
      const raw = fs.readFileSync(this.filePath, 'utf8').trim();
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }
      const cleaned = this.cleanupSessions(parsed as CallSessionState[]);
      if (cleaned.length !== parsed.length) {
        this.saveAll(cleaned);
      }
      return cleaned;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to load persisted sessions: ${message}`);
      return [];
    }
  }

  saveAll(sessions: CallSessionState[]): void {
    const cleaned = this.cleanupSessions(sessions);
    const dir = path.dirname(this.filePath);
    const tempPath = `${this.filePath}.${process.pid}.${Date.now()}.${++this.writeCounter}.tmp`;

    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(tempPath, JSON.stringify(cleaned, null, 2), 'utf8');
      fs.renameSync(tempPath, this.filePath);
    } catch (error) {
      if (fs.existsSync(tempPath)) {
        try {
          fs.unlinkSync(tempPath);
        } catch {}
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to persist sessions: ${message}`);
    }
  }

  private cleanupSessions(sessions: CallSessionState[]): CallSessionState[] {
    const now = Date.now();
    const normalized: CallSessionState[] = [];

    for (const session of sessions) {
      if (!session || typeof session.callSid !== 'string') {
        continue;
      }

      const lastTurnTs =
        session.transcript && session.transcript.length > 0
          ? Date.parse(session.transcript[session.transcript.length - 1].timestamp)
          : NaN;
      const startedTs = Date.parse(session.startedAt);
      const lastActivityTs = Number.isNaN(lastTurnTs) ? startedTs : lastTurnTs;

      let status = session.status;
      let endedAt = session.endedAt;

      if (
        status === 'active' &&
        !Number.isNaN(lastActivityTs) &&
        now - lastActivityTs > this.staleActiveMs
      ) {
        status = 'ended';
        endedAt = new Date(now).toISOString();
      }

      const referenceTs = endedAt ? Date.parse(endedAt) : startedTs;
      if (
        status === 'ended' &&
        !Number.isNaN(referenceTs) &&
        now - referenceTs > this.retentionMs
      ) {
        continue;
      }

      normalized.push({
        ...session,
        status,
        endedAt,
      });
    }

    normalized.sort((a, b) => {
      const aTs = Date.parse(a.startedAt) || 0;
      const bTs = Date.parse(b.startedAt) || 0;
      return bTs - aTs;
    });

    return normalized.slice(0, this.maxRecords);
  }
}
