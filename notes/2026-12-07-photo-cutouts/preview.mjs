// Puts cut-outs on the page's tan-to-white fade, side by side, to look for
// leftover background. Writes a PNG to the path given.
//   node notes/2026-12-07-photo-cutouts/preview.mjs <out.png> <photo> [photo...]
import sharp from 'sharp';
import path from 'node:path';
const [out, ...files] = process.argv.slice(2);
const dir = path.resolve(import.meta.dirname, '../../public/photos');
const S = 900;
const stops = [[0, '#d4ac8c'], [10, '#d6b49b'], [25, '#dac2b1'], [50, '#e3d9d1'], [75, '#efeceb'], [100, '#ffffff']];
const fade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S * 0.62 | 0}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}%" stop-color="${c}"/>`).join('')}</linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
const tiles = [];
for (const f of files) {
  const bike = await sharp(path.join(dir, f)).resize(S - 40, (S * 0.62 | 0) - 40, { fit: 'inside' }).toBuffer();
  tiles.push(await sharp(fade).composite([{ input: bike, gravity: 'center' }]).png().toBuffer());
}
const H = S * 0.62 | 0;
await sharp({ create: { width: S, height: H * tiles.length, channels: 3, background: '#ffffff' } })
  .composite(tiles.map((input, i) => ({ input, top: i * H, left: 0 }))).png().toFile(out);
console.log('wrote', out);
