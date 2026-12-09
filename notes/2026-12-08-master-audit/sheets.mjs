// Contact sheets from sweep.mjs screenshots: per page and width, the four
// scroll positions on one picture (phone: in a row; computer: 2x2).
// Usage: node notes/2026-12-08-master-audit/sheets.mjs <sweep-folder> <out-folder>
import sharp from 'sharp';
import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const groups = {};
for (const f of readdirSync(dir).filter((f) => /-(390|1440)-\d\.png$/.test(f))) {
  const key = f.replace(/-\d\.png$/, ''); (groups[key] ??= []).push(f);
}
for (const [key, files] of Object.entries(groups)) {
  files.sort();
  const phone = key.endsWith('-390');
  const imgs = await Promise.all(files.map(async (f) => ({ buf: await sharp(path.join(dir, f)).png().toBuffer(), ...(await sharp(path.join(dir, f)).metadata()) })));
  const w = imgs[0].width, h = imgs[0].height, gap = 24;
  const cols = phone ? imgs.length : Math.min(2, imgs.length), rows = Math.ceil(imgs.length / cols);
  const W = cols * w + (cols - 1) * gap, H = rows * h + (rows - 1) * gap;
  const sheet = await sharp({ create: { width: W, height: H, channels: 3, background: '#888' } })
    .composite(imgs.map((im, i) => ({ input: im.buf, left: (i % cols) * (w + gap), top: Math.floor(i / cols) * (h + gap) })))
    .png().toBuffer();
  await sharp(sheet).resize(Math.min(W, 1800)).png().toFile(path.join(out, `${key}.png`));
}
console.log(Object.keys(groups).length, 'sheets');
