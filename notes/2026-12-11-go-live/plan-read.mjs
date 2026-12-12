// READ-ONLY: ids of the records to change, and the tunnel's full current config. GET only.
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY };
const A = process.env.CLOUDFLARE_ACCOUNT_ID, B = 'https://api.cloudflare.com/client/v4';
const get = async (p) => (await (await fetch(B + p, { headers: H })).json()).result;
const Z = (await get('/zones?name=surronking.com'))[0].id;
const recs = await get(`/zones/${Z}/dns_records?per_page=100`);
for (const r of recs.filter((r) => ['surronking.com', 'www.surronking.com'].includes(r.name) && ['A', 'CNAME'].includes(r.type)))
  console.log(`${r.type} ${r.name} -> ${r.content} proxied=${r.proxied} id=${r.id}`);
const c = await get(`/accounts/${A}/cfd_tunnel/5f6f3340-408f-43fa-a0ef-ab8e02262aef/configurations`);
console.log('tunnel config version', c.version, JSON.stringify(c.config));
