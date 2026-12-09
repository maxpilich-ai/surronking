// Checks every photo products.ts uses for a built-in background: a photo
// that sits cleanly on the page backdrop has see-through edges.
//   node notes/2026-12-07-photo-cutouts/audit.mjs
import sharp from 'sharp';
import path from 'node:path';
import { products } from '../../src/data/products.ts';

const dir = path.resolve(import.meta.dirname, '../../public');
let problems = 0;
for (const p of products) {
  for (const c of p.colours) {
    if (!c.photo) { console.log(`  ${p.slug} ${c.name}: no photo (placeholder)`); continue; }
    const { data, info } = await sharp(path.join(dir, c.photo.src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height;
    let edge = 0, solid = 0;
    const check = (x, y) => { edge++; if (data[(y * W + x) * 4 + 3] > 10) solid++; };
    for (let x = 0; x < W; x++) { check(x, 0); check(x, H - 1); }
    for (let y = 0; y < H; y++) { check(0, y); check(W - 1, y); }
    const pct = (100 * solid) / edge;
    const ok = pct < 5;
    if (!ok) problems++;
    console.log(`  ${ok ? 'ok     ' : 'PROBLEM'} ${p.slug} ${c.name}: ${c.photo.src}, ${pct.toFixed(1)}% of the edge is solid`);
  }
}
console.log(problems ? `${problems} photo(s) with a built-in background.` : 'Every photo has see-through edges.');
