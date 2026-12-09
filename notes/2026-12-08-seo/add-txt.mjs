// Adds ONE TXT record at the root of surronking.com (Module 9 step 6: domain
// verification for Google Search Console / Bing). Changes nothing else, and does
// nothing if the same record already exists. Run only with the owner's yes for
// this exact value (handbook rule 4).
// Usage: node notes/2026-12-08-seo/add-txt.mjs "google-site-verification=..."
// Reads CLOUDFLARE_API_KEY and CLOUDFLARE_EMAIL; never prints them.
// API: https://developers.cloudflare.com/api/resources/dns/subresources/records/methods/create/
const ZONE_NAME = 'surronking.com';
const API = 'https://api.cloudflare.com/client/v4';
const value = process.argv[2] ?? '';
if (!/^(google-site-verification=[A-Za-z0-9_-]{20,}|[A-Za-z0-9]{20,})$/.test(value)) {
  console.error('Give the verification line, e.g. google-site-verification=...');
  process.exit(1);
}
const headers = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY, 'Content-Type': 'application/json' };
async function call(method, path, body) {
  const res = await fetch(API + path, { method, headers, body: body && JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    console.error(`${method} failed (HTTP ${res.status}): ${(json?.errors ?? []).map((e) => `${e.code} ${e.message}`).join('; ') || 'no details'}`);
    process.exit(1);
  }
  return json.result;
}
const [zone] = await call('GET', `/zones?name=${ZONE_NAME}`);
const content = `"${value}"`;
const existing = await call('GET', `/zones/${zone.id}/dns_records?type=TXT&name=${ZONE_NAME}&per_page=100`);
if (existing.some((r) => r.content === content || r.content === value)) {
  console.log('That TXT record is already there. Nothing changed.');
  process.exit(0);
}
const made = await call('POST', `/zones/${zone.id}/dns_records`, { type: 'TXT', name: ZONE_NAME, content, ttl: 1, comment: 'Search engine domain verification (Module 9)' });
console.log(`Added: TXT ${made.name} ${made.content} (TTL auto)`);
