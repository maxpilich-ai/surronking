// Go-live switch, approved by the owner 2026-12-11: exactly the 3 changes shown. Stops at the first failure.
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY, 'Content-Type': 'application/json' };
const A = process.env.CLOUDFLARE_ACCOUNT_ID, B = 'https://api.cloudflare.com/client/v4';
const T = '5f6f3340-408f-43fa-a0ef-ab8e02262aef', TARGET = `${T}.cfargotunnel.com`;
const call = async (method, p, body) => {
  const r = await fetch(B + p, { method, headers: H, body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!j.success) { console.log(`FAILED ${method} ${p}: ${JSON.stringify(j.errors)}`); process.exit(1); }
  return j.result;
};
const Z = (await call('GET', '/zones?name=surronking.com'))[0].id;
// 1. Tunnel routes.
await call('PUT', `/accounts/${A}/cfd_tunnel/${T}/configurations`, { config: {
  ingress: [
    { hostname: 'new.surronking.com', service: 'http://localhost:8080' },
    { hostname: 'surronking.com', service: 'http://localhost:8080' },
    { hostname: 'www.surronking.com', service: 'http://localhost:8080' },
    { service: 'http_status:404' },
  ],
  'warp-routing': { enabled: false },
} });
console.log('1 ok: tunnel routes');
// 2. DNS switch.
await call('PATCH', `/zones/${Z}/dns_records/3d50b00cbb687494f0941a8f2bec281b`, { type: 'CNAME', name: 'www.surronking.com', content: TARGET, proxied: true });
console.log('2a ok: www CNAME now to the tunnel, proxied');
for (const id of ['ff818b7a09759a00b1c84fc6e1e82a68', 'fe8d6b0082bdfa1d35a668f3adbb8e30', '29a7a9141d57033777f19160af985f41', '4a01f2485aa7332fb14c85f7e1d5139b']) {
  await call('DELETE', `/zones/${Z}/dns_records/${id}`);
}
console.log('2b ok: 4 GitHub A records deleted');
await call('POST', `/zones/${Z}/dns_records`, { type: 'CNAME', name: 'surronking.com', content: TARGET, proxied: true, ttl: 1 });
console.log('2c ok: surronking.com CNAME to the tunnel, proxied');
// 3. Always Use HTTPS.
await call('PATCH', `/zones/${Z}/settings/always_use_https`, { value: 'on' });
console.log('3 ok: Always Use HTTPS on');
