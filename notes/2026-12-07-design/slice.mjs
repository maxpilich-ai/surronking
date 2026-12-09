// slice.mjs <dir>: phone shots -> pairs of screens side by side; computer shots -> 1800px pieces
import sharp from 'sharp'; import path from 'node:path'; import { readdirSync } from 'node:fs';
const dir = process.argv[2];
for (const f of readdirSync(dir).filter((f) => /-(390|1440)\.png$/.test(f))) {
  const file = path.join(dir, f); const { width: w, height: h } = await sharp(file).metadata();
  const phone = f.endsWith('-390.png'); const step = phone ? 1688 : 1800; let n = 0;
  for (let y = 0; y < h; y += phone ? step * 2 : step) {
    n++;
    const piece = (top) => sharp(file).extract({ left: 0, top, width: w, height: Math.min(step, h - top) }).png().toBuffer();
    const parts = [{ input: await piece(y), left: 0, top: 0 }];
    if (phone && y + step < h) parts.push({ input: await piece(y + step), left: w + 40, top: 0 });
    const W = phone ? w * 2 + 40 : w;
    const img = await sharp({ create: { width: W, height: step, channels: 3, background: '#fff' } }).composite(parts).png().toBuffer();
    await sharp(img).resize(Math.round(W / (phone ? 2 : 1.25))).toFile(file.replace('.png', `-part${n}.png`));
  }
  console.log(f, h, n);
}
