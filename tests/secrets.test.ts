// Checks that the secret scan catches what it should and ignores what it should.
// Fake secrets are glued together at run time, so this file itself never
// contains anything shaped like a real key (the scan would flag it).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { findDisallowedSettings, findKnownValues, findSecretShapes, looksLikeSecretName, findServerCode } from '../tools/secrets.ts';

const fake = (...parts: string[]) => parts.join('');

describe('findSecretShapes', () => {
  test('catches key shapes and reports the line, never the value', () => {
    const text = ['ok line', `const k = '${fake('sk_', 'live_', 'A1b2C3d4E5f6G7h8')}';`, fake('whsec', '_', 'abcdefghijklmnop')].join('\n');
    const found = findSecretShapes(text);
    assert.deepEqual(found.map((f) => f.line), [2, 3]);
    for (const f of found) assert.ok(!f.kind.includes('A1b2'), 'a finding must not contain the secret');
  });

  test('catches a password written into a setting', () => {
    assert.equal(findSecretShapes(`${fake('pass', 'word')} = "${fake('hunter2', 'hunter2')}"`).length, 1);
  });

  test('ignores public things: Stripe payment links, analytics IDs, variable names', () => {
    const text = [
      'https://buy.stripe.com/28EdR8eAP8cP6lD1Xy5gc02',
      "gtag('config', 'G-90J4TB8V42')",
      'Keys from the environment: SK_STRIPE_SECRET_KEY, CLOUDFLARE_API_KEY',
      'const apiKey = process.env.STRIPE_KEY;',
    ].join('\n');
    assert.deepEqual(findSecretShapes(text), []);
  });
});

describe('findKnownValues', () => {
  test('finds the exact value of a secret environment variable, naming only the variable', () => {
    const value = fake('cf-', 'token-', '1234567890abc');
    const found = findKnownValues(`line one\nkey=${value}\n`, new Map([['CLOUDFLARE_API_KEY', value]]));
    assert.deepEqual(found, [{ line: 2, kind: 'the value of your CLOUDFLARE_API_KEY environment variable' }]);
  });

  test('decides by name which environment variables count as secret', () => {
    assert.ok(looksLikeSecretName('SK_STRIPE_SECRET_KEY'));
    assert.ok(looksLikeSecretName('CLOUDFLARE_API_KEY'));
    assert.ok(!looksLikeSecretName('PATH'));
    assert.ok(!looksLikeSecretName('DATA_DIR'));
  });
});

describe('findDisallowedSettings', () => {
  test('allows only the non-secret settings in a .env file', () => {
    const text = ['# comment', 'SITE_COPY=stage', 'PORT=8081', `${fake('SK_STRIPE', '_SECRET_KEY')}=placeholder`, '=x'].join('\n');
    const found = findDisallowedSettings(text);
    assert.equal(found.length, 1);
    assert.equal(found[0]?.line, 4);
  });
});

describe('findServerCode (files and pages that go to browsers)', () => {
  test('finds server modules, environment access, key names, database and password code, and Gmail addresses', () => {
    const lines = [
      "import { DatabaseSync } from 'node:sqlite';",
      'const key = process.env.SOMETHING;',
      `read ${'SK_'}MATON_KEY here`,
      'fetch("https://api.maton.ai/x")',
      'await hashPassword(p)',
      `write to ${'shop'}@gmail.com`,
      'stripe.webhooks.constructEvent(body)',
    ];
    const found = findServerCode(lines.join('\n'));
    assert.deepEqual([...new Set(found.map((f) => f.line))], [1, 2, 3, 4, 5, 6, 7]);
  });

  test('leaves ordinary page text and scripts alone', () => {
    const page = [
      '<p>Questions? Email hello@surronking.com.</p>',
      '<script>document.querySelector("form").addEventListener("submit", () => {});</script>',
      'Node and SQLite are mentioned in plain words here, as are environment and password fields.',
      '<input type="password" name="password">',
    ].join('\n');
    assert.deepEqual(findServerCode(page), []);
  });
});
