import { EventEmitter } from 'events';
import { v4 as uuid } from 'uuid';
import { Notice } from '../shared/ipc';

const MAX_NOTICES = 20;

/**
 * In-memory only — these are transient operational signals (a bad hand-edit
 * to macros.json, a chord collision with another app), not part of the
 * macro config itself, so nothing here is persisted to disk.
 */
export class NoticeCenter extends EventEmitter {
  private notices: Notice[] = [];

  get all(): Notice[] {
    return this.notices;
  }

  push(level: Notice['level'], message: string): void {
    const notice: Notice = { id: uuid(), level, message, timestamp: Date.now() };
    this.notices = [notice, ...this.notices].slice(0, MAX_NOTICES);
    this.emit('changed', this.notices);
  }

  dismiss(id: string): void {
    this.notices = this.notices.filter((n) => n.id !== id);
    this.emit('changed', this.notices);
  }
}
