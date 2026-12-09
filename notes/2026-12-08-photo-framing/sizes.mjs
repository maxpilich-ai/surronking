// Makes the 800-wide copy of every photo products.ts gives a `small` address,
// for phones (a 390-wide phone screen at 2x needs about 800 pixels).
//   node notes/2026-12-08-photo-framing/sizes.mjs
import sharp from 'sharp';
import { statSync } from 'node:fs';
import path from 'node:path';
import { products } from '../../src/data/products.ts';

const pub = path.resolve(import.meta.dirname, '../../public');
for (const p of products) {
  for (const c of p.colours) {
    if (!c.photo?.small) continue;
    const out = path.join(pub, c.photo.small);
    await sharp(path.join(pub, c.photo.src))
      .resize(800, Math.round((800 * c.photo.height) / c.photo.width), { kernel: 'lanczos3' })
      .webp({ quality: 88, alphaQuality: 100, effort: 6 })
      .toFile(out);
    const meta = await sharp(out).metadata();
    console.log(`  ${c.photo.small} ${meta.width}x${meta.height}, ${Math.round(statSync(out).size / 1024)} KB`);
  }
}
