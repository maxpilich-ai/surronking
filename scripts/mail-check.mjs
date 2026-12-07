// Mail check (handbook, Module 7). Run it before blaming anything else.
//
//   npm run mail-check            checks 1 to 3, sends nothing
//   npm run mail-check -- --send  also sends ONE real test email to the business
//                                 mailbox (ask the owner first) and times it
//
// 1. Is SK_MATON_KEY set? (yes or no, never the key)
// 2. Does the Maton gateway answer, with one ACTIVE Gmail connection?
// 3. From the live copy's mail_log (read-only): sent and failed in the last 7 days.
// 4. With --send: one test message, then waits for it to arrive and says whether
//    it landed in the inbox or in spam, and how many seconds it took.
//
// Never prints a key, an email address of ours, or the body of any message.
// `npm run mail-check` loads .env.live for DATA_DIR. The test send uses a
// throwaway data folder, so the live mail_log never gets test rows.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { OWNER_MAILBOX, MATON_BASE, PROFILE_URL, KEY_VARIABLE, sendMail } from '../src/lib/mail.ts';
import { DATABASE_FILE, openDatabase } from '../src/lib/db.ts';

const wantSend = process.argv.includes('--send');
const key = process.env[KEY_VARIABLE]?.trim();
const auth = { Authorization: `Bearer ${key}` };
let problems = 0;
const ok = (text) => console.log(`  ok    ${text}`);
const bad = (text) => { problems++; console.log(`  FAIL  ${text}`); };
const get = (url) => fetch(url, { headers: auth, signal: AbortSignal.timeout(30_000) });

console.log('Mail check');

// 1. The key
if (key) ok(`${KEY_VARIABLE} is set`);
else bad(`${KEY_VARIABLE} is not set. Add it as a Windows environment variable, then reopen the terminal.`);

// 2. The gateway
if (key) {
  try {
    const started = Date.now();
    const response = await get(`${MATON_BASE}/connections?app=google-mail`);
    if (response.status === 401) bad('Maton refused the key (401). Copy it again from Maton > Settings.');
    else if (!response.ok) bad(`Maton answered HTTP ${response.status} for the connection list.`);
    else {
      const { connections = [] } = await response.json();
      const active = connections.filter((c) => c.status === 'ACTIVE');
      if (active.length === 1) ok(`Maton answers; one ACTIVE Gmail connection (${Date.now() - started} ms)`);
      else if (active.length === 0) bad(`No ACTIVE Gmail connection (found: ${connections.map((c) => c.status).join(', ') || 'none'}). Reauthorize it in Maton > Connections.`);
      else bad(`${active.length} ACTIVE Gmail connections: the gateway uses the oldest. Remove the extra one in Maton.`);
    }
    const profile = await get(PROFILE_URL);
    if (profile.ok) ok('Gmail answers through the gateway (business mailbox reachable)');
    else bad(`Gmail through the gateway answered HTTP ${profile.status}.`);
  } catch (error) {
    bad(`Could not reach Maton (${error.name}). Is the internet up?`);
  }
}

// 3. The live mail log, read-only
const dataDir = process.env.DATA_DIR;
const dbFile = dataDir ? path.join(dataDir, DATABASE_FILE) : '';
if (!dataDir) bad('DATA_DIR is not set. Run it as "npm run mail-check".');
else if (!existsSync(dbFile)) bad(`No database at ${dbFile}.`);
else {
  const db = new DatabaseSync(dbFile, { readOnly: true });
  try {
    const hasLog = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mail_log'").get();
    if (!hasLog) ok('mail log: not created yet (the live copy has not been restarted since mail was added)');
    else {
      const since = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-7 days')";
      const row = db.prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(mode = 'send' AND ok = 1), 0) AS sent,
                COALESCE(SUM(mode = 'log'), 0) AS printed,
                COALESCE(SUM(ok = 0), 0) AS failed
         FROM mail_log WHERE sent_at >= ${since}`,
      ).get();
      const line = `last 7 days: ${row.sent} sent, ${row.printed} printed (log mode), ${row.failed} failed`;
      if (row.failed > 0) {
        bad(line);
        const errors = db.prepare(`SELECT error, COUNT(*) AS n FROM mail_log WHERE ok = 0 AND sent_at >= ${since} GROUP BY error ORDER BY n DESC LIMIT 5`).all();
        for (const e of errors) console.log(`        ${e.n} x ${e.error}`);
      } else ok(line);
    }
  } finally {
    db.close();
  }
}

// 4. One real test message
if (wantSend) {
  if (!key || problems) {
    bad('Test send skipped: fix the problems above first.');
  } else {
    const token = `check-${Date.now().toString(36)}`;
    const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-mail-check-'));
    const db = openDatabase(scratch);
    const started = Date.now();
    const result = await sendMail(
      { to: OWNER_MAILBOX, subject: `Surron King mail check ${token}`, text: 'Automatic test from scripts/mail-check.mjs. You can delete it.' },
      { mode: 'send', db, key, log: () => {} },
    );
    db.close();
    rmSync(scratch, { recursive: true, force: true });
    if (!result.ok) bad(`test send failed after ${result.attempts} tries: ${result.error}`);
    else {
      ok(`test sent in ${(result.ms / 1000).toFixed(1)} s (${result.attempts} try)`);
      // Wait for it to arrive: look for the subject in inbox or spam, for up to 60 seconds.
      const q = encodeURIComponent(`subject:"${token}"`);
      let where = '';
      while (!where && Date.now() - started < 60_000) {
        await new Promise((r) => setTimeout(r, 2000));
        const list = await (await get(`${MATON_BASE}/google-mail/gmail/v1/users/me/messages?q=${q}&includeSpamTrash=true`)).json();
        for (const m of list.messages ?? []) {
          const msg = await (await get(`${MATON_BASE}/google-mail/gmail/v1/users/me/messages/${m.id}?format=minimal`)).json();
          const labels = msg.labelIds ?? [];
          if (labels.includes('SPAM')) where = 'SPAM';
          else if (labels.includes('INBOX')) where = 'INBOX';
        }
      }
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      if (where === 'INBOX') ok(`arrived in the inbox after ${seconds} s`);
      else if (where === 'SPAM') bad(`arrived in SPAM after ${seconds} s. Open it in Gmail and press "Not spam".`);
      else bad('did not arrive within 60 seconds. Look in Gmail, then run the check again.');
    }
  }
}

console.log(problems ? `\n${problems} problem(s).` : '\nAll good.');
process.exitCode = problems ? 1 : 0;
