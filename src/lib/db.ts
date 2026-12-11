// The only file that talks to SQLite. Everything else asks this file.
//
// The database is ONE file, DATA_DIR/surronking.db, outside the project.
// It uses Node's built-in SQLite (node:sqlite), so there is nothing to install.
// `DatabaseSync` is the name the type labels know. Node also calls it
// `Database`; it is the same class. Rename here once @types/node catches up.
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { assertDataDirOutside, loadConfig } from './config.ts';

export const DATABASE_FILE = 'surronking.db';

// How the database grows over time. Each entry upgrades it by one version.
// RULES: never edit, remove or reorder an entry once it is committed. To
// change the database, add a new entry at the end.
const migrations: string[] = [
  // Version 1: a small table of facts about the database itself.
  `CREATE TABLE meta (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   ) STRICT;
   INSERT INTO meta (key, value) VALUES ('created_at', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));`,
  // Version 2: every email the site sends or (in log mode) prints. src/lib/mail.ts.
  // ok = 1 sent (or printed), 0 failed; error says why. attempts = tries made.
  `CREATE TABLE mail_log (
     id         INTEGER PRIMARY KEY,
     sent_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
     to_address TEXT NOT NULL,
     subject    TEXT NOT NULL,
     mode       TEXT NOT NULL CHECK (mode IN ('log', 'send')),
     ok         INTEGER NOT NULL CHECK (ok IN (0, 1)),
     error      TEXT,
     attempts   INTEGER NOT NULL,
     ms         INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX mail_log_sent_at ON mail_log (sent_at);`,
  // Version 3: orders (Module 8, step 6; src/lib/orders.ts). One row per Buy
  // press. status: started (sent to Stripe), paid, failed (a delayed payment
  // failed), expired (Stripe closed the unpaid checkout). The price, bike and
  // colour are copied from products.ts when the order starts. access_hash is
  // the SHA-256 of the key in the confirmation link; the key itself is never
  // stored. Customer and delivery details arrive from Stripe once paid.
  `CREATE TABLE orders (
     id                TEXT PRIMARY KEY,
     created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
     status            TEXT NOT NULL CHECK (status IN ('started', 'paid', 'failed', 'expired')),
     bike_slug         TEXT NOT NULL,
     bike_name         TEXT NOT NULL,
     colour            TEXT NOT NULL,
     amount_cents      INTEGER NOT NULL CHECK (amount_cents > 0),
     currency          TEXT NOT NULL,
     access_hash       TEXT NOT NULL,
     stripe_session_id TEXT UNIQUE,
     paid_at           TEXT,
     customer_name     TEXT,
     customer_email    TEXT,
     customer_phone    TEXT,
     ship_name         TEXT,
     ship_line1        TEXT,
     ship_line2        TEXT,
     ship_city         TEXT,
     ship_state        TEXT,
     ship_postal_code  TEXT,
     ship_country      TEXT,
     outside_area      INTEGER CHECK (outside_area IN (0, 1)),
     updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
   ) STRICT;
   CREATE INDEX orders_created_at ON orders (created_at);`,
  // Version 4: team logins (Module 11 step 1; src/lib/auth.ts). accounts:
  // password_hash is a salted scrypt hash, never the password. sessions:
  // token_hash is the SHA-256 of the key in the login cookie, never the key.
  // login_failures: wrong tries, with the visitor's address only as a keyed
  // hash; deleted after a day. action_log: who did what, and when.
  `CREATE TABLE accounts (
     id                  INTEGER PRIMARY KEY,
     email               TEXT NOT NULL UNIQUE,
     name                TEXT NOT NULL,
     role                TEXT NOT NULL CHECK (role IN ('team', 'customer')),
     password_hash       TEXT NOT NULL,
     created_at          TEXT NOT NULL,
     password_changed_at TEXT NOT NULL
   ) STRICT;
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY,
     account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     created_at TEXT NOT NULL,
     expires_at TEXT NOT NULL
   ) STRICT;
   CREATE INDEX sessions_account ON sessions (account_id);
   CREATE TABLE login_failures (
     id           INTEGER PRIMARY KEY,
     at           TEXT NOT NULL,
     visitor_hash TEXT NOT NULL,
     email        TEXT NOT NULL
   ) STRICT;
   CREATE INDEX login_failures_at ON login_failures (at);
   CREATE TABLE action_log (
     id     INTEGER PRIMARY KEY,
     at     TEXT NOT NULL,
     actor  TEXT NOT NULL,
     action TEXT NOT NULL,
     detail TEXT
   ) STRICT;
   CREATE INDEX action_log_at ON action_log (at);`,
  // Version 5: the team pages (Module 11 step 2). orders.progress is what the
  // team has done with a paid order (src/lib/fulfilment.ts): NULL = nothing yet,
  // then sent_to_supplier, shipped, delivered, or cancelled. The status column
  // above stays Stripe's (its CHECK cannot change). messages: contact-form
  // messages (src/lib/messages.ts), deleted after retention.messageYears.
  `ALTER TABLE orders ADD COLUMN progress TEXT CHECK (progress IN ('sent_to_supplier', 'shipped', 'delivered', 'cancelled'));
   ALTER TABLE orders ADD COLUMN tracking_number TEXT;
   ALTER TABLE orders ADD COLUMN tracking_url TEXT;
   ALTER TABLE orders ADD COLUMN supplier_at TEXT;
   ALTER TABLE orders ADD COLUMN shipped_at TEXT;
   ALTER TABLE orders ADD COLUMN delivered_at TEXT;
   ALTER TABLE orders ADD COLUMN cancelled_at TEXT;
   CREATE TABLE messages (
     id          INTEGER PRIMARY KEY,
     received_at TEXT NOT NULL,
     name        TEXT NOT NULL,
     email       TEXT NOT NULL,
     message     TEXT NOT NULL
   ) STRICT;
   CREATE INDEX messages_received_at ON messages (received_at);`,
  // Version 6: our own visit counts (Module 11 step 3; src/lib/visits.ts). Daily
  // totals only: day (Minnesota time), what was counted, under which name, how
  // many. No address, identifier or free text of any visitor.
  `CREATE TABLE daily_counts (
     day   TEXT NOT NULL,
     kind  TEXT NOT NULL,
     key   TEXT NOT NULL,
     count INTEGER NOT NULL CHECK (count >= 0),
     PRIMARY KEY (day, kind, key)
   ) STRICT;`,
  // Version 7: the carrier's name for a shipped order (owner, 2026-12-09): the
  // supplier's carrier varies, so the Shipped email and the buyer's order page name it.
  `ALTER TABLE orders ADD COLUMN carrier TEXT;`,
  // Version 8: sales tax Stripe added on top of the price, in cents (owner, 2026-12-10;
  // policies.ts salesTax). 0 while tax is off, and for every order before it.
  `ALTER TABLE orders ADD COLUMN tax_cents INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0);`,
  // Version 9: "Get notified when checkout opens" on each bike page (owner, 2026-12-11;
  // src/lib/notify.ts). One row per email address and bike; asking again changes nothing.
  // Deleted after retention.notifyMonths, as the Privacy page says.
  `CREATE TABLE notify_requests (
     id           INTEGER PRIMARY KEY,
     requested_at TEXT NOT NULL,
     email        TEXT NOT NULL,
     bike_slug    TEXT NOT NULL,
     UNIQUE (email, bike_slug)
   ) STRICT;
   CREATE INDEX notify_requests_at ON notify_requests (requested_at);`,
];

/** The version this code expects the database to be at. */
export const SCHEMA_VERSION = migrations.length;

export class DatabaseError extends Error {}

/** `npm start -- --create-database`: the one way to let the live copy start on a new, empty database. */
export const CREATE_DATABASE_FLAG = '--create-database';

/**
 * The live copy never makes itself a new, empty database. If its database is missing
 * (data folder deleted, emptied or not mounted), starting would quietly open an empty
 * shop: every order gone from the team pages, Health saying OK, and after 14 days the
 * last nightly backups of the real data deleted (pre-launch audit, 2026-12-10). So it
 * refuses, unless started once with CREATE_DATABASE_FLAG for a brand-new shop.
 * Stage and dev make theirs as needed.
 */
export function assertLiveDatabase(siteCopy: string, dataDir: string, args: readonly string[]): void {
  if (siteCopy !== 'live' || args.includes(CREATE_DATABASE_FLAG)) return;
  const file = path.join(dataDir, DATABASE_FILE);
  // An empty file counts as missing: SQLite would quietly start a new database in it.
  if (existsSync(file) && statSync(file).size > 0) return;
  throw new DatabaseError(
    `The live database is missing: ${file}. The live copy never starts on a new, empty database by itself, ` +
      'because that would hide every order. To bring the data back: npm run restore -- <backup folder> --live. ' +
      `Only for a brand-new shop with no orders yet: npm start -- ${CREATE_DATABASE_FLAG}`,
  );
}

/** Opens (and if needed creates and upgrades) the database in dataDir. */
export function openDatabase(dataDir: string): DatabaseSync {
  const file = path.join(dataDir, DATABASE_FILE);
  let db: DatabaseSync;
  try {
    mkdirSync(dataDir, { recursive: true });
    db = new DatabaseSync(file);
  } catch (error) {
    throw new DatabaseError(`Cannot open the database at ${file}: ${(error as Error).message}`);
  }
  try {
    // WAL: readers never block the writer, and a crash cannot corrupt the file.
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');
    // If another connection is writing, wait up to 5 seconds instead of failing.
    db.exec('PRAGMA busy_timeout = 5000');
    migrate(db);
  } catch (error) {
    db.close();
    if (error instanceof DatabaseError) throw error;
    throw new DatabaseError(`The database at ${file} could not be prepared: ${(error as Error).message}`);
  }
  return db;
}

function migrate(db: DatabaseSync): void {
  const current = schemaVersion(db);
  if (current > SCHEMA_VERSION) {
    throw new DatabaseError(
      `The database is at version ${current}, but this code only knows up to version ${SCHEMA_VERSION}. ` +
        'It was probably upgraded by a newer copy of the site. Refusing to touch it.',
    );
  }
  for (let version = current; version < SCHEMA_VERSION; version++) {
    // All of one upgrade happens, or none of it.
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(migrations[version] ?? '');
      db.exec(`PRAGMA user_version = ${version + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new DatabaseError(`Upgrading the database to version ${version + 1} failed: ${(error as Error).message}`);
    }
  }
}

export function schemaVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  return row.user_version;
}

/** Throws if the database cannot be read or is at the wrong version. */
export function checkDatabase(db: DatabaseSync): void {
  const version = schemaVersion(db);
  if (version !== SCHEMA_VERSION) {
    throw new DatabaseError(`Database is at version ${version}, expected ${SCHEMA_VERSION}.`);
  }
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get('created_at');
  if (!row) throw new DatabaseError('Database is missing its created_at record.');
}

let shared: DatabaseSync | undefined;

/** The site's one shared connection, opened on first use. */
export function getDatabase(): DatabaseSync {
  if (!shared) {
    const config = loadConfig();
    // Same safety check as src/start.ts, for `npm run dev`, which skips it.
    assertDataDirOutside(config.dataDir, process.cwd());
    shared = openDatabase(config.dataDir);
  }
  return shared;
}

/**
 * Deletes email-log rows older than `years` (privacy: messages are kept
 * `retention.messageYears`, owner 2026-12-08; the log's subjects carry the
 * sender's name). Returns how many rows were removed.
 */
export function pruneMailLog(db: DatabaseSync, years: number, now: Date = new Date()): number {
  if (!Number.isInteger(years) || years < 1) throw new DatabaseError(`Refusing to prune the email log with years=${years}.`);
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  // Same format as sent_at ("2026-12-08T10:00:00Z"), so text comparison is date order.
  const cutoffText = cutoff.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const result = db.prepare('DELETE FROM mail_log WHERE sent_at < ?').run(cutoffText);
  return Number(result.changes);
}

// ---- Backups (Module 12: npm run backup, npm run live-check) ---------------------------

/** Tables whose row counts a backup records and live-check compares. */
export const COUNTED_TABLES = ['orders', 'accounts', 'messages', 'mail_log'] as const;
export type RowCounts = Record<(typeof COUNTED_TABLES)[number], number>;

/** Opens a database file for reading only: nothing in it can be changed. */
export function openReadOnly(file: string): DatabaseSync {
  try {
    const db = new DatabaseSync(file, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 5000');
    return db;
  } catch (error) {
    throw new DatabaseError(`Cannot open ${file} for reading: ${(error as Error).message}`);
  }
}

/** How many rows each counted table has. */
export function rowCounts(db: DatabaseSync): RowCounts {
  const counts = {} as RowCounts;
  for (const table of COUNTED_TABLES) {
    counts[table] = Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
  }
  return counts;
}

/** SQLite's own check of every page of the file: "ok" or a list of problems. */
export function integrityCheck(db: DatabaseSync): string {
  const rows = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
  return rows.map((r) => r.integrity_check).join('; ');
}

/**
 * Copies the database in dataDir to `target` with SQLite's online backup, which
 * includes what is still in the -wal file and is safe while the site is running.
 * Never copy the .db file on its own (CLAUDE.md). The source is opened read-only.
 */
export async function backupDatabase(dataDir: string, target: string): Promise<void> {
  const source = openReadOnly(path.join(dataDir, DATABASE_FILE));
  try {
    await backup(source, target);
  } finally {
    source.close();
  }
  // Make the copy one self-contained file (no -wal or -shm beside it).
  const copy = new DatabaseSync(target);
  try {
    copy.exec('PRAGMA journal_mode = DELETE');
  } finally {
    copy.close();
  }
}
