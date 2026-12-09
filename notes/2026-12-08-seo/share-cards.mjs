// Share cards (og:image), 1200x630 JPEG, one per bike: the bike's default-colour
// photo (supplier's, cut out) centred on the site's tan-to-white fade
// (--stage-fill in src/styles/tokens.css). Writes public/share/<slug>.jpg.
// Usage: node notes/2026-12-08-seo/share-cards.mjs
import sharp from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { products } from '../../src/data/products.ts';
const root = path.resolve(import.meta.dirname, '../..');
const outDir = path.join(root, 'public', 'share'); mkdirSync(outDir, { recursive: true });
// The fade's colour stops, read from tokens.css so the card matches the site.
const fill = readFileSync(path.join(root, 'src/styles/tokens.css'), 'utf8').match(/--stage-fill:\s*linear-gradient\(to bottom,([^;]+)\);/)[1];
const stops = [...fill.matchAll(/(#[0-9a-f]{6})\s+(\d+)%/gi)].map((m) => `<stop offset="${m[2]}%" stop-color="${m[1]}"/>`).join('');
const W = 1200, H = 630;
const background = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient></defs><rect width="${W}" height="${H}" fill="url(#f)"/></svg>`);
for (const p of products) {
  const colour = p.colours.find((c) => c.name === p.defaultColour) ?? p.colours[0];
  // Trim the see-through margin, then fit the bike inside the card with room around it.
  const bike = await sharp(path.join(root, 'public', colour.photo.src)).trim().toBuffer();
  const fitted = await sharp(bike).resize({ width: 1040, height: 540, fit: 'inside' }).toBuffer({ resolveWithObject: true });
  const out = path.join(outDir, `${p.slug}.jpg`);
  await sharp(background).composite([{ input: fitted.data, left: Math.round((W - fitted.info.width) / 2), top: Math.round((H - fitted.info.height) / 2) + 10 }])
    .jpeg({ quality: 85, mozjpeg: true }).toFile(out);
  console.log(`${path.relative(root, out)}: ${p.name} in ${colour.photo.shows}`);
}
