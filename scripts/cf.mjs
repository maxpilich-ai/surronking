// Read-only helper for the surronking.com zone at Cloudflare (handbook, Module 4).
// It only reads (GET requests and GraphQL queries); it never creates, changes or deletes anything.
//
//   node scripts/cf.mjs check     -> does the key work, two-step login, zone status and plan
//   node scripts/cf.mjs dns       -> the DNS records as a table
//   node scripts/cf.mjs traffic   -> yesterday (UTC): requests, error answers (4xx and 5xx),
//                                    and the top 10 crawlers by name
//
// Reads CLOUDFLARE_API_KEY, CLOUDFLARE_EMAIL and CLOUDFLARE_ACCOUNT_ID from the environment.
// Never prints the key or the email. Docs (checked 2026-12-06):
// https://developers.cloudflare.com/fundamentals/api/get-started/keys/
// https://developers.cloudflare.com/api/resources/dns/subresources/records/methods/list/
// https://developers.cloudflare.com/analytics/graphql-api/

const ZONE_NAME = 'surronking.com';
const API = 'https://api.cloudflare.com/client/v4';

const missing = ['CLOUDFLARE_API_KEY', 'CLOUDFLARE_EMAIL', 'CLOUDFLARE_ACCOUNT_ID'].filter((n) => !process.env[n]);
if (missing.length) {
  console.error(`Missing environment variable(s): ${missing.join(', ')}. Set them in Windows, then reopen the terminal.`);
  process.exit(1);
}
const headers = {
  'X-Auth-Email': process.env.CLOUDFLARE_EMAIL,
  'X-Auth-Key': process.env.CLOUDFLARE_API_KEY,
  'Content-Type': 'application/json',
};

/** Cloudflare's error messages, without anything we sent. */
function fail(what, body, status) {
  const errors = (body?.errors ?? []).map((e) => `${e.code ?? ''} ${e.message ?? ''}`.trim()).join('; ');
  console.error(`${what} failed (HTTP ${status}): ${errors || 'no details'}`);
  process.exit(1);
}

async function get(path) {
  const res = await fetch(API + path, { headers });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) fail(`GET ${path.split('?')[0]}`, body, res.status);
  return body;
}

async function graphql(query, variables) {
  const res = await fetch(`${API}/graphql`, { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.errors?.length) fail('GraphQL query', { errors: body?.errors }, res.status);
  return body.data;
}

async function zone() {
  const { result } = await get(`/zones?name=${ZONE_NAME}`);
  if (result.length !== 1) {
    console.error(`Expected one zone named ${ZONE_NAME}, found ${result.length}.`);
    process.exit(1);
  }
  return result[0];
}

function table(rows, columns) {
  const width = columns.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)));
  const line = (vals) => vals.map((v, i) => String(v ?? '').padEnd(width[i])).join('  ');
  console.log(line(columns));
  console.log(line(width.map((w) => '-'.repeat(w))));
  for (const r of rows) console.log(line(columns.map((c) => r[c])));
}

async function check() {
  const { result: user } = await get('/user');
  console.log('Key works:            yes');
  console.log(`Two-step login:       ${user.two_factor_authentication_enabled ? 'on' : 'OFF'}`);
  const z = await zone();
  console.log(`Zone:                 ${z.name}`);
  console.log(`Status:               ${z.status}`);
  console.log(`Plan:                 ${z.plan?.name}`);
  console.log(`Nameservers:          ${z.name_servers.join(', ')}`);
  console.log(`Account ID matches:   ${z.account?.id === process.env.CLOUDFLARE_ACCOUNT_ID ? 'yes' : 'NO'}`);
}

async function dns() {
  const z = await zone();
  const { result } = await get(`/zones/${z.id}/dns_records?per_page=1000`);
  const order = ['A', 'AAAA', 'CNAME', 'MX', 'TXT'];
  const rank = (t) => (order.includes(t) ? order.indexOf(t) : order.length);
  result.sort((a, b) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name) || String(a.content).localeCompare(String(b.content)));
  const short = (s) => (s.length > 60 ? `${s.slice(0, 57)}...` : s);
  table(
    result.map((r) => ({
      Type: r.type,
      Name: r.name,
      Content: short(String(r.content)),
      Priority: r.priority ?? '',
      Proxy: r.proxiable ? (r.proxied ? 'orange (proxied)' : 'grey (DNS only)') : '-',
      TTL: r.ttl === 1 ? 'auto' : r.ttl,
    })),
    ['Type', 'Name', 'Content', 'Priority', 'Proxy', 'TTL'],
  );
  console.log(`\n${result.length} records.`);
}

/** A crawler's name from its user agent, or null if it does not look like one. */
function crawlerName(ua) {
  const m = ua.match(/([A-Za-z][A-Za-z0-9_.-]*(?:bot|crawler|spider|slurp|fetcher)[A-Za-z0-9_.-]*)/i) ??
    ua.match(/(facebookexternalhit|Bytespider|Applebot|curl|python-requests|Go-http-client|Wget)/i);
  return m ? m[1].replace(/[/;].*$/, '') : null;
}

async function traffic() {
  const z = await zone();
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - 24 * 3600 * 1000);
  const filter = { datetime_geq: start.toISOString(), datetime_lt: end.toISOString() };
  const data = await graphql(
    `query ($zone: String!, $filter: ZoneHttpRequestsAdaptiveGroupsFilter_InputObject!, $errors: ZoneHttpRequestsAdaptiveGroupsFilter_InputObject!) {
      viewer { zones(filter: { zoneTag: $zone }) {
        total: httpRequestsAdaptiveGroups(limit: 1, filter: $filter) { count }
        errors: httpRequestsAdaptiveGroups(limit: 100, filter: $errors, orderBy: [count_DESC]) { count dimensions { edgeResponseStatus } }
        agents: httpRequestsAdaptiveGroups(limit: 1000, filter: $filter, orderBy: [count_DESC]) { count dimensions { userAgent } }
      } }
    }`,
    { zone: z.id, filter, errors: { ...filter, edgeResponseStatus_geq: 400 } },
  );
  const zd = data.viewer.zones[0] ?? {};
  const total = zd.total?.[0]?.count ?? 0;
  const errs = zd.errors ?? [];
  const sum = (lo, hi) => errs.filter((e) => e.dimensions.edgeResponseStatus >= lo && e.dimensions.edgeResponseStatus < hi).reduce((n, e) => n + e.count, 0);
  console.log(`Yesterday (UTC ${start.toISOString().slice(0, 10)}), requests seen by Cloudflare: ${total}`);
  console.log(`Error answers: 4xx ${sum(400, 500)}, 5xx ${sum(500, 600)}`);
  if (errs.length) table(errs.map((e) => ({ Status: e.dimensions.edgeResponseStatus, Requests: e.count })), ['Status', 'Requests']);
  const crawlers = new Map();
  for (const a of zd.agents ?? []) {
    const name = crawlerName(a.dimensions.userAgent ?? '');
    if (name) crawlers.set(name, (crawlers.get(name) ?? 0) + a.count);
  }
  const top = [...crawlers].sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log('\nTop crawlers:');
  if (top.length) table(top.map(([Crawler, Requests]) => ({ Crawler, Requests })), ['Crawler', 'Requests']);
  else console.log('(none)');
  if (total === 0) {
    console.log('\nNote: with every record set to "DNS only" (grey), visitors go straight to GitHub and Cloudflare sees no requests. Numbers appear once traffic goes through Cloudflare (Modules 5 and 6).');
  }
}

const commands = { check, dns, traffic };
const cmd = process.argv[2];
if (!commands[cmd]) {
  console.error('Usage: node scripts/cf.mjs check | dns | traffic');
  process.exit(1);
}
await commands[cmd]();
