// Live audit, part 5 (read-only GETs): with ordering closed, does any public text, structured data
// or llms.txt say people can buy or pay now, or promise something we can't do?
const SITE = 'https://surronking.com';
const PAGES = ['/', '/bikes/hyper-bee-2026', '/bikes/light-bee-x-2026', '/bikes/light-bee-x2-2026', '/bikes/ultra-bee-x-hp-2026',
  '/compare', '/shipping', '/returns', '/help', '/about', '/contact', '/privacy', '/terms', '/no-such-page', '/llms.txt'];
const RISKY = /\b(buy now|buy|purchase|pay(ing|ment)?|checkout|check out|add to cart|order (now|today)|in stock|ships? (today|now|immediately)|available now|instant|guarantee[ds]?|free shipping|sale|discount|save \$|limited|only \d+ left|hurry|best price|lowest)\b/gi;
const textOf = (html) => html.replace(/<script\b[\s\S]*?<\/script>/g, ' ').replace(/<style\b[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&#160;|&nbsp;/g, ' ').replace(/\s+/g, ' ');
const hits = new Map();
const ld = [];
for (const p of PAGES) {
  const body = await (await fetch(SITE + p)).text();
  for (const m of body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) ld.push({ page: p, data: JSON.parse(m[1]) });
  const text = p.endsWith('.txt') ? body : textOf(body);
  for (const m of text.matchAll(RISKY)) {
    const s = Math.max(0, m.index - 70);
    const ctx = text.slice(s, m.index + m[0].length + 70).trim();
    const key = ctx.replace(/\s+/g, ' ');
    if (!hits.has(key)) hits.set(key, []);
    hits.get(key).push(p);
  }
}
console.log(`== Risky words in visible text and llms.txt (${hits.size} distinct places)`);
for (const [ctx, pages] of hits) console.log(`  [${[...new Set(pages)].slice(0, 4).join(', ')}${pages.length > 4 ? ', ...' : ''}]\n     ...${ctx}...`);
console.log('\n== Structured data');
const seen = new Set();
for (const { page, data } of ld) {
  for (const item of [data].flat().flatMap((d) => d['@graph'] ?? [d])) {
    const t = item['@type'];
    const key = `${t}|${JSON.stringify(item).length}`;
    if (t === 'Product') {
      const o = item.offers ?? {};
      console.log(`  ${page} Product "${item.name}": offers ${JSON.stringify({ type: o['@type'], price: o.price, currency: o.priceCurrency, availability: o.availability, url: o.url, priceValidUntil: o.priceValidUntil, shipping: !!o.shippingDetails, returns: !!o.hasMerchantReturnPolicy, handling: o.shippingDetails?.deliveryTime })}; review/rating: ${!!(item.review || item.aggregateRating)}; brand ${JSON.stringify(item.brand?.name)}`);
    } else if (!seen.has(t)) {
      seen.add(t);
      console.log(`  ${page} ${t}: ${JSON.stringify(item).slice(0, 400)}`);
    }
  }
}
