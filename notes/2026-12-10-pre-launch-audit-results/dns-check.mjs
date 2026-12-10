// Read-only: looks up the mail-related DNS records of surronking.com (and, for
// comparison, gmail.com) through PUBLIC DNS over HTTPS. No keys, no Cloudflare API.
//   node notes/2026-12-10-pre-launch-audit-results/dns-check.mjs
const RESOLVERS = {
  cloudflare: (name, type) => `https://cloudflare-dns.com/dns-query?name=${name}&type=${type}`,
  google: (name, type) => `https://dns.google/resolve?name=${name}&type=${type}`,
};

const lookups = [
  ['surronking.com', 'MX'],
  ['surronking.com', 'TXT'],
  ['_dmarc.surronking.com', 'TXT'],
  ['cf2024-1._domainkey.surronking.com', 'TXT'],
  ['cf2023-1._domainkey.surronking.com', 'TXT'],
  ['cf2025-1._domainkey.surronking.com', 'TXT'],
  ['google._domainkey.surronking.com', 'TXT'],
  ['_spf.mx.cloudflare.net', 'TXT'],
  ['gmail.com', 'TXT'],
  ['_dmarc.gmail.com', 'TXT'],
  ['surronking.com', 'NS'],
  ['surronking.com', 'CAA'],
];

const short = (s) => (s.length > 90 ? `${s.slice(0, 87)}...` : s);

for (const [name, type] of lookups) {
  for (const [who, url] of Object.entries(RESOLVERS)) {
    const res = await fetch(url(name, type), { headers: { accept: 'application/dns-json' } });
    const body = await res.json();
    const status = { 0: 'NOERROR', 2: 'SERVFAIL', 3: 'NXDOMAIN' }[body.Status] ?? `status ${body.Status}`;
    const answers = (body.Answer ?? []).filter((a) => a.name.replace(/\.$/, '') === name).map((a) => short(a.data));
    console.log(`${type.padEnd(4)} ${name}  [${who}] ${status}${answers.length ? '' : ' (no records)'}`);
    for (const a of answers) console.log(`       ${a}`);
  }
}
