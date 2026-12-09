// Every colour photo in products.ts: file present (and its 800px copy), size,
// and where the bike sits in the frame (bounding box of pixels with alpha >= 200,
// lowest solid row = the tyres). Within one model the box should match.
// Usage: node notes/2026-12-08-master-audit/photos.mjs
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { products } from '../../src/data/products.ts';
const pub = path.resolve(import.meta.dirname, '../../public');
for (const p of products) {
  console.log(p.name);
  for (const c of p.colours) {
    if (!c.photo) { console.log(`  ${c.name.padEnd(15)} NO PHOTO`); continue; }
    const file = path.join(pub, c.photo.src);
    if (!existsSync(file)) { console.log(`  ${c.name.padEnd(15)} MISSING ${c.photo.src}`); continue; }
    const small = c.photo.small ? (existsSync(path.join(pub, c.photo.small)) ? 'small ok' : 'SMALL MISSING') : 'no small';
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let x0 = info.width, x1 = -1, y0 = info.height, y1 = -1;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] >= 200) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const sizeOk = info.width === c.photo.width && info.height === c.photo.height ? '' : ` SIZE IN products.ts ${c.photo.width}x${c.photo.height}`;
    console.log(`  ${c.name.padEnd(15)} ${path.basename(c.photo.src).padEnd(42)} ${info.width}x${info.height}${sizeOk}  bike x ${x0}-${x1} (w ${x1 - x0 + 1}, centre ${Math.round((x0 + x1) / 2)})  y ${y0}-${y1}  ${small}${c.photo.shows !== c.name ? '  SHOWS ' + c.photo.shows : ''}`);
  }
}
