// Owner's yes 2026-12-11: switch off Cloudflare Web Analytics for surronking.com (the dashboard's "Disable").
// GET the site, PUT the same values with enabled:false, GET again. Nothing is deleted.
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY, 'Content-Type': 'application/json' };
const A = process.env.CLOUDFLARE_ACCOUNT_ID;
const SITE = '5f99e09a84f14384b49519f2f69cfd87';
const url = `https://api.cloudflare.com/client/v4/accounts/${A}/rum/site_info/${SITE}`;
const call = async (method, body) => { const j = await (await fetch(url, { method, headers: H, body: body && JSON.stringify(body) })).json(); if (!j.success) { console.log(`FAILED ${method}: ${JSON.stringify(j.errors)}`); process.exit(1); } return j.result; };
const show = (s) => `auto_install=${s.auto_install} enabled=${s.ruleset?.enabled} zone=${s.ruleset?.zone_name} lite=${s.lite ?? s.ruleset?.lite ?? '?'}`;
const before = await call('GET');
console.log('before:', show(before));
if (process.argv[2] !== '--apply') process.exit(0);
await call('PUT', { auto_install: true, enabled: false, zone_tag: before.ruleset?.zone_tag, lite: true });
console.log('after: ', show(await call('GET')));
