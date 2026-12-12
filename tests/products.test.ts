// Checks src/data/products.ts and src/data/policies.ts for mistakes a person
// could easily make while editing, and for the owner's content rules.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import * as policies from '../src/data/policies.ts';
import { about, damage, delivery, pricing, shipping } from '../src/data/policies.ts';
import { brand, products } from '../src/data/products.ts';

const root = path.resolve(import.meta.dirname, '..');
const unique = (values: string[]) => new Set(values).size === values.length;

/** Width and height read from a PNG or WebP file's header. */
function imageSize(b: Buffer): { width: number; height: number } | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

describe('products.ts', () => {
  test('every 1200-wide photo has its 800-wide phone copy in public/photos', () => {
    for (const p of products) for (const c of p.colours) {
      if (!c.photo) continue;
      if (c.photo.width === 1200) assert.ok(c.photo.small, `${p.slug} ${c.name}: no small copy listed`);
      if (c.photo.small) assert.ok(existsSync(path.join(import.meta.dirname, '..', 'public', c.photo.small)), `${c.photo.small} is missing`);
    }
  });

  test('every photo with a phone copy also has its 400-wide copy for small pictures (2026-12-11)', () => {
    for (const p of products) for (const c of p.colours) {
      if (!c.photo?.small) continue;
      assert.ok(c.photo.thumb, `${p.slug} ${c.name}: no 400-wide copy listed`);
      assert.ok(existsSync(path.join(import.meta.dirname, '..', 'public', c.photo.thumb)), `${c.photo.thumb} is missing`);
    }
  });

  test("lists the bikes in the owner's order: Hyper Bee, Light Bee X, Light Bee X2, Ultra Bee X HP (2026-12-08)", () => {
    assert.deepEqual(products.map((p) => p.slug), ['hyper-bee-2026', 'light-bee-x-2026', 'light-bee-x2-2026', 'ultra-bee-x-hp-2026']);
  });

  test('has at least one bike', () => {
    assert.ok(products.length > 0);
  });

  test('every bike has its own address (slug) made of lowercase letters, digits and dashes', () => {
    for (const p of products) assert.match(p.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, `bad slug "${p.slug}"`);
    assert.ok(unique(products.map((p) => p.slug)), 'two bikes share the same slug');
  });

  test('every name is unique and starts with "<year> <brand> "', () => {
    assert.ok(unique(products.map((p) => p.name)), 'two bikes share the same name');
    for (const p of products) {
      assert.ok(p.name.startsWith(`${p.modelYear} ${brand} `), `"${p.name}" should start with "${p.modelYear} ${brand} "`);
    }
  });

  test('prices are whole dollars above zero', () => {
    for (const p of products) assert.ok(Number.isInteger(p.priceUsd) && p.priceUsd > 0, `${p.slug}: price ${p.priceUsd}`);
  });

  test('specs are numbers above zero', () => {
    for (const p of products) {
      const specs = {
        motorKw: p.motorKw, rangeMiles: p.rangeMiles, topSpeedMph: p.topSpeedMph, weightLbs: p.weightLbs,
        boostKw: p.boost?.kw, boostSeconds: p.boost?.aboutSeconds, torque: p.torque?.value,
        rangeAtMph: p.rangeAtMph, chargeHours: p.charge?.hours,
        ...Object.fromEntries((p.acceleration ?? []).flatMap((a, i) => [[`acceleration${i}Mph`, a.toMph], [`acceleration${i}Seconds`, a.seconds]])),
        ...(p.battery && 'kWh' in p.battery ? { batteryKWh: p.battery.kWh } : { batteryVolts: p.battery?.volts, batteryAh: p.battery?.ampHours }),
      };
      for (const [label, value] of Object.entries(specs)) {
        if (value === undefined) continue;
        assert.ok(Number.isFinite(value) && value > 0, `${p.slug}: ${label} is ${value}`);
      }
      const acc = p.acceleration;
      if (acc) {
        assert.ok(acc.length > 0, `${p.slug}: empty acceleration list`);
        acc.slice(1).forEach((b, i) => {
          const a = acc[i]!;
          assert.ok(b.toMph > a.toMph && b.seconds > a.seconds, `${p.slug}: acceleration figures out of order`);
        });
      }
      if (p.boost) assert.ok(p.boost.kw > p.motorKw, `${p.slug}: ${p.boost.name} power should be above the normal power`);
      if (p.charge) assert.ok(0 <= p.charge.fromPercent && p.charge.fromPercent < p.charge.toPercent && p.charge.toPercent <= 100, `${p.slug}: charge range`);
    }
  });

  test('"lightest" and "most powerful" in a summary are true for that bike', () => {
    const power = (p: (typeof products)[number]) => p.boost?.kw ?? p.motorKw;
    for (const p of products) {
      const others = products.filter((x) => x !== p);
      if (/\blightest\b/i.test(p.summary)) assert.ok(others.every((x) => x.weightLbs > p.weightLbs), `${p.slug} says "lightest" but is not`);
      if (/\bmost powerful\b/i.test(p.summary)) assert.ok(others.every((x) => power(x) < power(p)), `${p.slug} says "most powerful" but is not`);
    }
  });

  test('every bike has colours with unique names and valid swatches', () => {
    for (const p of products) {
      assert.ok(p.colours.length > 0, `${p.slug}: no colours`);
      assert.ok(unique(p.colours.map((c) => c.name)), `${p.slug}: two colours share a name`);
      for (const c of p.colours) {
        assert.ok(c.swatch.length === 1 || c.swatch.length === 2, `${p.slug} ${c.name}: swatch needs 1 or 2 colours`);
        for (const hex of c.swatch) assert.match(hex, /^#[0-9a-fA-F]{6}$/, `${p.slug} ${c.name}: bad swatch "${hex}"`);
      }
    }
  });

  test('the default colour is one of the bike\'s colours', () => {
    for (const p of products) {
      assert.ok(p.colours.some((c) => c.name === p.defaultColour), `${p.slug}: default "${p.defaultColour}" is not in its colours`);
    }
  });

  test('every photo exists in public/, has the size products.ts says, and shows one of the bike\'s colours', () => {
    for (const p of products) {
      for (const c of p.colours) {
        if (!c.photo) continue;
        const where = `${p.slug} ${c.name}`;
        assert.match(c.photo.src, /^\/photos\/[a-z0-9-]+\.(png|webp|jpg)$/, `${where}: photo address "${c.photo.src}"`);
        const file = path.join(root, 'public', c.photo.src);
        assert.ok(existsSync(file), `${where}: ${c.photo.src} is not in public/`);
        assert.deepEqual(imageSize(readFileSync(file)), { width: c.photo.width, height: c.photo.height }, `${where}: width/height do not match the file`);
        assert.ok(p.colours.some((x) => x.name === c.photo?.shows), `${where}: photo "shows" "${c.photo.shows}", which is not a colour of this bike`);
      }
    }
  });

  test('no old-site photo is reused unless the owner confirmed it is licensed (decision C5)', () => {
    // The old site's photos were taken from Google without permission. The
    // owner confirmed (2026-12-05) that this one is the supplier's.
    const licensedFromOldSite = new Set(['lbx-2026.webp']);
    const legacyDir = path.join(root, 'legacy');
    const legacyPhotos = readdirSync(legacyDir).filter((f) => /\.(png|webp|jpe?g)$/i.test(f));
    const photosDir = path.join(root, 'public', 'photos');
    for (const file of existsSync(photosDir) ? readdirSync(photosDir) : []) {
      const bytes = readFileSync(path.join(photosDir, file));
      for (const old of legacyPhotos) {
        if (licensedFromOldSite.has(old)) continue;
        assert.ok(!bytes.equals(readFileSync(path.join(legacyDir, old))), `public/photos/${file} is a copy of the old site's ${old}, which is not licensed`);
      }
    }
  });

  test('payment links are Stripe links', () => {
    for (const p of products) assert.match(p.legacyPaymentLink, /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/, `${p.slug}: bad payment link`);
  });

  test('owner\'s content rules: no unprovable claims in names or summaries', () => {
    // Owner's decisions C3, C4, C6 (notes/2026-12-04-product-facts/README.md).
    const banned = /\b(fastest|best[- ]seller|best value|popular|msrp|below retail|latest and greatest|maximum power)\b/i;
    for (const p of products) {
      assert.ok(p.summary.trim().length > 0, `${p.slug}: empty summary`);
      for (const text of [p.name, p.summary]) assert.doesNotMatch(text, banned, `${p.slug}: "${text}"`);
    }
  });
});

describe('policies.ts', () => {
  test('delivery window is sensible', () => {
    assert.ok(Number.isInteger(delivery.minWeeks) && delivery.minWeeks > 0);
    assert.ok(delivery.maxWeeks >= delivery.minWeeks);
  });

  test('the damage rule is the owner\'s: 7 days, replacement parts, no refund or replacement bike, no 48 hours', () => {
    assert.equal(damage.reportWithinDays, 7);
    assert.match(damage.text, new RegExp(`within ${damage.reportWithinDays} days of delivery`));
    assert.match(damage.text, /replacement parts free of charge/);
    assert.doesNotMatch(damage.text, /refund|replacement bike|48|forty-eight/i);
  });

  test('assembly wording: almost fully assembled, never "fully assembled" or "double-boxed" alone', () => {
    assert.match(shipping.assembly, /almost fully assembled/i);
    assert.doesNotMatch(shipping.assembly, /double-boxed|ready to ride/i);
  });

  test("the owner's personal name is only in the legal text, never on About or Help (owner, 2026-12-10)", () => {
    const [first, ...rest] = policies.business.owner.split(' ');
    for (const name of [first, rest.join(' ')].filter(Boolean)) {
      assert.ok(!new RegExp(`\\b${name}\\b`).test(about.owner), `About text names "${name}"`);
      assert.ok(!new RegExp(`\\b${name}\\b`).test(about.independentText), `footer text names "${name}"`);
    }
    assert.ok(policies.terms.sections[0]?.paragraphs[0]?.includes(policies.business.owner), 'the legal name stays in the Terms');
  });

  test('never call Surron King a Surron dealer or authorized seller (owner, 2026-12-05)', () => {
    const texts = [about.owner, ...products.flatMap((p) => [p.name, p.summary, ...p.features, ...(p.inTheBox ?? [])])];
    for (const text of texts) assert.doesNotMatch(text, /\b(dealer|dealership|authori[sz]ed)\b/i, `"${text}"`);
  });

  test("the supplier's rules keep their numbers (owner, 2026-12-05)", () => {
    const { warranty, wearParts, returns, cancelling, delivery } = policies;
    assert.match(warranty.text, new RegExp(`^${warranty.months}-month limited warranty on the main parts, counted from delivery`));
    assert.match(wearParts.text, /^Wear parts \(tires, brake pads, chain, sprockets, bearings and seals\)/);
    assert.match(wearParts.text, new RegExp(`for ${wearParts.withinDays} days from delivery`));
    assert.ok(warranty.text.includes(wearParts.text), 'the warranty states the wear-part rule');
    assert.match(returns.text, /You pay the return shipping\.$/);
    assert.deepEqual([cancelling.windowHours, cancelling.earlyFeeUsd, cancelling.lateFeeUsd], [24, 50, 300], 'owner, 2026-12-08');
    for (const part of [`within ${cancelling.windowHours} hours of ordering`, `minus a $${cancelling.earlyFeeUsd} fee`, `After ${cancelling.windowHours} hours, until we send your shipping notice`, `minus a $${cancelling.lateFeeUsd} fee`, "Once we've sent your shipping notice, orders can't be cancelled."]) {
      assert.ok(cancelling.text.includes(part), part);
    }
    assert.ok(cancelling.shortText.includes(`within ${cancelling.windowHours} hours`) && cancelling.shortText.includes(`$${cancelling.earlyFeeUsd} fee`));
    assert.doesNotMatch(`${cancelling.text} ${cancelling.shortText}`, /warehouse/, 'the old rule is gone');
    assert.match(policies.shipping.noticeText, /shipping notice/, 'the cancel rule names the email the buyer gets');
    assert.deepEqual([delivery.minWeeks, delivery.maxWeeks], [6, 8], 'supplier, via the owner 2026-12-08');
    assert.match(returns.text, new RegExp(`within ${returns.withinDays} days of delivery`));
  });

  test('we ship to the lower 48 US states and Washington DC only (supplier, owner 2026-12-06)', () => {
    const states = shipping.states as readonly string[];
    assert.deepEqual(shipping.countries, ['US']);
    assert.equal(states.length, 49, '48 states plus DC');
    assert.ok(states.includes('DC'), 'DC must be listed');
    assert.ok(unique([...states]), 'a state is listed twice');
    for (const code of states) assert.match(code, /^[A-Z]{2}$/);
    for (const outside of ['AK', 'HI', 'PR', 'GU', 'VI', 'AS', 'MP']) assert.ok(!states.includes(outside), `${outside} must not be listed`);
    assert.match(shipping.destination, /^We ship to the lower 48 US states and Washington DC only\. /);
    for (const name of ['Alaska', 'Hawaii', 'Puerto Rico', 'territories']) assert.match(shipping.destination, new RegExp(name));
    assert.equal(shipping.areaShort, 'Lower 48 US states and Washington DC only');
    assert.equal(shipping.outsideArea, "If you order from outside these areas, we'll cancel your order and refund you in full.");
    assert.match(shipping.outsideAreaOrder, /cancel your order and refund you in full\.$/);
  });

  test("the registration letter is the owner's wording (2026-12-06)", () => {
    assert.equal(policies.registration.text, "Need paperwork to register your bike? Contact us after you order and we'll send a letter.");
  });

  test('never say where bikes ship from, "in stock", worldwide shipping, or that there is no warranty', () => {
    const texts: string[] = [];
    const collect = (v: unknown) => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(collect); };
    collect(policies);
    collect(products.map((p) => [p.name, p.summary, p.features, p.inTheBox]));
    for (const text of texts) assert.doesNotMatch(text, /\bin stock\b|ships? from|shipped from|no (manufacturer )?warranty|worldwide|international/i,`"${text}"`);
  });

  test('pricing flags are true/false values', () => {
    assert.equal(typeof pricing.includesTax, 'boolean');
    assert.equal(typeof pricing.includesShipping, 'boolean');
  });
});

describe('the old delivery time never comes back (supplier, via the owner 2026-12-08)', () => {
  test('no "4 to 8 weeks" anywhere in src/', () => {
    const root = path.join(import.meta.dirname, '..', 'src');
    const files = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && /\.(ts|astro|css|mjs)$/.test(d.name))
      .map((d) => path.join(d.parentPath, d.name));
    assert.ok(files.length > 10, 'src/ files found');
    for (const file of files) assert.doesNotMatch(readFileSync(file, 'utf8'), /\b4\s*(to|-|–)\s*8\s*weeks/i, file);
  });
});

test('every bike page says the bikes are for off-road use (owner, 2026-12-09)', async () => {
  const { readFileSync } = await import('node:fs');
  const { offRoad } = await import('../src/data/policies.ts');
  assert.equal(offRoad.text, 'Intended for off-road use.');
  assert.match(readFileSync(new URL('../src/pages/bikes/[slug].astro', import.meta.url), 'utf8'), /\{offRoad\.text\}/);
});

describe('US spelling in what visitors read (owner, 2026-12-10, item 21)', () => {
  test('no "colour" or "tyre" in visible text (code names like `colour` stay)', () => {
    const files = ['src/data/policies.ts', 'src/lib/help.ts', 'src/lib/seo.ts', 'src/pages/bikes/[slug].astro', 'src/pages/compare.astro', 'src/pages/index.astro', 'src/pages/team/funnel.astro'];
    for (const file of files) {
      const text = readFileSync(path.join(root, file), 'utf8');
      // Visible text: between > and <, or inside a string that starts with a capital letter.
      const bad = text.match(/>[^<{\n]*\b[Cc]olours?\b[^<\n]*<|['`][A-Z][^'`\n]*\b[Cc]olours?\b[^'`\n]*['`]|\bColours?:|\btyres?\b/g);
      assert.equal(bad, null, `${file}: ${bad?.join(' | ')}`);
    }
  });
});

describe('summaries that quote specs (owner, 2026-12-10, item 19)', () => {
  test('the Light Bee X summary quotes its own figures, and no unprovable adjectives', () => {
    const bike = products.find((p) => p.slug === 'light-bee-x-2026')!;
    const a = bike.acceleration![0]!;
    assert.ok(bike.summary.includes(`${bike.motorKw} kW, 0-${a.toMph} mph in ${a.seconds} seconds`), bike.summary);
    assert.doesNotMatch(bike.summary, /quick|easy to handle/);
    for (const c of bike.colours) assert.ok(bike.summary.includes(c.name), c.name);
  });
});

describe('bike page colour photos (owner, iPhone check 2026-12-10)', () => {
  test('all colour photos load with the page and are stacked, so a new colour never shows a blank moment', () => {
    const page = readFileSync(path.join(root, 'src', 'pages', 'bikes', '[slug].astro'), 'utf8');
    assert.match(page, /<BikePhoto [^>]*loading="eager"/, 'every colour photo loads with the page');
    assert.doesNotMatch(page, /loading=\{i === defaultIndex \? 'eager' : 'lazy'\}/);
    assert.match(page, /\.shot \{ grid-area: 1 \/ 1;[^}]*visibility: hidden; \}/, 'stacked in one place, hidden ones still loaded and laid out');
    assert.doesNotMatch(page, /\.shot[^{]*\{[^}]*display: none/, 'never display: none (that stops a lazy photo loading)');
  });
});

describe('phone copies of bike photos (owner, 2026-12-10)', () => {
  test('every photo wider than 800 has an 800-wide copy on disk, and phones are always sent it', () => {
    for (const p of products) for (const c of p.colours) {
      if (!c.photo || c.photo.width <= 800) continue;
      assert.ok(c.photo.small, `${p.slug} ${c.name}`);
      assert.ok(existsSync(path.join(root, 'public', c.photo.small)), c.photo.small);
    }
    const component = readFileSync(path.join(root, 'src', 'components', 'BikePhoto.astro'), 'utf8');
    assert.match(component, /<source media="\(max-width: 47\.99rem\)" srcset=\{photo\.small\}/);
  });

  test('Compare asks for the small-picture copies (audit 2026-12-11: phones were sent 800-wide files for 160-wide pictures)', () => {
    const page = readFileSync(path.join(root, 'src', 'pages', 'compare.astro'), 'utf8');
    assert.match(page, /<BikePhoto [^>]*\bthumbnail\b/);
  });
});
