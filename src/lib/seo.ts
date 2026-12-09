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
  page('/about', 'About us', `${about.owner} ${about.independentText}`),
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

/**
 * One bike. Availability is MadeToOrder (never InStock: we order each bike after
 * the sale). No delivery time: Google only takes "handling" plus "transit" days and
 * we only know the total, so it is left out rather than guessed. Free shipping to
 * the states in policies.ts.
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
      availability: 'https://schema.org/MadeToOrder',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': STORE_ID(origin), '@type': 'OnlineStore', name: store },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: { '@type': 'MonetaryAmount', value: 0, currency: 'USD' },
        shippingDestination: shipping.states.map((s) => ({ '@type': 'DefinedRegion', addressCountry: 'US', addressRegion: s })),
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

// ---- Sitemap and robots.txt -------------------------------------------------

/** Addresses crawlers should stay out of: private, or not pages at all. */
export const DISALLOWED = ['/api/', '/order/', '/checkout', '/styleguide'];

export function robotsTxt(): string {
  return ['User-agent: *', ...DISALLOWED.map((p) => `Disallow: ${p}`), '', `Sitemap: ${PUBLIC_ORIGIN}/sitemap.xml`, ''].join('\n');
}

/** lastmod: the page's true last-changed date (YYYY-MM-DD), or undefined if unknown. */
export function sitemapXml(entries: { path: string; lastmod?: string }[]): string {
  const urls = entries.map((e) => `  <url><loc>${PUBLIC_ORIGIN}${e.path}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`);
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n');
}
