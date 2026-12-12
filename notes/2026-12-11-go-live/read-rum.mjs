// READ-ONLY: Cloudflare Web Analytics (RUM) sites for this account. GET only.
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY };
const A = process.env.CLOUDFLARE_ACCOUNT_ID;
const j = await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${A}/rum/site_info/list`, { headers: H })).json();
if (!j.success) { console.log('error', JSON.stringify(j.errors)); process.exit(1); }
for (const s of j.result) console.log(`site_tag=${s.site_tag} host=${s.ruleset?.zone_name ?? s.host} auto_install=${s.auto_install} enabled=${s.ruleset?.enabled} created=${s.created}`);
if (!j.result.length) console.log('no Web Analytics sites');
