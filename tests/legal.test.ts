// /privacy and /terms say what the owner decided (2026-12-08) and agree with
// the other policies.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { NIGHTLY_KEEP_DAYS } from '../src/lib/backup.ts';
import { about, business, cancelling, contact, delivery, deliveryTimeText, lateDelivery, privacy, retention, shipping, terms } from '../src/data/policies.ts';

const text = (doc: { sections: readonly { heading: string; paragraphs: readonly string[] }[] }) =>
  doc.sections.flatMap((s) => [s.heading, ...s.paragraphs]).join('\n');

describe('privacy', () => {
  test("keeps order records 7 years and messages 2 years (owner's answer)", () => {
    assert.equal(retention.orderYears, 7);
    assert.equal(retention.messageYears, 2);
    assert.match(text(privacy), /Order records: 7 years/);
    assert.match(text(privacy), /Messages you send us: 2 years/);
  });

  test('names the backups, Google Drive, and what a deletion request can and cannot remove', () => {
    const t = text(privacy);
    assert.match(t, /Google Drive, where we keep a private backup copy of our records/);
    assert.match(t, /Daily backups are kept 14 days\. Backups made before a website update, and a weekly copy in Google Drive, are kept until we delete them\./);
    assert.match(t, /copies in our backups stay until those backups are deleted/, 'never promises backups are cleaned up when they are kept');
    assert.match(t, /We'll delete what we can\. Order records we must keep for tax stay for 7 years/);
    assert.equal(NIGHTLY_KEEP_DAYS, retention.nightlyBackupDays, 'the backup code deletes nightly backups after the days the page says');
  });

  test('says we never sell data and set no cookies', () => {
    assert.match(text(privacy), /never sell/);
    assert.match(text(privacy), /sets no cookies/);
  });
});

describe('terms', () => {
  test('names the business as the owner decided, under Minnesota law', () => {
    assert.deepEqual([business.owner, business.form, business.state], ['Max Pilich', 'sole proprietor', 'Minnesota']);
    assert.ok(text(terms).includes(`${contact.businessName} is the trading name of Max Pilich, a sole proprietor in Minnesota`));
    assert.ok(text(terms).includes(about.independentText));
    assert.match(text(terms), /governed by the laws of the State of Minnesota/);
  });

  test('quotes the delivery rules word for word', () => {
    for (const rule of [shipping.destination, shipping.outsideArea, delivery.madeToOrderText]) assert.ok(text(terms).includes(rule), rule);
  });

  test("offers a different bike, then a full refund, when the supplier can't fill an order", () => {
    assert.match(text(terms), /offer a different bike\. If you don't want one, we'll cancel your order and refund you in full\./);
  });

  test('has the riding section: off-road, local laws, protective gear, rider responsible', () => {
    const riding = terms.sections.find((s) => s.heading === 'Riding safely')!.paragraphs.join(' ');
    for (const part of [/off-road/, /follow the laws/, /protective gear/, /rider is responsible/]) assert.match(riding, part);
  });
});

describe('the Returns page lead (owner, 2026-12-10, item 18)', () => {
  test('says the 12-month warranty is on the main parts (wear parts have 30 days)', async () => {
    const { readFileSync } = await import('node:fs');
    const page = readFileSync(new URL('../src/pages/returns.astro', import.meta.url), 'utf8');
    assert.match(page, /-month limited warranty on the main parts\.`\}/);
  });
});

describe('the delivery promise (owner, 2026-12-10)', () => {
  test('usually 6-8 weeks, can be sooner, 10 at the latest; no word on where bikes come from', () => {
    assert.equal(deliveryTimeText, 'Every bike is made to order, so delivery usually takes 6–8 weeks and can arrive sooner. The latest we promise is 10 weeks.');
    assert.equal(delivery.latestWeeks, 10);
    assert.doesNotMatch(deliveryTimeText, /overseas|abroad|china|shipped to us/i);
  });

  test('the Terms: late past 10 weeks means we tell you, a new date, and cancelling with no fee; the fee is only for a change of mind', () => {
    const t = JSON.stringify(terms);
    assert.ok(t.includes("If we can't deliver your bike within 10 weeks of your order, we'll tell you, give you a new date, and you can cancel for a full refund with no fee."));
    assert.ok(t.includes('The cancellation fee applies only when you change your mind.'));
    assert.ok(cancelling.text.includes(`These fees apply only when you change your mind. ${lateDelivery.text}`));
  });
});
