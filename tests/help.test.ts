// The answers on the home, bike and help pages, and the compare table, come
// from the data files and stay true.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { about, cancelling, damage, registration, returns, warranty } from '../src/data/policies.ts';
import { products } from '../src/data/products.ts';
import { allQuestionIds, helpGroups, includedNote, questions } from '../src/lib/help.ts';
import { compareLabels, compareRows, specRows } from '../src/lib/specs.ts';

describe('help answers', () => {
  test('/help lists every question exactly once', () => {
    const listed = helpGroups.flatMap((g) => g.items.map((q) => q.id)).sort();
    assert.deepEqual(listed, [...allQuestionIds].sort());
  });

  test("the supplier's rules are quoted word for word", () => {
    const [ret, dam, can, reg, war] = questions('returns', 'damaged', 'cancel', 'register', 'warranty');
    assert.equal(ret!.a, returns.text);
    assert.equal(dam!.a, damage.text);
    assert.equal(can!.a, cancelling.text);
    assert.equal(reg!.a, registration.text);
    assert.equal(war!.a, warranty.text);
  });

  test('no answer says "in stock", where bikes ship from, worldwide shipping, or that we are a dealer', () => {
    for (const q of questions(...allQuestionIds)) {
      // The one allowed mention of "dealer" is the owner's "not a Surron dealer".
      const text = `${q.q} ${q.a}`.replace(about.independentText, '');
      assert.doesNotMatch(text, /\bin stock\b|ships? from|shipped from|worldwide|international|dealer|authori[sz]ed/i, q.id);
    }
  });
});

describe('the note next to every price (owner, 2026-12-08)', () => {
  // "Tax and shipping included" again from 2026-12-10 (owner): tax is built into the price until
  // the Minnesota permit; then it is added at checkout instead (policies.ts salesTax).
  test('reads "Tax and shipping included"', () => {
    assert.equal(includedNote, 'Tax and shipping included');
  });
});

describe('compare table', () => {
  test("every value is the bike page's own text", () => {
    const rows = compareRows(products);
    assert.deepEqual(rows.map((r) => r.label), [...compareLabels]);
    rows.forEach((row) => products.forEach((p, i) => {
      const own = specRows(p).find(([l]) => l === row.label)?.[1];
      assert.equal(row.values[i], own ?? 'Not given', `${p.slug} ${row.label}`);
    }));
  });

  test('top speed, range and weight are given for every bike', () => {
    for (const row of compareRows(products).filter((r) => ['Top speed', 'Range', 'Weight'].includes(r.label))) {
      assert.ok(!row.values.includes('Not given'), row.label);
    }
  });
});
