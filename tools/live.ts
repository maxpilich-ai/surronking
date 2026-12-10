// npm run live -- status | stop | start | restart [--stage]    (Module 13)
//
// Talks to the live service (scripts/live-service.mjs), which keeps the live
// copy running. stop and restart are CLEAN: the server finishes the requests in
// progress first. A release: npm run live -- stop, npm run build,
// npm run live -- start, npm run live-check. Restarting or stopping live needs
// the owner's yes first (CLAUDE.md rule 3).
import { type Request, REQUESTS, readStatus, runningService, servicePaths, writeRequest } from './live-control.ts';
import { copySettings, fail, isAnswering } from './copies.ts';
import { existsSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const copy = args.includes('--stage') ? 'stage' : 'live';
const command = args.find((a) => !a.startsWith('--')) ?? 'status';
if (command !== 'status' && !REQUESTS.includes(command as Request)) fail('usage: npm run live -- status | stop | start | restart');

const { config } = copySettings(copy);
const service = runningService(config.dataDir);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function healthz(): Promise<string> {
  try {
    const response = await fetch(`http://${config.host}:${config.port}/healthz`);
    return (await response.text()).trim();
  } catch {
    return 'no answer';
  }
}

function lastStartLog(lines: number): string {
  const file = servicePaths(config.dataDir).startLog;
  if (!existsSync(file)) return '  (no start log yet)';
  return readFileSync(file, 'utf8').trimEnd().split('\n').slice(-lines).map((l) => `  ${l}`).join('\n');
}

async function show(): Promise<void> {
  const status = readStatus(config.dataDir);
  console.log(`${copy === 'live' ? 'Live' : 'Stage'} service: ${service ? `running (process ${service})` : 'NOT running'}`);
  if (service && status) console.log(`Server:       ${status.state}${status.pid ? ` (process ${status.pid})` : ''} since ${status.since}${status.note ? `: ${status.note}` : ''}`);
  console.log(`/healthz:     ${await healthz()}`);
  console.log(`Last lines of the start log:\n${lastStartLog(5)}`);
}

if (command === 'status') {
  await show();
  process.exit(0);
}

if (!service) {
  const busy = await isAnswering(config.host, config.port);
  fail(`the ${copy} service is not running${busy ? ` (but something answers on port ${config.port}: a live copy started by hand?)` : ''}. ` +
    (copy === 'live' ? 'On Windows, start it with: Start-ScheduledTask -TaskName surronking-live' : 'Start it with: node scripts/live-service.mjs stage'));
}

writeRequest(config.dataDir, command as Request);
const goal = command === 'stop' ? 'stopped' : 'running';
for (let i = 0; i < 60; i++) {
  await sleep(1000);
  const status = readStatus(config.dataDir);
  if (existsSync(servicePaths(config.dataDir).request)) continue; // not picked up yet
  if (status?.state === goal && (goal === 'stopped' || (await healthz()) === 'ok')) {
    console.log(`OK: the ${copy} copy is ${goal === 'stopped' ? 'stopped (cleanly). Start it again with npm run live -- start' : 'running and /healthz says ok'}.`);
    process.exit(0);
  }
  if (status?.state === 'waiting-to-retry') break;
}
await show();
fail(`the ${copy} copy did not reach "${goal}" within 60 seconds (see above and the server log in ${servicePaths(config.dataDir).logs}).`);
