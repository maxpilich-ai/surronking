// READ-ONLY: saves the zone's DNS records (BIND export + JSON list) to the folder given. GET only.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const H = { 'X-Auth-Email': process.env.CLOUDFLARE_EMAIL, 'X-Auth-Key': process.env.CLOUDFLARE_API_KEY };
const base = 'https://api.cloudflare.com/client/v4';
const zones = await (await fetch(`${base}/zones?name=surronking.com`, { headers: H })).json();
const Z = zones.result[0].id;
const bind = await (await fetch(`${base}/zones/${Z}/dns_records/export`, { headers: H })).text();
const list = await (await fetch(`${base}/zones/${Z}/dns_records?per_page=100`, { headers: H })).json();
const dir = process.argv[2];
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, 'surronking.com.bind.txt'), bind);
writeFileSync(path.join(dir, 'surronking.com.records.json'), JSON.stringify(list.result.map(({ type, name, content, proxied, ttl, priority }) => ({ type, name, content, proxied, ttl, priority })), null, 2));
console.log(`saved ${list.result.length} records to ${dir}`);
