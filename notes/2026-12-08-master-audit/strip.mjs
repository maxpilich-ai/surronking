// Puts parts of screenshots side by side, for showing a change at a glance.
// Usage: node notes/2026-12-08-master-audit/strip.mjs <out.png> <file>:<top>:<height> ...
// (top and height in the screenshot's own pixels; each part is scaled to 600 px wide)
import sharp from 'sharp';
const [out, ...specs] = process.argv.slice(2);
const parts = [];
for (const spec of specs) {
  const m = spec.match(/^(.*):(\d+):(\d+)$/); const [, file, top, height] = m;
  const meta = await sharp(file).metadata();
  const h = Math.min(Number(height), meta.height - Number(top));
  parts.push(await sharp(file).extract({ left: 0, top: Number(top), width: meta.width, height: h }).resize({ width: 600 }).png().toBuffer({ resolveWithObject: true }));
}
const H = Math.max(...parts.map((p) => p.info.height));
await sharp({ create: { width: parts.length * 620, height: H, channels: 3, background: '#888' } })
  .composite(parts.map((p, i) => ({ input: p.data, left: i * 620, top: 0 }))).png().toFile(out);
console.log('wrote', out);
