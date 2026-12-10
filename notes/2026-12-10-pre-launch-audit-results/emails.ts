// Pre-launch audit, item 4/6: print every email the site can send, built from the
// STAGE copy's test orders (made-up buyers, @example.com). Read-only.
//   node notes/2026-12-10-pre-launch-audit-results/emails.ts > emails.txt
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { orderEmails } from '../../src/lib/checkout.ts';
import { contactEmail } from '../../src/lib/contact.ts';
import { openDatabase } from '../../src/lib/db.ts';
import { deliveredEmail, shippedEmail } from '../../src/lib/fulfilment.ts';
import { getOrder } from '../../src/lib/orders.ts';

const stage = parseEnv(readFileSync(path.join(import.meta.dirname, '../../.env.stage'), 'utf8'));
const db = openDatabase(stage.DATA_DIR!);
const show = (label: string, m: { to: string; subject: string; text: string; replyTo?: string }) =>
  console.log(`\n===== ${label} =====\nTo: ${m.to.includes('@example.com') ? m.to : '(the owner mailbox)'}\nReply-To: ${m.replyTo ?? '(default: contact.email)'}\nSubject: ${m.subject}\n\n${m.text}`);
const paidIn = db.prepare("SELECT id FROM orders WHERE status = 'paid' AND outside_area = 0 ORDER BY rowid DESC LIMIT 1").get() as { id: string };
const paidOut = db.prepare("SELECT id FROM orders WHERE status = 'paid' AND outside_area = 1 ORDER BY rowid DESC LIMIT 1").get() as { id: string } | undefined;
const site = 'https://surronking.com';
const o = getOrder(db, paidIn.id)!;
for (const [i, m] of orderEmails(o, site).entries()) show(i === 0 ? 'PAID, to the buyer' : 'PAID, to the owner', m);
if (paidOut) for (const [i, m] of orderEmails(getOrder(db, paidOut.id)!, site).entries()) show(i === 0 ? 'PAID OUTSIDE AREA, to the buyer' : 'PAID OUTSIDE AREA, to the owner', m);
show('SHIPPED, to the buyer', shippedEmail(o, { carrier: 'UPS', number: '1Z999AA10123456784', url: 'https://www.ups.com/track?tracknum=1Z999AA10123456784' }, site));
show('DELIVERED, to the buyer', deliveredEmail(o, site));
show('CONTACT FORM, to the owner', contactEmail({ name: 'Test Visitor', email: 'visitor@example.com', phone: '', bike: '', message: 'Hello, is the Ultra Bee street legal in Minnesota?' } as never));
db.close();
