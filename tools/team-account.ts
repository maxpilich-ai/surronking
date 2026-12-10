// Creates a team account, or sets a new password for one (Module 11 step 1).
// The owner's way to reset a forgotten password: run it again on this PC.
//
//   npm run team-account -- stage      (or live, or dev)
//
// Asks for the email, a name, and the password twice. The password is not
// shown while typed and is never printed, logged or written anywhere: only its
// scrypt hash goes in the database (src/lib/auth.ts). Setting a new password
// ends every login of that account.
import { createInterface } from 'node:readline';
import { AccountError, findAccount, passwordProblem, saveTeamAccount, PASSWORD_MIN } from '../src/lib/auth.ts';
import { assertDataDirOutside, loadConfig } from '../src/lib/config.ts';
import { openDatabase } from '../src/lib/db.ts';

const COPIES = ['live', 'stage', 'dev'];
const copy = process.argv[2] ?? '';
if (!COPIES.includes(copy)) {
  console.error('Say which copy: npm run team-account -- stage   (or live, or dev)');
  process.exit(1);
}
process.loadEnvFile(`.env.${copy}`);
const config = loadConfig();
if (config.siteCopy !== copy) {
  console.error(`The settings say SITE_COPY=${config.siteCopy}, not ${copy}. Nothing was changed.`);
  process.exit(1);
}
assertDataDirOutside(config.dataDir, process.cwd());

// One reader for every answer. With a keyboard, typed password characters are
// not echoed; with piped input (tests), lines are read in order.
const reader = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY === true });
let hidden = false;
const echo = reader as unknown as { _writeToOutput: (text: string) => void };
const writeOriginal = echo._writeToOutput.bind(reader);
echo._writeToOutput = (text: string) => { if (!hidden) writeOriginal(text); };
const lines: string[] = [];
const waiting: ((line: string) => void)[] = [];
reader.on('line', (line) => { const next = waiting.shift(); if (next) next(line); else lines.push(line); });
reader.on('close', () => { for (const next of waiting.splice(0)) next(''); });

async function ask(question: string, secret = false): Promise<string> {
  process.stdout.write(question);
  hidden = secret;
  const answer = lines.length > 0 ? lines.shift()! : await new Promise<string>((resolve) => waiting.push(resolve));
  hidden = false;
  if (secret) process.stdout.write('\n');
  return answer;
}

function stop(message: string): never {
  console.error(message);
  reader.close();
  process.exit(1);
}

console.log(`Team account on the ${copy.toUpperCase()} copy (data folder ${config.dataDir}).`);
if (copy === 'live' && (await ask('This changes the LIVE site. Type live to continue: ')).trim() !== 'live') stop('Stopped. Nothing was changed.');

const db = openDatabase(config.dataDir);
const email = (await ask('Email: ')).trim();
const existing = findAccount(db, email);
let name = '';
if (existing) console.log(`${existing.email} already has an account. A new password ends all its logins.`);
else name = (await ask('Name: ')).trim();
const password = await ask(`Password (at least ${PASSWORD_MIN} characters, not shown): `, true);
const problem = passwordProblem(password);
if (problem) stop(`${problem} Nothing was changed.`);
if ((await ask('Same password again: ', true)) !== password) stop('The two passwords differ. Nothing was changed.');
reader.close();

try {
  const done = await saveTeamAccount(db, { email, name, password });
  console.log(done === 'created' ? `Team account created for ${email.toLowerCase()}.` : `New password set for ${email.toLowerCase()}; all its logins ended.`);
} catch (error) {
  if (error instanceof AccountError) stop(`${error.message} Nothing was changed.`);
  throw error;
} finally {
  db.close();
}
