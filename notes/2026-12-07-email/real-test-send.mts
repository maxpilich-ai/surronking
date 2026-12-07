// One real test email to the business mailbox (owner's yes, 2026-12-07). Throwaway data folder.
// Run only with the owner's yes: node notes/2026-12-07-email/real-test-send.mts
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../../src/lib/db.ts';
import { sendMail, PROFILE_URL, MATON_BASE } from '../../src/lib/mail.ts';
const key = process.env.SK_MATON_KEY!;
const H = { Authorization: `Bearer ${key}` };
const dir = mkdtempSync(path.join(os.tmpdir(), 'surronking-mailtest-'));
const db = openDatabase(dir);
const to = ((await (await fetch(PROFILE_URL, { headers: H })).json()) as { emailAddress: string }).emailAddress;
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const result = await sendMail({ to, subject: 'Surron King test email', text: `This is a test from the Surron King server (${stamp} UTC). Press Reply: the reply should go to hello@surronking.com.` }, { mode: 'send', db, key });
console.log('result:', JSON.stringify(result));
console.log('mail_log:', JSON.stringify(db.prepare('SELECT mode, ok, error, attempts, ms FROM mail_log').all()));
db.close(); rmSync(dir, { recursive: true, force: true });
// Where did it land? (read-only)
await new Promise((r) => setTimeout(r, 5000));
const q = encodeURIComponent('subject:"Surron King test email" newer_than:1h');
const list = (await (await fetch(`${MATON_BASE}/google-mail/gmail/v1/users/me/messages?q=${q}&includeSpamTrash=true`, { headers: H })).json()) as { messages?: { id: string }[] };
for (const m of list.messages ?? []) {
  const msg = (await (await fetch(`${MATON_BASE}/google-mail/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Reply-To&metadataHeaders=From`, { headers: H })).json()) as { labelIds: string[]; payload: { headers: { name: string; value: string }[] } };
  const hs = Object.fromEntries(msg.payload.headers.map((h) => [h.name, h.value]));
  console.log('found: labels', msg.labelIds.join(','), '| Reply-To', hs['Reply-To'], '| From name', (hs.From ?? '').split('<')[0].trim());
}
