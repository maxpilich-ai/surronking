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
export const ALLOWED_SETTINGS = ['SITE_COPY', 'HOST', 'PORT', 'DATA_DIR', 'SITE_URL', 'MAIL_MODE', 'ALLOWED_HOSTS', 'BEHIND_CLOUDFLARE'];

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
