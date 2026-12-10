// What search engines and link previews read (Module 9): the title and
// description of every public page, the share image, structured data
// (JSON-LD), the sitemap and robots.txt. Everything is built from
// src/data/: nothing here is typed by hand that a page also shows.
// Google's rules as read on 2026-12-08: notes/2026-12-08-seo/README.md.
import { brand, products, type Product } from '../data/products.ts';
import { about, contact, delivery, returns, shipping, warranty } from '../data/policies.ts';
import { PUBLIC_HOSTS } from './request-guard.ts';
import { included, includedNote, type Question } from './help.ts';
import { formatUsd } from './format.ts';
import { shortName } from './specs.ts';

/** The real site. The sitemap and robots.txt always name it, whichever copy serves them. */
export const PUBLIC_ORIGIN = `https://${PUBLIC_HOSTS[0]}`;

/** Google shows about 60 characters of a title and about 160 of a description. */
export const TITLE_MAX = 60;
export const DESCRIPTION_MIN = 70;
export const DESCRIPTION_MAX = 160;

export interface ShareImage { src: string; alt: string; width: number; height: number }
export interface PageMeta { path: string; title: string; description: string; image: ShareImage }

const store = contact.businessName;
const withStore = (what: string) => `${what} | ${store}`;
const names = products.map((p) => shortName(p, brand));
const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');
const years = [...new Set(products.map((p) => p.modelYear))].join(' and ');
const weeks = `${delivery.minWeeks} to ${delivery.maxWeeks} weeks`;
const how = [shipping.tracked && 'tracked', shipping.insured && 'insured'].filter(Boolean).join(' and ');

/** The share card of one bike (made by notes/2026-12-08-seo/share-cards.mjs). */
export function bikeImage(p: Product): ShareImage {
  const colour = p.colours.find((c) => c.name === p.defaultColour) ?? p.colours[0]!;
  return { src: `/share/${p.slug}.jpg`, alt: `${p.name} in ${colour.photo?.shows ?? colour.name}`, width: 1200, height: 630 };
}

/** Every other page shares the Ultra Bee's card (the home page's photo since 2026-12-05). */
const siteImage = bikeImage(products.find((p) => p.slug === 'ultra-bee-x-hp-2026') ?? products.at(-1)!);

export function bikeMeta(p: Product): PageMeta {
  return {
    path: `/bikes/${p.slug}`,
    title: withStore(`${p.name}: Price and Specs`),
    description: `${p.summary} ${formatUsd(p.priceUsd)}, ${included} included.`,
    image: bikeImage(p),
  };
}

const page = (path: string, what: string, description: string): PageMeta => ({ path, title: withStore(what), description, image: siteImage });

/** Every public page, in sitemap order. Pages take their title and description from here. */
export const publicPages: PageMeta[] = [
  page('/', `${brand} Electric Bikes, Delivered to Your Door`,
    `Shop ${years} ${brand} electric bikes: ${list}. ${delivery.madeToOrder ? 'Made to order, delivered' : 'Delivered'} in ${weeks}. ${includedNote}.`),
  ...products.map(bikeMeta),
  page('/compare', 'Compare the bikes',
    `The ${products.length} ${brand} bikes we sell side by side: price, top speed, range, weight, motor, battery and charging time.`),
  page('/shipping', 'Shipping and delivery',
    `${delivery.madeToOrder ? 'Made to order and delivered' : 'Delivered'} in ${weeks}${how ? `, ${how}` : ''}. ${shipping.areaShort}. Prices include ${included}.`),
  page('/returns', 'Returns and warranty',
    `Returns within ${returns.withinDays} days of delivery, a ${warranty.months}-month warranty on the main parts, damage in shipping and cancelling an order.`),
  page('/help', 'Help',
    `Answers about ordering, delivery, returns and the warranty at ${store}: how to order, where we deliver and how long it takes.`),
  // The owner's sentence only (2026-12-10): with the independent-seller line it passed 160 characters.
  page('/about', 'About us', about.owner),
  page('/contact', 'Contact us', `Questions about a bike or an order? Write to ${store}. ${contact.replyText}`),
  page('/privacy', 'Privacy', `What ${store} collects when you order or write to us, why, who sees it and how long it is kept.`),
  page('/terms', 'Terms', `The terms for buying a bike from ${store}: prices, orders, delivery, returns, the warranty and riding safely.`),
];

/** The meta of a public page. Throws for an unknown path, so a new page can't be forgotten. */
export function metaFor(path: string): PageMeta {
  const meta = publicPages.find((p) => p.path === path);
  if (!meta) throw new Error(`No title and description for ${path} in src/lib/seo.ts`);
  return meta;
}

// ---- Structured data (JSON-LD) ---------------------------------------------

const STORE_ID = (origin: string) => `${origin}/#store`;

/** Returns: 7 days, by mail, the buyer pays return shipping (policies.ts `returns`). */
const returnPolicy = () => ({
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'US',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: returns.withinDays,
  returnMethod: 'https://schema.org/ReturnByMail',
  returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
});

/** The shop itself, for the home page. */
export function organizationData(origin: string) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      '@id': STORE_ID(origin),
      name: store,
      url: `${origin}/`,
      email: contact.email,
      description: about.independentText,
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer service', email: contact.email },
      hasMerchantReturnPolicy: returnPolicy(),
    },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: store, url: `${origin}/` },
  ];
}

/** Days from the order to delivery, from policies.ts (6 to 8 weeks). */
export const deliveryDays = { min: delivery.minWeeks * 7, max: delivery.maxWeeks * 7 } as const;

/**
 * One bike (owner, 2026-12-09, after Google's Rich Results Test):
 * - availability BackOrder: Google doesn't accept MadeToOrder, and we never say
 *   InStock (each bike is ordered from the supplier after the sale).
 * - Delivery time: Google takes it in two parts that it adds up, handling (order
 *   until the bike leaves) plus transit. We only know the total, 6 to 8 weeks from
 *   the order, so the whole total is handling and transit is 0: the sum Google
 *   shows is exactly our total.
 * - No aggregateRating or review: we have no reviews yet, and never invent them.
 * - Free shipping to the states in policies.ts.
 */
export function productData(p: Product, origin: string) {
  const images = [...new Set(p.colours.flatMap((c) => (c.photo ? [`${origin}${c.photo.src}`] : [])))];
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.summary,
    sku: p.slug,
    brand: { '@type': 'Brand', name: brand },
    image: images,
    offers: {
      '@type': 'Offer',
      url: `${origin}/bikes/${p.slug}`,
      price: p.priceUsd.toFixed(2),
      priceCurrency: 'USD',
      availability: 'https://schema.org/BackOrder',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': STORE_ID(origin), '@type': 'OnlineStore', name: store },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: { '@type': 'MonetaryAmount', value: 0, currency: 'USD' },
        shippingDestination: shipping.states.map((s) => ({ '@type': 'DefinedRegion', addressCountry: 'US', addressRegion: s })),
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: deliveryDays.min, maxValue: deliveryDays.max, unitCode: 'DAY' },
          transitTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 0, unitCode: 'DAY' },
        },
      },
      hasMerchantReturnPolicy: returnPolicy(),
    },
  };
}

/** Questions and answers, only where they are on the page (Help). */
export function faqData(items: Question[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((q) => ({ '@type': 'Question', name: q.q, acceptedAnswer: { '@type': 'Answer', text: q.a } })),
  };
}

/** Home > this page. The last item has no link: Google uses the page's own address. */
export function breadcrumbData(origin: string, name: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name },
    ],
  };
}

/** JSON for a <script type="application/ld+json">, safe inside HTML. */
export const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

// ---- Addresses of the old site ----------------------------------------------

/**
 * Pages of the old one-file site (the legacy-live branch: its sitemap listed / and
 * /blog.html; GitHub Pages also answered /blog and /index.html). Search engines know
 * them, so after go-live they move permanently (301) to the closest new page instead
 * of "not found". The old blog put the four bikes' specs side by side: /compare.
 * Found in the pre-launch audit, 2026-12-10.
 */
export const OLD_SITE_REDIRECTS: Readonly<Record<string, string>> = {
  '/index.html': '/',
  '/blog.html': '/compare',
  '/blog': '/compare',
};

/** Where an old-site address moves to, or undefined. Case-insensitive, like the old host. */
export function oldSiteRedirect(pathname: string): string | undefined {
  const key = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  return Object.hasOwn(OLD_SITE_REDIRECTS, key) ? OLD_SITE_REDIRECTS[key] : undefined;
}

// ---- Sitemap and robots.txt -------------------------------------------------

/** Addresses crawlers should stay out of: private, or not pages at all. */
export const DISALLOWED = ['/api/', '/order/', '/checkout', '/styleguide', '/team'];

/**
 * Crawlers named in robots.txt and let in (Module 10; names from each company's docs,
 * notes/2026-12-09-ai-search/). The owner allows search, fetch-for-a-person and training
 * crawlers alike (2026-12-09). A crawler that finds its own name obeys only that group, so
 * they all share one group with "*" and the same closed addresses.
 */
export const NAMED_CRAWLERS = {
  search: ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot'],
  person: ['ChatGPT-User', 'Claude-User', 'Perplexity-User'],
  training: ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot'],
} as const;

export function robotsTxt(): string {
  const agents = [...NAMED_CRAWLERS.search, ...NAMED_CRAWLERS.person, ...NAMED_CRAWLERS.training, '*'];
  return [
    `# ${store}: search engines and AI assistants are welcome. Private addresses stay closed to all.`,
    ...agents.map((a) => `User-agent: ${a}`),
    'Allow: /',
    ...DISALLOWED.map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${PUBLIC_ORIGIN}/sitemap.xml`,
    '',
  ].join('\n');
}

/**
 * /llms.txt (llmstxt.org): the store in a few plain sentences, then each bike and each
 * useful page with one true line, all from the data files.
 */
export function llmsTxt(): string {
  const link = (path: string, name: string, line: string) => `- [${name}](${PUBLIC_ORIGIN}${path}): ${line}`;
  const bikeLine = (p: Product) =>
    `${formatUsd(p.priceUsd)}, ${included} included. Top speed ${p.topSpeedMph} mph, range ${p.rangeUpTo ? 'up to ' : ''}${p.rangeMiles} miles, ${p.weightLbs} lbs. Colours: ${p.colours.map((c) => c.name).join(', ')}.`;
  const area = `${shipping.areaShort.charAt(0).toLowerCase()}${shipping.areaShort.slice(1)}`;
  return [
    `# ${store}`,
    '',
    `> ${store} sells ${years} ${brand} electric bikes online in the United States: ${list}. ${about.independentText}`,
    '',
    `${delivery.madeToOrder ? `${delivery.madeToOrderText} ` : ''}Delivery takes ${weeks} from the order, to the ${area}. ${shipping.outsideArea} Prices include ${included}. You pay on Stripe's secure checkout. Contact: ${contact.email}.`,
    '',
    '## Bikes',
    '',
    ...products.map((p) => link(`/bikes/${p.slug}`, p.name, bikeLine(p))),
    '',
    '## Buying',
    '',
    link('/compare', 'Compare the bikes', metaFor('/compare').description),
    link('/shipping', 'Shipping and delivery', metaFor('/shipping').description),
    link('/returns', 'Returns and warranty', metaFor('/returns').description),
    link('/help', 'Help (questions and answers)', metaFor('/help').description),
    '',
    '## About',
    '',
    link('/about', 'About us', metaFor('/about').description),
    link('/contact', 'Contact', metaFor('/contact').description),
    link('/terms', 'Terms', metaFor('/terms').description),
    link('/privacy', 'Privacy', metaFor('/privacy').description),
    '',
  ].join('\n');
}

/** lastmod: the page's true last-changed date (YYYY-MM-DD), or undefined if unknown. */
export function sitemapXml(entries: { path: string; lastmod?: string }[]): string {
  const urls = entries.map((e) => `  <url><loc>${PUBLIC_ORIGIN}${e.path}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`);
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n');
}
