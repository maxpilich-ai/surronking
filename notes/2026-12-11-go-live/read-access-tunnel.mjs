// READ-ONLY: Access applications, the tunnel's routes and health, zone settings that matter for go-live.
// GET requests only. Never prints the key, the email, or any policy email.
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY };
const A = process.env.CLOUDFLARE_ACCOUNT_ID;
const get = async (p) => { const r = await fetch(`https://api.cloudflare.com/client/v4${p}`, { headers: H }); const j = await r.json(); if (!j.success) throw new Error(`${p}: ${JSON.stringify(j.errors)}`); return j.result; };
const apps = await get(`/accounts/${A}/access/apps`);
console.log('Access applications:');
for (const a of apps) console.log(`  - "${a.name}" type=${a.type} domain=${a.domain} extra=${JSON.stringify(a.self_hosted_domains ?? a.destinations?.map((d) => d.uri) ?? [])}`);
const T = '5f6f3340-408f-43fa-a0ef-ab8e02262aef';
const t = await get(`/accounts/${A}/cfd_tunnel/${T}`);
console.log(`Tunnel: ${t.name} status=${t.status} connections=${(t.connections ?? []).length}`);
const c = await get(`/accounts/${A}/cfd_tunnel/${T}/configurations`);
console.log('Tunnel routes:', JSON.stringify(c.config?.ingress));
const zones = await get(`/zones?name=surronking.com`);
const Z = zones[0].id;
for (const s of ['ssl', 'always_use_https', 'min_tls_version']) { const v = await get(`/zones/${Z}/settings/${s}`); console.log(`zone ${s}: ${v.value}`); }
const pages = await get(`/zones/${Z}/rulesets`).catch((e) => `error ${e.message}`);
console.log('Zone rulesets:', Array.isArray(pages) ? pages.map((r) => `${r.phase}:${r.name}`).join(', ') || 'none' : pages);
