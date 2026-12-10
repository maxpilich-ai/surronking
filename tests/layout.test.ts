// Layout rules found by the pre-launch audit's browser sweep (2026-12-10,
// notes/2026-12-10-pre-launch-audit-results/sweep.mjs). The sweep itself needs
// browsers; these tests keep the fixes from being undone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

const root = path.join(import.meta.dirname, '..');

describe('layout', () => {
  test('the header wraps instead of pushing the page sideways when text is enlarged', () => {
    const header = readFileSync(path.join(root, 'src', 'components', 'SiteHeader.astro'), 'utf8');
    assert.match(header, /\.bar \{[^}]*flex-wrap: wrap;/, 'the bar (name + menu) may wrap');
    assert.match(header, /\bul \{[^}]*flex-wrap: wrap;/, 'the menu items may wrap');
  });
});
