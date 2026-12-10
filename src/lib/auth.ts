// Team accounts and logins (Module 11 step 1; plan and owner's decisions in
// notes/2026-12-09-team-login/). Built by hand on Node's crypto, nothing to install.
//
// - Passwords are never stored: only a salted scrypt hash.
// - A login gives the browser a long random key in a cookie; the database keeps
//   only its SHA-256, so a stolen database can't be used to log in.
// - Wrong passwords are counted per visitor and per email; 5 in 15 minutes
//   pause logging in. The visitor's address is kept only as a keyed hash, and
//   those rows are deleted after a day.
// - Every login, logout, lockout and account change goes in action_log.
// Only server code imports this file.
import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const PASSWORD_MIN = 12;
/** Longer input is refused before hashing, so nobody can make the server hash megabytes. */
export const PASSWORD_MAX = 256;
export const SESSION_DAYS = 7;
export const LOCK = { maxFailures: 5, windowMinutes: 15 } as const;
/** Failed-login rows (with the scrambled visitor address) are deleted after this. */
export const FAILURE_KEEP_HOURS = 24;
/** "__Host-": the browser accepts it only with Secure, Path=/ and no Domain. */
export const SESSION_COOKIE = '__Host-team';
export type Role = 'team' | 'customer';

export const LOGIN_MESSAGES = {
  empty: 'Enter your email and password.',
  wrong: 'Wrong email or password.',
  locked: (minutes: number) =>
    `Too many wrong tries. Logging in is paused for ${minutes} minute${minutes === 1 ? '' : 's'}. Try again after that.`,
} as const;

export interface Account {
  id: number;
  email: string;
  name: string;
  role: Role;
}

export class AccountError extends Error {}

// ---- Passwords ----------------------------------------------------------------

// scrypt settings: OWASP's recommendation (N=2^17, r=8, p=1), about 128 MiB per hash.
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, keyLength: 64, maxmem: 256 * 1024 * 1024 } as const;

function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCallback(password.normalize('NFKC'), salt, keyLength, options, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

/** "scrypt$N$r$p$salt$hash" (salt and hash in base64url). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT.keyLength, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const key = await scrypt(password, Buffer.from(salt, 'base64url'), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem,
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Checked against when the email has no account, so both answers take as long. */
let dummyHash: Promise<string> | undefined;

export function passwordProblem(password: string): string | undefined {
  const length = [...password].length;
  if (length < PASSWORD_MIN) return `The password must be at least ${PASSWORD_MIN} characters.`;
  if (length > PASSWORD_MAX) return `The password must be at most ${PASSWORD_MAX} characters.`;
  return undefined;
}

// ---- Small helpers -----------------------------------------------------------------

/** Same text format as the rest of the database ("2026-12-09T10:00:00Z"): text order is time order. */
export const isoTime = (date: Date): string => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const minutesBefore = (now: Date, minutes: number) => isoTime(new Date(now.getTime() - minutes * 60_000));
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
export const normaliseEmail = (email: string): string => email.trim().toLowerCase();

/** Keyed hash of a visitor's address. The key is random, made once per database, kept in meta. */
export function visitorHash(db: DatabaseSync, address: string): string {
  let row = db.prepare("SELECT value FROM meta WHERE key = 'visitor_key'").get() as { value: string } | undefined;
  if (!row) {
    db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('visitor_key', ?)").run(randomBytes(32).toString('base64url'));
    row = db.prepare("SELECT value FROM meta WHERE key = 'visitor_key'").get() as { value: string };
  }
  return createHmac('sha256', row.value).update(address).digest('hex');
}

export function logAction(db: DatabaseSync, actor: string, action: string, detail: string | null = null, now = new Date()): void {
  db.prepare('INSERT INTO action_log (at, actor, action, detail) VALUES (?, ?, ?, ?)').run(isoTime(now), actor, action, detail);
}

// ---- Accounts (made by tools/team-account.ts only) ---------------------------------

export function findAccount(db: DatabaseSync, email: string): (Account & { passwordHash: string }) | undefined {
  const row = db
    .prepare('SELECT id, email, name, role, password_hash FROM accounts WHERE email = ?')
    .get(normaliseEmail(email)) as { id: number; email: string; name: string; role: Role; password_hash: string } | undefined;
  return row && { id: row.id, email: row.email, name: row.name, role: row.role, passwordHash: row.password_hash };
}

/**
 * Creates a team account, or, if the email already has one, sets a new
 * password and ends all its logins (the owner's way to reset a forgotten
 * password, 2026-12-09). Returns which of the two happened.
 */
export async function saveTeamAccount(
  db: DatabaseSync, input: { email: string; name: string; password: string }, now = new Date(),
): Promise<'created' | 'reset'> {
  const email = normaliseEmail(input.email);
  const name = input.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new AccountError('That email address is not valid.');
  const problem = passwordProblem(input.password);
  if (problem) throw new AccountError(problem);
  const hash = await hashPassword(input.password);
  const existing = findAccount(db, email);
  if (existing) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE accounts SET password_hash = ?, password_changed_at = ?, name = CASE WHEN ? = \'\' THEN name ELSE ? END WHERE id = ?')
        .run(hash, isoTime(now), name, name, existing.id);
      db.prepare('DELETE FROM sessions WHERE account_id = ?').run(existing.id);
      logAction(db, email, 'password-reset', 'set on the server PC; all logins ended', now);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return 'reset';
  }
  if (!name) throw new AccountError('Give a name for the account.');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare("INSERT INTO accounts (email, name, role, password_hash, created_at, password_changed_at) VALUES (?, ?, 'team', ?, ?, ?)")
      .run(email, name, hash, isoTime(now), isoTime(now));
    logAction(db, email, 'account-created', 'team account, made on the server PC', now);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return 'created';
}

// ---- Logging in and out --------------------------------------------------------------

export type LoginResult =
  | { status: 'ok'; token: string; account: Account; expires: Date }
  | { status: 'empty' }
  | { status: 'wrong' }
  | { status: 'locked'; minutes: number };

/** Minutes left on a pause for this visitor or this email, or 0 if none. */
function lockMinutes(db: DatabaseSync, visitor: string, email: string, now: Date): number {
  const since = minutesBefore(now, LOCK.windowMinutes);
  const oldestOfLastFive = (column: 'visitor_hash' | 'email', value: string): string | undefined => {
    const rows = db
      .prepare(`SELECT at FROM login_failures WHERE ${column} = ? AND at >= ? ORDER BY at DESC LIMIT ${LOCK.maxFailures}`)
      .all(value, since) as { at: string }[];
    return rows.length >= LOCK.maxFailures ? rows[rows.length - 1]!.at : undefined;
  };
  const starts = [oldestOfLastFive('visitor_hash', visitor), oldestOfLastFive('email', email)].filter((s): s is string => !!s);
  if (starts.length === 0) return 0;
  const until = Math.max(...starts.map((s) => Date.parse(s) + LOCK.windowMinutes * 60_000));
  return Math.max(1, Math.ceil((until - now.getTime()) / 60_000));
}

export async function login(
  db: DatabaseSync, input: { email: string; password: string; visitorAddress: string }, now = new Date(),
): Promise<LoginResult> {
  const email = normaliseEmail(input.email);
  // An empty field (a double tap, a form sent too early) is never a wrong try.
  if (!email || !input.password) return { status: 'empty' };
  db.prepare('DELETE FROM login_failures WHERE at < ?').run(minutesBefore(now, FAILURE_KEEP_HOURS * 60));
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(isoTime(now));
  const visitor = visitorHash(db, input.visitorAddress);
  const paused = lockMinutes(db, visitor, email, now);
  if (paused > 0) return { status: 'locked', minutes: paused };

  const account = input.password.length <= PASSWORD_MAX * 4 ? findAccount(db, email) : undefined;
  let ok = false;
  if (account && account.role === 'team') {
    ok = await verifyPassword(input.password, account.passwordHash);
  } else {
    // No such account: do the same slow work, so the answer takes as long.
    dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
    await verifyPassword(input.password.slice(0, PASSWORD_MAX), await dummyHash);
  }
  if (!ok || !account) {
    db.prepare('INSERT INTO login_failures (at, visitor_hash, email) VALUES (?, ?, ?)').run(isoTime(now), visitor, email);
    const minutes = lockMinutes(db, visitor, email, now);
    if (minutes > 0) {
      logAction(db, email, 'login-paused', `${LOCK.maxFailures} wrong tries in ${LOCK.windowMinutes} minutes`, now);
      return { status: 'locked', minutes };
    }
    return { status: 'wrong' };
  }
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60_000);
  db.prepare('INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), account.id, isoTime(now), isoTime(expires));
  db.prepare('DELETE FROM login_failures WHERE email = ? OR visitor_hash = ?').run(email, visitor);
  logAction(db, email, 'login', null, now);
  const { passwordHash: _, ...plain } = account;
  return { status: 'ok', token, account: plain, expires };
}

/** The account a session key belongs to, if the key is real and not expired. */
export function accountForToken(db: DatabaseSync, token: string | undefined, now = new Date()): Account | undefined {
  if (!token || token.length > 100) return undefined;
  const row = db
    .prepare(`SELECT a.id, a.email, a.name, a.role FROM sessions s JOIN accounts a ON a.id = s.account_id
              WHERE s.token_hash = ? AND s.expires_at > ?`)
    .get(sha256(token), isoTime(now)) as Account | undefined;
  return row ? { ...row } : undefined;
}

export function logout(db: DatabaseSync, token: string | undefined, now = new Date()): void {
  if (!token) return;
  const account = accountForToken(db, token, now);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  if (account) logAction(db, account.email, 'logout', null, now);
}

// ---- Which addresses are team-only ---------------------------------------------------

export const LOGIN_PATH = '/team/login';

/**
 * true for every /team and /api/team address except the login page. Reads the
 * path the way a router might (decoded, any case, doubled slashes, trailing
 * slash), so no spelling of a team address slips past.
 */
export function isTeamPath(pathname: string): boolean {
  let path = pathname;
  try { path = decodeURIComponent(pathname); } catch { /* keep as is: still checked below */ }
  path = path.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  if (path === LOGIN_PATH) return false;
  return path === '/team' || path.startsWith('/team/') || path === '/api/team' || path.startsWith('/api/team/');
}

/** true for /api/team addresses (any spelling): these get 401, pages get sent to the login. */
export function isTeamApi(pathname: string): boolean {
  let path = pathname;
  try { path = decodeURIComponent(pathname); } catch { /* keep as is */ }
  return /^[\/]*api[\/]+team(?:[\/]|$)/i.test(path);
}
