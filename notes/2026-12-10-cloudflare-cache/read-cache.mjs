// Read-only: the surronking.com zone's cache settings and cache rules today.
// GET requests only; never creates, changes or deletes anything. Never prints the key or email.
// Run: node notes/2026-12-10-cloudflare-cache/read-cache.mjs
// Docs (read 2026-12-10): https://developers.cloudflare.com/cache/how-to/cache-rules/create-api/
const API = 'https://api.cloudflare.com/client/v4';
const headers = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL ?? '', 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY ?? '' };
if (!process.env.CLOUDFLARE_EMAIL || !process.env.CLOUDFLARE_API_KEY) {
  console.error('Missing CLOUDFLARE_EMAIL or CLOUDFLARE_API_KEY in the environment.');
  process.exit(1);
}
const get = async (path) => {
  const res = await fetch(API + path, { headers });
  const body = await res.json();
  return { status: res.status, body };
};

const zones = (await get('/zones?name=surronking.com')).body.result;
const zone = zones[0];
console.log(`zone: ${zone.name}, plan: ${zone.plan?.name}, status: ${zone.status}`);

for (const id of ['cache_level', 'browser_cache_ttl', 'development_mode', 'always_online', 'sort_query_string_for_cache', 'cache_deception_armor']) {
  const { body } = await get(`/zones/${zone.id}/settings/${id}`);
  console.log(`setting ${id}: ${body.success ? JSON.stringify(body.result.value) : 'not readable'}`);
}

const rulesets = (await get(`/zones/${zone.id}/rulesets`)).body.result ?? [];
console.log(`rulesets: ${rulesets.map((r) => `${r.phase} (${r.kind})`).join(', ') || 'none'}`);
const cache = await get(`/zones/${zone.id}/rulesets/phases/http_request_cache_settings/entrypoint`);
if (cache.status === 404) console.log('cache rules: none (no http_request_cache_settings ruleset yet)');
else for (const r of cache.body.result?.rules ?? []) console.log(`cache rule: ${r.description} | ${r.expression} | ${JSON.stringify(r.action_parameters)} | enabled ${r.enabled}`);
const pageRules = await get(`/zones/${zone.id}/pagerules`);
console.log(`page rules (old system): ${pageRules.body.result?.length ?? 'not readable'}`);

const dns = (await get(`/zones/${zone.id}/dns_records?per_page=1000`)).body.result ?? [];
for (const r of dns.filter((d) => ['A', 'AAAA', 'CNAME'].includes(d.type))) console.log(`dns: ${r.type} ${r.name} -> ${r.type === 'CNAME' ? r.content : '(address)'} proxied=${r.proxied}`);
