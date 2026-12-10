// Owner's item 25 (2026-12-10): ONE real email to each address given, to see whether Outlook
// and iCloud put the shop's email in the inbox or in junk. Only with the owner's yes.
// Sends a sample order confirmation (made-up order, subject starts with "TEST:") through the
// real Maton gateway, exactly as the live site would. Uses a throwaway data folder, so the live
// mail_log gets no test rows. Never prints a key or the addresses.
//
//   node notes/2026-12-10-pre-launch-audit-2/send-test-email.mjs <address> [<address>]
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { orderEmails } from '../../src/lib/checkout.ts';
import { openDatabase } from '../../src/lib/db.ts';
import { KEY_VARIABLE, sendMail } from '../../src/lib/mail.ts';
import { products } from '../../src/data/products.ts';

const dryRun = process.argv.includes('--dry-run');
const addresses = process.argv.slice(2).filter((a) => a !== '--dry-run');
if (!addresses.length || addresses.some((a) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a))) throw new Error('Give one or two email addresses.');
const key = process.env[KEY_VARIABLE]?.trim();
if (!key && !dryRun) throw new Error(`${KEY_VARIABLE} is not set.`);

const bike = products[0];
const now = new Date().toISOString();
const sample = {
  id: 'SK-TEST000000', status: 'paid', bike_slug: bike.slug, bike_name: bike.name, colour: bike.colours[0].name,
  amount_cents: Math.round(bike.priceUsd * 100), currency: 'usd', customer_name: 'Test Buyer', customer_phone: null,
  ship_name: 'Test Buyer', ship_line1: '100 Example Street', ship_line2: null, ship_city: 'Minneapolis', ship_state: 'MN',
  ship_postal_code: '55401', ship_country: 'US', outside_area: 0, created_at: now, paid_at: now, progress: null,
};
const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-test-email-'));
const db = openDatabase(scratch);
try {
  for (const [i, to] of addresses.entries()) {
    const [buyerEmail] = orderEmails({ ...sample, customer_email: to }, 'https://surronking.com');
    if (dryRun) { console.log(`--- would send to address ${i + 1} ---
Subject: TEST: ${buyerEmail.subject}

${buyerEmail.text}`); continue; }
    const result = await sendMail({ ...buyerEmail, subject: `TEST: ${buyerEmail.subject}` }, { mode: 'send', db, key, log: () => {} });
    console.log(result.ok ? `address ${i + 1}: sent in ${(result.ms / 1000).toFixed(1)} s` : `address ${i + 1}: FAILED (${result.error})`);
  }
} finally {
  db.close();
  rmSync(scratch, { recursive: true, force: true });
}
console.log('Now look in each inbox AND its Junk folder, and note where it landed.');
