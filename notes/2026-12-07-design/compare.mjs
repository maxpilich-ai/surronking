// Before and after side by side, with labels, for the review loop.
// Usage: node notes/2026-12-07-design/compare.mjs <before.png> <after.png> <out.png> [beforeTop beforeHeight [afterTop afterHeight]]
//   optional crops in pixels (the after crop defaults to the before crop).
import sharp from 'sharp';
const [before, after, out, bTop = '0', bHeight, aTop = bTop, aHeight = bHeight] = process.argv.slice(2);
const crop = async (file, top, height) => {
  const m = await sharp(file).metadata();
  const h = Math.max(1, Math.min(height ? Number(height) : m.height, m.height - Number(top)));
  return { buf: await sharp(file).extract({ left: 0, top: Number(top), width: m.width, height: h }).png().toBuffer(), w: m.width, h };
};
const a = await crop(before, bTop, bHeight), b = await crop(after, aTop, aHeight);
const label = 44, gap = 40, W = a.w + b.w + gap, H = Math.max(a.h, b.h) + label;
const text = (x, t) => `<text x="${x}" y="32" font-family="Segoe UI, Arial" font-size="26" font-weight="600" fill="#111">${t}</text>`;
const svg = Buffer.from(`<svg width="${W}" height="${label}" xmlns="http://www.w3.org/2000/svg">${text(0, 'Before')}${text(a.w + gap, 'After')}</svg>`);
const joined = await sharp({ create: { width: W, height: H, channels: 3, background: '#d9d9d9' } })
  .composite([{ input: svg, left: 0, top: 0 }, { input: a.buf, left: 0, top: label }, { input: b.buf, left: a.w + gap, top: label }])
  .png().toBuffer();
await sharp(joined).resize(Math.min(W, 2000)).png().toFile(out);
console.log(out);
