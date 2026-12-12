// Module 9: what search engines and link previews read (src/lib/seo.ts).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { brand, products } from '../src/data/products.ts';
import { about, contact, delivery, returns, shipping } from '../src/data/policies.ts';
import { formatUsd } from '../src/lib/format.ts';
import { helpGroups } from '../src/lib/help.ts';
import {
  DESCRIPTION_MAX, DESCRIPTION_MIN, PUBLIC_ORIGIN, TITLE_MAX, bikeMeta, breadcrumbData, faqData, metaFor,
  organizationData, productData, publicPages, robotsTxt, sitemapXml, NAMED_CRAWLERS, llmsTxt, OLD_SITE_REDIRECTS, oldSiteRedirect,
  OLD_SITE_FILE_REDIRECTS, OLD_SITE_GONE, oldSiteGone,
} from '../src/lib/seo.ts';

const root = path.join(import.meta.dirname, '..');
const unique = (list: string[]) => new Set(list).size === list.length;

describe('titles and descriptions', () => {
  test(`every title is ${TITLE_MAX} characters or fewer, ends with the store name, and is unique`, () => {
    for (const p of publicPages) {
      assert.ok(p.title.length <= TITLE_MAX, `${p.path}: "${p.title}" is ${p.title.length}`);
      assert.ok(p.title.endsWith(` | ${contact.businessName}`), p.path);
    }
    assert.ok(unique(publicPages.map((p) => p.title)));
  });

  test(`every description is ${DESCRIPTION_MIN} to ${DESCRIPTION_MAX} characters and unique`, () => {
    for (const p of publicPages) {
      const n = p.description.length;
      assert.ok(n >= DESCRIPTION_MIN && n <= DESCRIPTION_MAX, `${p.path}: ${n} characters`);
    }
    assert.ok(unique(publicPages.map((p) => p.description)));
  });

  test('every public page in src/pages has a title and description, and every bike its own page', () => {
    const PRIVATE = new Set(['404', '500', 'checkout', 'styleguide']);
    const pages = readdirSync(path.join(root, 'src/pages')).filter((f) => f.endsWith('.astro')).map((f) => f.replace('.astro', ''))
      .filter((n) => !PRIVATE.has(n)).map((n) => (n === 'index' ? '/' : `/${n}`));
    for (const p of pages) assert.doesNotThrow(() => metaFor(p), p);
    for (const b of products) assert.equal(metaFor(`/bikes/${b.slug}`).title, bikeMeta(b).title);
    assert.equal(publicPages.length, pages.length + products.length);
  });

  test('every page has a 1200x630 share card; each bike its own', () => {
    for (const p of publicPages) assert.deepEqual([p.image.width, p.image.height], [1200, 630], p.path);
    for (const b of products) {
      assert.equal(bikeMeta(b).image.src, `/share/${b.slug}.jpg`);
      assert.ok(readFileSync(path.join(root, 'public', bikeMeta(b).image.src)).length > 10_000, b.slug);
    }
  });

  test('no page template types a robots tag: only Base.astro, for private pages', () => {
    const files = readdirSync(path.join(root, 'src'), { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith('.astro')).map((d) => path.join(d.parentPath, d.name));
    for (const f of files) if (path.basename(f) !== 'Base.astro') assert.doesNotMatch(readFileSync(f, 'utf8'), /name="robots"/, f);
  });
});

describe('structured data', () => {
  const origin = 'https://example.test';

  test('each bike: name, price and currency from products.ts, back order (never in stock), 6 to 10 weeks to delivery (usually 6-8, 10 promised at the latest), free shipping to our states only, no ratings', () => {
    for (const b of products) {
      const d = productData(b, origin, true);
      assert.equal(d.name, b.name);
      assert.equal(d.brand.name, brand);
      assert.equal(Number(d.offers.price), b.priceUsd);
      assert.equal(d.offers.priceCurrency, 'USD');
      assert.equal(d.offers.availability, 'https://schema.org/BackOrder');
      assert.doesNotMatch(JSON.stringify(d), /InStock|MadeToOrder|aggregateRating|"review"/);
      const time = d.offers.shippingDetails.deliveryTime;
      assert.equal(time.handlingTime.minValue + time.transitTime.minValue, delivery.minWeeks * 7);
      assert.equal(time.handlingTime.maxValue + time.transitTime.maxValue, delivery.latestWeeks * 7);
      assert.equal(time.handlingTime.unitCode, 'DAY');
      assert.equal(d.offers.shippingDetails.shippingRate.value, 0);
      assert.deepEqual(d.offers.shippingDetails.shippingDestination.map((r) => r.addressRegion), [...shipping.states]);
      assert.equal(d.offers.hasMerchantReturnPolicy.merchantReturnDays, returns.withinDays);
      assert.ok(d.image.length >= 1 && d.image.every((src) => src.startsWith(`${origin}/photos/`)));
    }
  });

  test('while Buy is closed, each bike says OutOfStock, never BackOrder or PreOrder (audit 2026-12-11); the price stays', () => {
    for (const b of products) {
      const d = productData(b, origin, false);
      assert.equal(d.offers.availability, 'https://schema.org/OutOfStock');
      assert.doesNotMatch(JSON.stringify(d), /BackOrder|PreOrder|PreSale|InStock/);
      assert.equal(Number(d.offers.price), b.priceUsd);
    }
    const page = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'bikes', '[slug].astro'), 'utf8');
    assert.match(page, /productData\(bike, origin, canBuy\)/);
  });

  test('the shop: an online store with our email and return policy, the buyer paying return shipping', () => {
    const [store] = organizationData(origin);
    assert.equal(store!['@type'], 'OnlineStore');
    assert.equal(store!.email, contact.email);
    assert.equal(store!.hasMerchantReturnPolicy.returnFees, 'https://schema.org/ReturnFeesCustomerResponsibility');
  });

  test('FAQ data holds exactly the questions shown on /help', () => {
    const items = helpGroups.flatMap((g) => g.items);
    const d = faqData(items);
    assert.deepEqual(d.mainEntity.map((q) => q.name), items.map((q) => q.q));
    assert.deepEqual(d.mainEntity.map((q) => q.acceptedAnswer.text), items.map((q) => q.a));
  });

  test('breadcrumbs: Home, then the page (no link on the last item)', () => {
    const d = breadcrumbData(origin, 'Help');
    assert.deepEqual(d.itemListElement.map((i) => i.name), ['Home', 'Help']);
    assert.equal(d.itemListElement[0]!.item, `${origin}/`);
    assert.ok(!('item' in d.itemListElement[1]!));
  });
});

describe('sitemap and robots.txt', () => {
  test('robots.txt points to the sitemap on surronking.com and keeps crawlers out of private addresses', () => {
    const txt = robotsTxt();
    assert.equal(PUBLIC_ORIGIN, 'https://surronking.com');
    assert.match(txt, /^Sitemap: https:\/\/surronking\.com\/sitemap\.xml$/m);
    for (const p of ['/api/', '/order/', '/checkout', '/styleguide', '/team']) assert.match(txt, new RegExp(`^Disallow: ${p}$`, 'm'));
    assert.doesNotMatch(txt, /^Disallow: \/$/m, 'the whole site must not be blocked');
  });

  test('the sitemap lists every public page on surronking.com, with its date when known', () => {
    const xml = sitemapXml(publicPages.map((p, i) => ({ path: p.path, lastmod: i === 0 ? '2026-12-08' : undefined })));
    for (const p of publicPages) assert.ok(xml.includes(`<loc>https://surronking.com${p.path}</loc>`), p.path);
    assert.match(xml, /<loc>https:\/\/surronking\.com\/<\/loc><lastmod>2026-12-08<\/lastmod>/);
    assert.doesNotMatch(xml, /\/order\/|\/api\/|\/checkout|\/styleguide|\/team/);
  });
});

describe('AI search (Module 10)', () => {
  test('robots.txt names every search, fetch and training crawler in the one group that keeps private addresses closed', () => {
    const txt = robotsTxt();
    const groupStart = txt.indexOf('User-agent:');
    const firstRule = txt.search(/^(Allow|Disallow):/m);
    for (const name of [...NAMED_CRAWLERS.search, ...NAMED_CRAWLERS.person, ...NAMED_CRAWLERS.training, '*']) {
      const at = txt.indexOf(`User-agent: ${name}\n`);
      assert.ok(at >= groupStart && at < firstRule, `${name} is in the shared group`);
    }
    assert.equal(txt.match(/^User-agent:/gm)!.length, txt.slice(0, firstRule).match(/^User-agent:/gm)!.length, 'only one group');
    for (const name of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'ChatGPT-User', 'Claude-User', 'GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot']) {
      assert.match(txt, new RegExp(`^User-agent: ${name}$`, 'm'));
    }
  });

  test('llms.txt: the store, every bike with its price and link, the useful pages; nothing we may not say', () => {
    const txt = llmsTxt();
    assert.match(txt, /^# Surron King\n\n> /);
    assert.ok(txt.includes(about.independentText));
    for (const p of products) {
      assert.ok(txt.includes(`- [${p.name}](https://surronking.com/bikes/${p.slug}): ${formatUsd(p.priceUsd)}, `), p.slug);
      for (const c of p.colours) assert.ok(txt.includes(c.name), `${p.slug} ${c.name}`);
    }
    for (const path of ['/compare', '/shipping', '/returns', '/help', '/about', '/contact', '/terms', '/privacy']) {
      assert.ok(txt.includes(`](https://surronking.com${path})`), path);
    }
    assert.ok(txt.includes(shipping.outsideArea));
    assert.doesNotMatch(txt, /in stock|ships? from|authori[sz]ed|warehouse/i);
  });
});

describe('addresses of the old site (pre-launch audit, 2026-12-10)', () => {
  test('the old pages move to a real new page, never to "not found"', () => {
    const pages = new Set(publicPages.map((p) => p.path));
    for (const [from, to] of Object.entries(OLD_SITE_REDIRECTS)) {
      assert.ok(pages.has(to), `${from} -> ${to} is not a public page`);
      assert.equal(oldSiteRedirect(from), to);
    }
    assert.equal(oldSiteRedirect('/index.html'), '/');
    assert.equal(oldSiteRedirect('/blog.html'), '/compare');
  });

  test('case and a trailing slash do not matter; other addresses are left alone', () => {
    assert.equal(oldSiteRedirect('/Blog.HTML'), '/compare');
    assert.equal(oldSiteRedirect('/blog/'), '/compare');
    for (const p of ['/', '/compare', '/about', '/constructor', '/__proto__', '/team', '/blog.html.bak']) assert.equal(oldSiteRedirect(p), undefined, p);
  });

  test('every file the old site published is moved or gone, never "not found" (live audit, 2026-12-11)', () => {
    const files = ['/favicon.png', '/favicon-32.png', '/hyper-bee-2026-black-blue.webp', '/hyper-bee-2026-black-green.webp', '/hyper-bee-2026-yellow-black.webp',
      '/hyperbee-blue.png', '/hyperbee-green.png', '/hyperbee-pink.png', '/hyperbee-video.mp4', '/hyperbee-yellow.png', '/lbx-2026-black.webp', '/lbx-2026-green.png',
      '/lbx-2026-purple.png', '/lbx-2026.webp', '/light-bee-x2-desert-brown.webp', '/light-bee-x2-glacier-white.webp', '/light-bee-x2-midnight-black.webp',
      '/light-bee-x2-spruce-green.webp', '/lightBeeX-1.png', '/lightBeeX-2.png', '/lightBeeX-3.png', '/lightBeeX-4.png', '/lightbeeX-video.mp4', '/model-us-black.png',
      '/model-us-brown.png', '/on-my-own.mp3', '/surronking-beat.mp3', '/ultra-bee-2026-carbon-black.png', '/ultra-bee-2026-desert-brown.png', '/ultrabee-new-black.webp',
      '/ultrabee-new-tan.webp', '/ultrabee-video.mp4'];
    for (const f of files) assert.ok(oldSiteRedirect(f) !== undefined || oldSiteGone(f), f);
    for (const f of files) assert.ok(!(oldSiteRedirect(f) && oldSiteGone(f)), `${f} is both moved and gone`);
    for (const to of Object.values(OLD_SITE_FILE_REDIRECTS)) assert.ok(readdirSync(path.join(root, 'public')).includes(to.slice(1)), to);
    for (const g of OLD_SITE_GONE) assert.equal(g, g.toLowerCase());
    for (const p of ['/', '/compare', '/photos/lbx-2026-white-v2.webp', '/favicon.ico', '/__proto__']) assert.equal(oldSiteGone(p), false, p);
    const source = readFileSync(path.join(root, 'src', 'middleware.ts'), 'utf8');
    assert.match(source, /oldSiteGone\(context\.url\.pathname\)/);
    assert.match(source, /status: 410/);
  });

  test('the middleware answers them with a permanent redirect', () => {
    const source = readFileSync(path.join(root, 'src', 'middleware.ts'), 'utf8');
    assert.match(source, /oldSiteRedirect\(context\.url\.pathname\)/);
    assert.match(source, /status: 301/);
  });
});

describe('error pages (pre-launch audit, 2026-12-10)', () => {
  test('a server error shows our own page with status 500 (Astro otherwise sends an empty page), kept out of search', () => {
    const page = readFileSync(path.join(root, 'src', 'pages', '500.astro'), 'utf8');
    assert.match(page, /Astro\.response\.status = 500;/);
    assert.match(page, /noindex/);
    assert.match(page, /contact\.email/);
    assert.doesNotMatch(page, /charged|refund/i, 'it cannot know whether a payment went through');
    assert.doesNotMatch(page, /error\.(message|stack)|Astro\.props/, 'it never shows what went wrong');
  });

  test('an unknown bike or order shows our own 404 page, not bare text', () => {
    for (const file of [['bikes', '[slug].astro'], ['order', '[id].astro']]) {
      const source = readFileSync(path.join(root, 'src', 'pages', ...file), 'utf8');
      assert.doesNotMatch(source, /new Response\('Not found'/, file.join('/'));
      assert.match(source, /return Astro\.rewrite\('\/404'\)/, file.join('/'));
    }
    const middleware = readFileSync(path.join(root, 'src', 'middleware.ts'), 'utf8');
    assert.match(middleware, /startsWith\('\/order\/'\)\) \{\s+response\.headers\.set\('Cache-Control', 'no-store'\);\s+response\.headers\.set\('Referrer-Policy', 'no-referrer'\);/,
      'every /order/ answer, found or not, is no-store and no-referrer');
  });
});

describe('site icons (owner, 2026-12-10, item 28)', () => {
  test('favicon.ico (16, 32, 48) and a 180 px iPhone icon exist and every page links them', async () => {
    const { readFileSync } = await import('node:fs');
    const pub = (f: string) => readFileSync(new URL(`../public/${f}`, import.meta.url));
    const ico = pub('favicon.ico');
    assert.equal(ico.readUInt16LE(2), 1, 'an icon file');
    assert.deepEqual([0, 1, 2].map((i) => ico.readUInt8(6 + 16 * i)), [16, 32, 48]);
    const png = pub('apple-touch-icon.png');
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [180, 180]);
    const head = readFileSync(new URL('../src/layouts/Base.astro', import.meta.url), 'utf8');
    assert.match(head, /<link rel="icon" href="\/favicon.ico" sizes="32x32" \/>/);
    assert.match(head, /<link rel="apple-touch-icon" href="\/apple-touch-icon.png" \/>/);
  });
});
