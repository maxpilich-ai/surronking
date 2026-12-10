// npm run restore-test              restore the newest LIVE backup and open it (monthly, by the live service)
// npm run restore-test -- --stage   the same with the newest stage backup (practice)
//
// "A backup you have never restored is a hope, not a backup" (handbook, Module 13).
// Copies the newest backup's database into a NEW temporary folder (never into the
// live or stage data folder), starts a test server on it (port 8082, built site in
// dist/, MAIL_MODE=log, every live key removed, so it can send nothing and charge
// nothing), checks /healthz, the home page and a bike page, and that the orders and
// accounts match the backup's own summary. Then it stops the test server and deletes
// the temporary folder (it only ever held a copy).
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listBackups } from '../src/lib/backup.ts';
import { DATABASE_FILE, openReadOnly, rowCounts } from '../src/lib/db.ts';
import { products } from '../src/data/products.ts';
import { backupFolder, fail, isAnswering, root } from './copies.ts';
import { stageEnvironment } from './stage-env.ts';
import { RESTORE_TEST_PREFIX, removeLeftoverRestoreTests } from './jobs.ts';

const copy = process.argv.includes('--stage') ? 'stage' : 'live';
const PORT = 8082;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Every request gives up after 5 s, so a test server that never answers can't hold the job.
const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(5000) });

const newest = listBackups(backupFolder(), copy)[0];
if (!newest) fail(`there is no ${copy} backup to test.`);
if (await isAnswering('127.0.0.1', PORT)) fail(`port ${PORT} is in use; a restore test may already be running.`);

for (const name of removeLeftoverRestoreTests(os.tmpdir())) console.log(`removed a temporary copy left by an earlier, interrupted test: ${name}`);
const temp = mkdtempSync(path.join(os.tmpdir(), RESTORE_TEST_PREFIX));
copyFileSync(path.join(newest.folder, DATABASE_FILE), path.join(temp, DATABASE_FILE));

const settings = {
  SITE_COPY: 'stage', HOST: '127.0.0.1', PORT: String(PORT), DATA_DIR: temp, SITE_URL: `http://localhost:${PORT}`,
  MAIL_MODE: 'log', ALLOWED_HOSTS: 'localhost,127.0.0.1', BEHIND_CLOUDFLARE: '0',
};
const { env } = stageEnvironment(process.env, settings);
for (const name of ['BACKUP_DIR', 'OFFSITE_DIR']) delete env[name];
const server = spawn(process.execPath, [path.join('src', 'start.ts'), '--build', 'dist'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
let output = '';
server.stdout?.on('data', (c) => { output += c; });
server.stderr?.on('data', (c) => { output += c; });
let exited = false;
server.on('exit', () => { exited = true; });

const results: { ok: boolean; text: string }[] = [];
const check = (ok: boolean, text: string) => results.push({ ok, text });
try {
  let health = '';
  for (let i = 0; i < 60 && health !== 'ok' && !exited; i++) {
    await sleep(500);
    health = await get(`${base}/healthz`).then((r) => r.text()).then((t) => t.trim()).catch(() => '');
  }
  check(health === 'ok', `the site starts on the restored data and /healthz says ok${health === 'ok' ? '' : ` (got "${health}"; server said: ${output.trim().split('\n').slice(-3).join(' / ')})`}`);
  if (health === 'ok') {
    for (const page of ['/', `/bikes/${products[0]?.slug}`]) {
      const status = await get(base + page).then((r) => r.status).catch(() => 0);
      check(status === 200, `${page} answers ${status}`);
    }
    const db = openReadOnly(path.join(temp, DATABASE_FILE));
    const now = rowCounts(db);
    db.close();
    const want = newest.manifest.counts;
    // Orders and accounts must match exactly. Messages and the email log may be
    // fewer: the site removes entries older than 2 years when it starts.
    const same = now.orders === want.orders && now.accounts === want.accounts && now.messages <= want.messages && now.mail_log <= want.mail_log;
    check(same, `counts match the backup's summary: orders ${now.orders}/${want.orders}, accounts ${now.accounts}/${want.accounts}, messages ${now.messages}/${want.messages}, mail_log ${now.mail_log}/${want.mail_log}`);
  }
} finally {
  if (!exited) {
    server.send('stop');
    for (let i = 0; i < 30 && !exited; i++) await sleep(500);
    if (!exited) server.kill();
  }
  await sleep(300);
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

console.log(`\nrestore-test of ${path.basename(newest.folder)} (made ${newest.manifest.madeAt}):`);
for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'}  ${r.text}`);
if (results.some((r) => !r.ok)) fail('the restore test did not pass (see above).');
console.log('OK: the backup restores and the site opens on it. The test server is stopped and the temporary copy deleted.');
