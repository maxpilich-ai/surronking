// Pulls every bike fact out of the OLD home page (legacy/index.html) and checks
// that src/data/products.ts says exactly the same thing.
//
// Run from the project folder:   node notes/2026-12-04-product-facts/extract.ts
//
// It reads, for each of the six product cards: name, specs, price, MSRP,
// "YOU SAVE", colours, default colour, photo, BUY NOW link, addToCart().
// Then it cross-checks those against the other copies on the same page:
// the JSON-LD (Google data), stripeLinks, bikeColors and bikeImages.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { brand, products } from '../../src/data/products.ts';
import { pricing } from '../../src/data/policies.ts';

const root = path.resolve(import.meta.dirname, '..', '..');
const html = readFileSync(path.join(root, 'legacy', 'index.html'), 'utf8');

const problems: string[] = [];
const specChanges: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) problems.push(message);
};
const money = (text: string) => Number(text.replace(/[$,]/g, ''));
const strip = (text: string) => text.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();

// ---- 1. The six visible product cards -----------------------------------
const section = html.slice(html.indexOf('<section id="bikes">'), html.indexOf('<!-- TRUST BAR -->'));
const cards = section.split('<div class="product-card').slice(1);

interface CardFacts {
  name: string;
  bikeId: string;
  motor: string;
  range: string;
  speed: string;
  weight: string;
  msrp: number;
  price: number;
  youSave: number;
  colours: { name: string; style: string; active: boolean }[];
  photo: string;
  buyLink: string;
  cartName: string;
  cartPrice: number;
}

const cardFacts: CardFacts[] = cards.map((card) => {
  const spec = (label: string) =>
    strip(card.match(new RegExp(`spec-label">${label}</span>\\s*<span class="spec-value">([\\s\\S]*?)</span>`))?.[1] ?? '');
  const priceBlock = card.match(/retail-price">([^<]+)<\/span>\s*([^<]+)</);
  const cart = card.match(/addToCart\('([^']+)', (\d+), this\)/);
  return {
    name: strip(card.match(/class="product-name">([^<]+)</)?.[1] ?? ''),
    bikeId: card.match(/data-bike="([^"]+)"/)?.[1] ?? '',
    motor: spec('Motor'),
    range: spec('Range'),
    speed: spec('Top Speed'),
    weight: spec('Weight'),
    msrp: money(priceBlock?.[1] ?? ''),
    price: money(priceBlock?.[2] ?? ''),
    youSave: money(card.match(/class="you-save">YOU SAVE (\$[\d,]+)/)?.[1] ?? ''),
    colours: [...card.matchAll(/class="color-swatch( active)?" style="([^"]+)"[\s\S]*?swatch-tooltip">([^<]+)</g)].map((m) => ({
      name: m[3] ?? '',
      style: m[2] ?? '',
      active: Boolean(m[1]),
    })),
    photo: card.match(/class="product-img"[^>]*src="([^"]+)"/)?.[1] ?? '',
    buyLink: card.match(/href="(https:\/\/buy\.stripe\.com\/[^"]+)"/)?.[1] ?? '',
    cartName: cart?.[1] ?? '',
    cartPrice: Number(cart?.[2] ?? NaN),
  };
});

check(cardFacts.length === 6, `Expected 6 product cards on the old home page, found ${cardFacts.length}.`);

// ---- 2. The other copies on the same page --------------------------------
const jsonLdBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1] ?? 'null'));
const jsonLdProducts: { name: string; offers: { price: string }; image: string; description: string }[] = jsonLdBlocks
  .flat()
  .filter((b) => b && b['@type'] === 'Product');

const stripeLinks = Object.fromEntries(
  [...(html.match(/var stripeLinks = \{([\s\S]*?)\};/)?.[1] ?? '').matchAll(/'([^']+)': '([^']+)'/g)].map((m) => [m[1], m[2]]),
);

const objectBlock = (name: string) => html.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\n\\};`))?.[1] ?? '';
const bikeColors: Record<string, string[]> = {};
for (const m of objectBlock('bikeColors').matchAll(/(\w+): \[([^\]]*)\]/g)) {
  bikeColors[m[1] ?? ''] = [...(m[2] ?? '').matchAll(/'([^']+)'/g)].map((c) => c[1] ?? '');
}
const bikeImages: Record<string, Record<string, string>> = {};
for (const m of objectBlock('bikeImages').matchAll(/(\w+): \{([^}]*)\}/g)) {
  bikeImages[m[1] ?? ''] = Object.fromEntries([...(m[2] ?? '').matchAll(/'([^']+)': '([^']+)'/g)].map((c) => [c[1], c[2]]));
}

// ---- 3. Cross-check the old page against itself ---------------------------
for (const c of cardFacts) {
  const ld = jsonLdProducts.find((p) => p.name === c.name);
  check(Boolean(ld), `${c.name}: no Google (JSON-LD) entry.`);
  if (ld) check(Number(ld.offers.price) === c.price, `${c.name}: card price $${c.price} but Google data says $${ld.offers.price}.`);
  check(c.msrp - c.price === c.youSave, `${c.name}: MSRP $${c.msrp} − price $${c.price} ≠ "YOU SAVE" $${c.youSave}.`);
  check(c.cartName === c.name, `${c.name}: Add to cart uses the name "${c.cartName}".`);
  check(c.cartPrice === c.price, `${c.name}: Add to cart uses price ${c.cartPrice}.`);
  check(stripeLinks[c.name] === c.buyLink, `${c.name}: BUY NOW link differs from the cart's checkout link.`);
  const listed = bikeColors[c.bikeId] ?? [];
  const shown = c.colours.map((x) => x.name);
  check(
    [...listed].sort().join('|') === [...shown].sort().join('|'),
    `${c.name}: swatches show [${shown.join(', ')}] but the colour list says [${listed.join(', ')}].`,
  );
  for (const colour of shown) {
    check(Boolean(bikeImages[c.bikeId]?.[colour]), `${c.name}: no photo listed for colour "${colour}".`);
  }
}

// ---- 4. Compare products.ts with the old home page -----------------------
const num = (text: string) => Number(text.replace(/[^\d.]/g, ''));
// Owner added Black, Green and Purple to the 2026 Light Bee X on 2026-12-05.
const ownerAddedColours: Record<string, string[]> = { 'light-bee-x-2026': ['Black', 'Green', 'Purple'] };
// Owner's changes of 2026-12-05: official specs replace the old page's
// numbers (notes/2026-12-05-spec-sheets/README.md), the Hyper Bee X is now
// the Hyper Bee, and Desert Brown replaced Sandstorm Tan on the Ultra Bee.
const ownerRenamed: Record<string, string> = { '2026 Surron Hyper Bee X': '2026 Surron Hyper Bee' };
// Owner's changes of the evening of 2026-12-05: the Hyper Bee colours take
// the supplier's names (and swatches matching its photos), and the 2026
// Light Bee X2 is added (it was never on the old page).
const ownerReplacedColours: Record<string, Record<string, string>> = {
  'ultra-bee-x-hp-2026': { 'Sandstorm Tan': 'Desert Brown' },
  'hyper-bee-2026': { 'Yellow / Black': 'Yellow', 'Black / Blue': 'Blue', 'Black / Green': 'Green' },
};
const ownerAddedBikes = ['light-bee-x2-2026'];
// Owner removed the 2025 models (the supplier does not sell them).
const isRemoved = (c: CardFacts) => c.name.startsWith('2025 ');
const removedCount = cardFacts.filter(isRemoved).length;
for (const c of cardFacts) {
  if (isRemoved(c)) {
    check(!products.some((p) => p.modelYear === 2025), `products.ts still has a 2025 model, but the owner removed them all ("${c.name}").`);
    continue;
  }
  // Owner's choice C8: products.ts builds names from `brand` (now "Surron",
  // the same as the old page), so the spelling can change in one place.
  const expectedName = (ownerRenamed[c.name] ?? c.name).replace('Surron', brand);
  const p = products.find((x) => x.name === expectedName);
  if (!p) {
    problems.push(`products.ts: missing "${expectedName}" (old page: "${c.name}").`);
    continue;
  }
  // Owner decisions of 2026-12-04, so NOT compared any more: crossed-out MSRP
  // removed (C6), photos removed until licensed (C5), Ultra Bee summary
  // rewritten (C3).
  // Owner, 2026-12-10: until the Minnesota sales tax permit, each price has 6.875% tax built in,
  // rounded up to the next $10 (pricing.includesTax in policies.ts).
  const taxBuiltIn = (usd: number) => Math.ceil((usd * 1.06875) / 10) * 10;
  const expectedPrice = pricing.includesTax ? taxBuiltIn(c.price) : c.price;
  check(p.priceUsd === expectedPrice, `products.ts ${p.slug}: price ${p.priceUsd}, expected ${expectedPrice} (old page ${c.price}).`);
  // Specs are no longer compared: the owner's official figures (2026-12-05)
  // replace the old page's. Differences are printed for the record only.
  for (const [label, ours, old] of [
    ['motor kW', p.motorKw, num(c.motor)],
    ['range miles', p.rangeMiles, num(c.range)],
    ['top speed mph', p.topSpeedMph, num(c.speed)],
    ['weight lbs', p.weightLbs, num(c.weight)],
  ] as const) {
    if (ours !== old) specChanges.push(`${p.slug}: ${label} ${old} on the old page, ${ours} now (official).`);
  }
  check(p.legacyPaymentLink === c.buyLink, `products.ts ${p.slug}: payment link differs from the old page.`);
  // Colours the owner added after the old page was copied, so not on it.
  const added = ownerAddedColours[p.slug] ?? [];
  const replaced = ownerReplacedColours[p.slug] ?? {};
  const asNow = (name: string) => replaced[name] ?? name;
  const compared = p.colours.filter((x) => !added.includes(x.name));
  check(
    compared.map((x) => x.name).join('|') === c.colours.map((x) => asNow(x.name)).join('|'),
    `products.ts ${p.slug}: colours [${compared.map((x) => x.name).join(', ')}], old page [${c.colours.map((x) => x.name).join(', ')}].`,
  );
  check(added.every((name) => p.colours.some((x) => x.name === name)), `products.ts ${p.slug}: missing a colour the owner added (${added.join(', ')}).`);
  const activeColour = c.colours.find((x) => x.active)?.name;
  // Default colours the owner changed on purpose, so not compared.
  const ownerDefaultColour: Record<string, string> = {
    'hyper-bee-2026': 'Blue', // owner, 2026-12-08: Blue until straight side-view photos arrive
  };
  check(p.defaultColour === (ownerDefaultColour[p.slug] ?? asNow(activeColour ?? '')), `products.ts ${p.slug}: default colour "${p.defaultColour}", old page "${activeColour}".`);
  for (const colour of compared.filter((x) => !Object.values(replaced).includes(x.name))) {
    const oldStyle = c.colours.find((x) => x.name === colour.name)?.style.toLowerCase() ?? '';
    for (const hex of colour.swatch) check(oldStyle.includes(hex.toLowerCase()), `products.ts ${p.slug} ${colour.name}: swatch ${hex} not in old "${oldStyle}".`);
  }
}
check(
  products.length === cardFacts.length - removedCount + ownerAddedBikes.length,
  `products.ts has ${products.length} bikes; expected ${cardFacts.length - removedCount + ownerAddedBikes.length} (old page ${cardFacts.length}, minus ${removedCount} removed 2025 models, plus ${ownerAddedBikes.length} added by the owner).`,
);
check(
  ownerAddedBikes.every((slug) => products.some((p) => p.slug === slug)),
  `products.ts is missing a bike the owner added (${ownerAddedBikes.join(', ')}).`,
);

// ---- Report ---------------------------------------------------------------
console.log(`Old home page: ${cardFacts.length} product cards, ${jsonLdProducts.length} Google entries, ${Object.keys(stripeLinks).length} checkout links.`);
for (const c of cardFacts) {
  console.log(
    `  ${c.name}: ${c.motor}, ${c.range}, ${c.speed}, ${c.weight}, $${c.price} (MSRP $${c.msrp}), colours: ${c.colours
      .map((x) => x.name + (x.active ? '*' : ''))
      .join(', ')}`,
  );
}
if (specChanges.length) console.log('\nSpecs changed to the official figures (owner, 2026-12-05):\n  ' + specChanges.join('\n  '));
if (problems.length === 0) {
  console.log("\nOK: the old home page agrees with itself, and products.ts matches it on every price, colour and link, apart from the owner's recorded changes (MSRP, photos, 2025 models, tax built into the price, official specs, Hyper Bee name and colours, Desert Brown, Light Bee X2 added).");
} else {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log('  - ' + p);
  process.exit(1);
}
