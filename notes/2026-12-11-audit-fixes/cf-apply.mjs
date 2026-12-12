// The 5 Cloudflare changes from the live audit (owner's yes, 2026-12-11). Without --apply it only
// prints what it would send. Order: email obfuscation off, minimum TLS 1.2, www redirect rule,
// 3 cache rules, then HSTS only if www already redirects.
//   node notes/2026-12-11-audit-fixes/cf-apply.mjs [--apply]
const apply = process.argv.includes('--apply');
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY, 'Content-Type': 'application/json' };
const B = 'https://api.cloudflare.com/client/v4';
const call = async (method, p, body) => {
  if (method !== 'GET' && !apply) { console.log(`WOULD ${method} ${p}\n  ${JSON.stringify(body)}`); return null; }
  const r = await (await fetch(B + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined })).json();
  if (method !== 'GET') console.log(`${method} ${p}: ${r.success ? 'ok' : 'FAILED ' + JSON.stringify(r.errors)}`);
  if (!r.success && method !== 'GET') process.exit(1);
  return r;
};
const Z = (await call('GET', '/zones?name=surronking.com')).result[0].id;
const hosts = '{"surronking.com" "www.surronking.com" "new.surronking.com"}';

await call('PATCH', `/zones/${Z}/settings/email_obfuscation`, { value: 'off' });
await call('PATCH', `/zones/${Z}/settings/min_tls_version`, { value: '1.2' });

const redirectRules = { name: 'Redirect rules ruleset', kind: 'zone', phase: 'http_request_dynamic_redirect', rules: [{
  description: 'www to surronking.com, keep path and query (audit 2026-12-11)',
  expression: 'http.host eq "www.surronking.com"', action: 'redirect',
  action_parameters: { from_value: { target_url: { expression: 'concat("https://surronking.com", http.request.uri.path)' }, status_code: 301, preserve_query_string: true } } }] };
const existing = await call('GET', `/zones/${Z}/rulesets/phases/http_request_dynamic_redirect/entrypoint`);
if (existing.success) { console.log('A redirect ruleset exists already: stopping, nothing replaced.'); process.exit(1); }
await call('POST', `/zones/${Z}/rulesets`, redirectRules);

const cacheRules = { rules: [
  { description: 'Never cache private pages',
    expression: `(http.host in ${hosts} and (http.request.uri.path eq "/team" or starts_with(http.request.uri.path, "/team/") or starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/order/") or http.request.uri.path in {"/checkout" "/contact" "/healthz"}))`,
    action: 'set_cache_settings', action_parameters: { cache: false } },
  { description: 'Build files: keep as the site says (a year)',
    expression: `(http.host in ${hosts} and starts_with(http.request.uri.path, "/_astro/"))`,
    action: 'set_cache_settings', action_parameters: { cache: true, edge_ttl: { mode: 'respect_origin' }, browser_ttl: { mode: 'respect_origin' } } },
  { description: 'Photos and icons: keep 1 day at Cloudflare and in browsers',
    expression: `(http.host in ${hosts} and (starts_with(http.request.uri.path, "/photos/") or starts_with(http.request.uri.path, "/share") or http.request.uri.path eq "/favicon.svg"))`,
    action: 'set_cache_settings', action_parameters: { cache: true, edge_ttl: { mode: 'override_origin', default: 86400 }, browser_ttl: { mode: 'override_origin', default: 86400 } } },
] };
const existingCache = await call('GET', `/zones/${Z}/rulesets/phases/http_request_cache_settings/entrypoint`);
if (existingCache.success && existingCache.result.rules?.length) { console.log('Cache rules exist already: stopping, nothing replaced.'); process.exit(1); }
await call('PUT', `/zones/${Z}/rulesets/phases/http_request_cache_settings/entrypoint`, cacheRules);

if (apply) {
  await new Promise((r) => setTimeout(r, 5000));
  const w = await fetch('https://www.surronking.com/compare?x=1', { redirect: 'manual' });
  console.log(`www check: ${w.status} -> ${w.headers.get('location')}`);
  if (w.status !== 301 || w.headers.get('location') !== 'https://surronking.com/compare?x=1') { console.log('www does not redirect yet: HSTS NOT turned on.'); process.exit(1); }
}
await call('PATCH', `/zones/${Z}/settings/security_header`, { value: { strict_transport_security: { enabled: true, max_age: 15552000, include_subdomains: false, preload: false, nosniff: true } } });
