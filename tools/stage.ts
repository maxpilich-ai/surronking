// npm run stage: builds the site into dist-stage/ and starts the STAGE copy on it
// (port 8081, test data, MAIL_MODE=log, Stripe test keys). Module 12.
//
// - Its own build folder, so building stage never touches dist/, which the live
//   copy runs from: stage can be rebuilt while live keeps running.
// - Every live key is REMOVED from the stage server's environment
//   (tools/stage-env.ts); the names removed are printed, never the values.
// - Refuses to start if port 8081 is already in use.
// Stop it with Ctrl+C.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { copySettings, fail, isAnswering, root } from './copies.ts';
import { stageEnvironment } from './stage-env.ts';

export const STAGE_BUILD = 'dist-stage';

const { settings, config } = copySettings('stage');
if (config.mailMode !== 'log') fail('.env.stage must say MAIL_MODE=log.');
if (await isAnswering(config.host, config.port)) {
  fail(`port ${config.port} is already in use: a stage copy is probably still running. Stop it first.`);
}

const { env, removed } = stageEnvironment(process.env, settings);
console.log(`stage: removed from the stage copy's environment: ${removed.length ? removed.join(', ') : '(none were set)'}`);

console.log(`stage: building into ${STAGE_BUILD}/ (the live copy's dist/ is not touched)`);
const build = spawnSync(process.execPath, [path.join(root, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--outDir', STAGE_BUILD], { cwd: root, env, stdio: 'inherit' });
if (build.status !== 0) fail('the stage build failed (see above). Nothing was started.');

const server = spawn(process.execPath, [path.join(root, 'src', 'start.ts'), '--build', STAGE_BUILD], { cwd: root, env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
