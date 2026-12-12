// Live audit, part 8: Lighthouse speed (and accessibility, best practices, SEO) scores for
// https://surronking.com on phone (Lighthouse's default: Moto G-size screen, slow 4G, slowed CPU)
// and computer (its desktop preset). Read-only page loads; one Chrome at a time.
//   PLAYWRIGHT_DIR=<folder with lighthouse> CHROME_PATH=<chrome.exe> node notes/2026-12-11-live-audit/speed.mjs <out folder>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
const lighthouse = path.join(process.env.PLAYWRIGHT_DIR, 'node_modules', 'lighthouse', 'cli', 'index.js');
const PAGES = ['/', '/bikes/ultra-bee-x-hp-2026', '/bikes/hyper-bee-2026', '/compare', '/help'];
const rows = [];
for (const form of ['mobile', 'desktop']) {
  for (const p of PAGES) {
    const file = path.join(OUT, `${form}${p.replace(/\W+/g, '-')}.json`);
    execFileSync(process.execPath, [lighthouse, `https://surronking.com${p}`, '--quiet', '--output=json', `--output-path=${file}`,
      '--chrome-flags=--headless=new --no-first-run', '--only-categories=performance,accessibility,best-practices,seo',
      ...(form === 'desktop' ? ['--preset=desktop'] : []),
      // Our own visit reports are blocked so the test adds no scroll or tap counts.
      '--blocked-url-patterns=*/api/visit*'], { stdio: 'inherit', env: process.env });
    const r = JSON.parse(readFileSync(file, 'utf8'));
    const s = (c) => Math.round((r.categories[c]?.score ?? 0) * 100);
    const a = (id) => r.audits[id]?.displayValue ?? '';
    rows.push({ form, page: p, perf: s('performance'), a11y: s('accessibility'), bp: s('best-practices'), seo: s('seo'),
      fcp: a('first-contentful-paint'), lcp: a('largest-contentful-paint'), tbt: a('total-blocking-time'), cls: a('cumulative-layout-shift'), si: a('speed-index'),
      fails: Object.values(r.audits).filter((x) => x.score !== null && x.score < 0.9 && x.scoreDisplayMode !== 'informative' && x.scoreDisplayMode !== 'notApplicable' && x.scoreDisplayMode !== 'manual').map((x) => `${x.id}${x.displayValue ? ` (${x.displayValue})` : ''}`) });
  }
}
console.log('form     page                          perf a11y  bp seo   FCP      LCP      TBT     CLS    SI');
for (const r of rows) console.log(`${r.form.padEnd(8)} ${r.page.padEnd(29)} ${String(r.perf).padStart(4)} ${String(r.a11y).padStart(4)} ${String(r.bp).padStart(3)} ${String(r.seo).padStart(3)}   ${r.fcp.padEnd(8)} ${r.lcp.padEnd(8)} ${r.tbt.padEnd(7)} ${r.cls.padEnd(6)} ${r.si}`);
console.log('\nAudits under 90 (by page):');
for (const r of rows) if (r.fails.length) console.log(`  ${r.form} ${r.page}: ${r.fails.join('; ')}`);
