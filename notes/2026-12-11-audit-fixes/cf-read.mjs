// READ-ONLY (GET only): the Cloudflare settings the audit fixes would change, as they are now.
//   node notes/2026-12-11-audit-fixes/cf-read.mjs
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY };
const B = 'https://api.cloudflare.com/client/v4';
const get = async (p) => { const r = await (await fetch(B + p, { headers: H })).json(); return r.success ? r.result : { error: r.errors?.map((e) => `${e.code} ${e.message}`).join('; ') }; };
const Z = (await get('/zones?name=surronking.com'))[0].id;
for (const s of ['email_obfuscation', 'min_tls_version', 'security_header', 'browser_cache_ttl', 'always_use_https', 'ssl', 'tls_1_3', 'automatic_https_rewrites'])
  console.log(`setting ${s}:`, JSON.stringify((await get(`/zones/${Z}/settings/${s}`)).value ?? 'not readable'));
for (const phase of ['http_request_dynamic_redirect', 'http_request_cache_settings']) {
  const r = await get(`/zones/${Z}/rulesets/phases/${phase}/entrypoint`);
  console.log(`rules ${phase}:`, r.error ? `none (${r.error})` : JSON.stringify(r.rules?.map((x) => ({ d: x.description, e: x.expression, on: x.enabled })) ?? []));
}
const pr = await get(`/zones/${Z}/pagerules`);
console.log('page rules:', Array.isArray(pr) ? pr.length : JSON.stringify(pr));
