import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import type { CallSessionState } from './risk-scorer.service';
import type { SessionRepository } from './session-repository.interface';

@Injectable()
export class JsonSessionRepository implements SessionRepository {
  private readonly logger = new Logger(JsonSessionRepository.name);
  private readonly filePath: string;

  constructor() {
    const configured = process.env.SESSION_STORE_PATH || 'data/sessions.json';
    this.filePath = path.resolve(process.cwd(), configured);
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
      return Array.isArray(parsed) ? (parsed as CallSessionState[]) : [];
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to load persisted sessions: ${message}`);
      return [];
    }
  }

  saveAll(sessions: CallSessionState[]): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tempPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(sessions, null, 2), 'utf8');
      fs.renameSync(tempPath, this.filePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to persist sessions: ${message}`);
    }
  }
}
