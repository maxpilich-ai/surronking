// Contact-form messages, kept so the team can read them on /team/messages
// (Module 11 step 2; owner 2026-12-09). Deleted after retention.messageYears,
// as the Privacy page says. Messages a bot sent into the trap field are never saved.
import type { DatabaseSync } from 'node:sqlite';
import { isoTime } from './auth.ts';
import type { ContactValues } from './contact.ts';

export interface StoredMessage extends ContactValues {
  id: number;
  received_at: string;
}

export function saveMessage(db: DatabaseSync, values: ContactValues, now = new Date()): void {
  db.prepare('INSERT INTO messages (received_at, name, email, message) VALUES (?, ?, ?, ?)')
    .run(isoTime(now), values.name, values.email, values.message);
}

/** Newest first. */
export function listMessages(db: DatabaseSync, limit = 200): StoredMessage[] {
  return db.prepare('SELECT id, received_at, name, email, message FROM messages ORDER BY received_at DESC, id DESC LIMIT ?')
    .all(limit).map((row) => ({ ...row }) as unknown as StoredMessage);
}

/** Deletes messages older than `years`. Returns how many were removed. */
export function pruneMessages(db: DatabaseSync, years: number, now = new Date()): number {
  if (!Number.isInteger(years) || years < 1) throw new Error(`Refusing to prune messages with years=${years}.`);
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  return Number(db.prepare('DELETE FROM messages WHERE received_at < ?').run(isoTime(cutoff)).changes);
}
