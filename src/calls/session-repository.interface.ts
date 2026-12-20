import type { CallSessionState } from './risk-scorer.service';

export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');

export interface SessionRepository {
  loadAll(): CallSessionState[];
  saveAll(sessions: CallSessionState[]): void;
}
