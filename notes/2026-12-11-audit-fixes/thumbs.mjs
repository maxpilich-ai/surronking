// Makes the 400-wide copy ("<name>-400.webp") of every photo products.ts gives a `thumb`
// address, for small pictures such as the Compare table's (about 160 pixels wide on screen;
// a phone at 2x needs about 320). Same settings as the 800-wide copies.
//   node notes/2026-12-11-audit-fixes/thumbs.mjs
import sharp from 'sharp';
import { statSync } from 'node:fs';
import path from 'node:path';
import { products } from '../../src/data/products.ts';

const pub = path.resolve(import.meta.dirname, '../../public');
for (const p of products) {
  for (const c of p.colours) {
    if (!c.photo?.thumb) continue;
    const out = path.join(pub, c.photo.thumb);
    await sharp(path.join(pub, c.photo.src))
      .resize(400, Math.round((400 * c.photo.height) / c.photo.width), { kernel: 'lanczos3' })
      .webp({ quality: 85, alphaQuality: 100, effort: 6 })
      .toFile(out);
    const meta = await sharp(out).metadata();
    console.log(`  ${c.photo.thumb} ${meta.width}x${meta.height}, ${Math.round(statSync(out).size / 1024)} KB`);
  }
}
