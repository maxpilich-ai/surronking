// What the secret scan looks for. Used by tools/secret-scan.ts and its tests.
// Findings name a place and a kind, NEVER the secret itself.

export interface Finding {
  line: number;
  kind: string;
}

// Shapes of real keys and tokens.
const patterns: { kind: string; regex: RegExp }[] = [
  { kind: 'Stripe secret or restricted key', regex: /\b(sk|rk)_(live|test)_[A-Za-z0-9]{10,}/ },
  { kind: 'Stripe webhook secret', regex: /\bwhsec_[A-Za-z0-9]{10,}/ },
  { kind: 'private key block', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { kind: 'AWS access key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { kind: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { kind: 'GitHub token', regex: /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})/ },
  { kind: 'Slack token', regex: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { kind: 'login token (JWT)', regex: /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/ },
  {
    kind: 'password or key written into a setting',
    // e.g. api_key = "abc123..." or "password": "..." (12+ characters, no spaces).
    regex: /\b[\w-]*(password|passwd|secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|private[_-]?key)[\w-]*["']?\s*[:=]\s*["'][^"'\s]{12,}["']/i,
  },
];

/** Looks through one file's text for things shaped like secrets. */
export function findSecretShapes(text: string): Finding[] {
  const findings: Finding[] = [];
  text.split(/\r?\n/).forEach((lineText, index) => {
    for (const { kind, regex } of patterns) {
      if (regex.test(lineText)) findings.push({ line: index + 1, kind });
    }
  });
  return findings;
}

/** Environment variable names that hold secrets on this PC (by name only). */
export function looksLikeSecretName(name: string): boolean {
  return /(KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL)/i.test(name);
}

/** Finds lines containing the exact value of a secret environment variable. */
export function findKnownValues(text: string, secrets: Map<string, string>): Finding[] {
  const findings: Finding[] = [];
  const lines = text.split(/\r?\n/);
  for (const [name, value] of secrets) {
    lines.forEach((lineText, index) => {
      if (lineText.includes(value)) findings.push({ line: index + 1, kind: `the value of your ${name} environment variable` });
    });
  }
  return findings;
}

/** The only settings allowed in .env files (owner's rule: no secrets there). */
export const ALLOWED_SETTINGS = ['SITE_COPY', 'HOST', 'PORT', 'DATA_DIR', 'SITE_URL', 'MAIL_MODE', 'ALLOWED_HOSTS', 'BEHIND_CLOUDFLARE', 'BACKUP_DIR', 'OFFSITE_DIR', 'VAULT_DIR'];

/** Lists settings in a .env file that are not on the allowed list. */
export function findDisallowedSettings(text: string): Finding[] {
  const findings: Finding[] = [];
  text.split(/\r?\n/).forEach((lineText, index) => {
    const match = lineText.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match && !ALLOWED_SETTINGS.includes(match[1] ?? '')) {
      findings.push({ line: index + 1, kind: `setting ${match[1]} is not allowed here (keys and passwords go in Windows environment variables)` });
    }
  });
  return findings;
}

// ---- Files and pages that go to browsers (Module 12: npm run check) -----------------

// Signs of code or names that must only exist on the server (owner's rule 11).
const serverOnly: { kind: string; regex: RegExp }[] = [
  { kind: 'a Node server module (node:...)', regex: /\bnode:(sqlite|fs|crypto|child_process|os|net|http|path)\b/ },
  { kind: 'server environment access (process.env)', regex: /\bprocess\.env\b/ },
  { kind: 'database code', regex: /\b(DatabaseSync|PRAGMA |password_hash)\b/ },
  { kind: 'the name of a key variable', regex: /\b(SK_[A-Z][A-Z_]{2,}|CLOUDFLARE_(API_KEY|EMAIL|ACCOUNT_ID))\b/ },
  { kind: 'the mail gateway address', regex: /\bapi\.maton\.ai\b/ },
  { kind: 'password code', regex: /\b(hashPassword|verifyPassword|scrypt)\b/ },
  { kind: 'Stripe server calls', regex: /\b(constructEvent|checkout\.sessions\.create)\b/ },
  { kind: 'a Gmail address (the business mailbox never goes to browsers)', regex: /[A-Za-z0-9._%+-]+@gmail\.com\b/i },
];

/** Looks through text sent to browsers for server-only code or names. */
export function findServerCode(text: string): Finding[] {
  const findings: Finding[] = [];
  text.split(/\r?\n/).forEach((lineText, index) => {
    for (const { kind, regex } of serverOnly) {
      if (regex.test(lineText)) findings.push({ line: index + 1, kind });
    }
  });
  return findings;
}

/** Everything the scans look for in text that goes to browsers: key shapes, key values, server-only code. */
export function findInBrowserText(text: string, secrets: Map<string, string>): Finding[] {
  return [...findSecretShapes(text), ...findKnownValues(text, secrets), ...findServerCode(text)];
}

/** The secret-looking environment variables on this PC (12+ characters), by name. */
export function knownSecretValues(env: Record<string, string | undefined> = process.env): Map<string, string> {
  return new Map(
    Object.entries(env).filter((entry): entry is [string, string] => looksLikeSecretName(entry[0]) && typeof entry[1] === 'string' && entry[1].length >= 12),
  );
}
