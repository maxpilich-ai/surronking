// The spec text pages show is built from products.ts, never typed by hand.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { brand, products } from '../src/data/products.ts';
import { keyNumbers, newLabel, shortName, specRows } from '../src/lib/specs.ts';

describe('keyNumbers', () => {
  test('top speed, range and weight come straight from products.ts', () => {
    for (const p of products) {
      const [speed, range, weight] = keyNumbers(p);
      assert.equal(speed!.value, p.topSpeedMph.toLocaleString('en-US'), p.name);
      assert.equal(range!.value, p.rangeMiles.toLocaleString('en-US'), p.name);
      assert.equal(weight!.value, p.weightLbs.toLocaleString('en-US'), p.name);
      assert.equal(range!.label, p.rangeUpTo ? 'Range, up to' : 'Range', `${p.name}: "up to" only when the supplier says so`);
      assert.equal(range!.note, p.rangeAtMph ? `at ${p.rangeAtMph} mph` : undefined, p.name);
    }
  });
});

describe('specRows', () => {
  test('lists only specs the bike has, and every listed spec is from the data', () => {
    for (const p of products) {
      const labels = specRows(p).map(([label]) => label);
      assert.equal(labels.includes('Torque'), Boolean(p.torque), p.name);
      assert.equal(labels.includes('Acceleration'), Boolean(p.acceleration), p.name);
      assert.equal(labels.includes('Battery'), Boolean(p.battery), p.name);
      assert.equal(labels.includes('Charging'), Boolean(p.charge), p.name);
      const motor = specRows(p).find(([label]) => label === 'Motor')![1];
      assert.ok(motor.startsWith(`${p.motorKw.toLocaleString('en-US')} kW`), p.name);
      assert.equal(motor.includes('peak'), p.motorKwIsPeak, `${p.name}: "peak" only when the supplier says so`);
    }
  });
});

test('shortName drops the year and brand', () => {
  for (const p of products) {
    const short = shortName(p, brand);
    assert.ok(!short.includes(String(p.modelYear)) && !short.startsWith(brand), short);
  }
});

describe('the "New" label (owner, 2026-12-08)', () => {
  test('at most one bike is marked new, and it is the 2026 Light Bee X2', () => {
    const marked = products.filter((p) => p.isNew);
    assert.ok(marked.length <= 1, `${marked.length} bikes marked new`);
    if (marked[0]) assert.equal(newLabel(marked[0], brand), 'New: 2026 Light Bee X2');
  });

  test('never says "in stock"', () => {
    for (const p of products) assert.doesNotMatch(newLabel(p, brand), /in stock/i);
  });
});
