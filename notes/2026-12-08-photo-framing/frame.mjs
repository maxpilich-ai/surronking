// Frames cut-out bike photos the same way as the Light Bee X photos
// (notes/2026-12-08-light-bee-x-photos/): a 1200x800 (3:2) canvas, the bike
// 876 px wide (73%), centred, the tyres' lowest point on row 648 (19% from the
// bottom). One scale per model, from the average width of its colours, so
// switching colours never zooms. Writes public/photos/<name>-v2.webp.
//
//   node notes/2026-12-08-photo-framing/frame.mjs
//
// Sources must already be cut out (see-through background).
import sharp from 'sharp';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const OUT_W = 1200, OUT_H = 800, BIKE_W = 876, BOTTOM = 648;

const models = {
  'Light Bee X2 (owner originals in photos-new/)': ['glacier-white', 'desert-brown', 'midnight-black', 'spruce-green'].map((c) => ({
    src: path.join(root, 'photos-new', `light-bee-x2-${c}.png`),
    out: `light-bee-x2-${c}-v2.webp`,
  })),
  'Ultra Bee X HP (cut-outs from notes/2026-12-07-photo-cutouts/)': ['desert-brown', 'carbon-black'].map((c) => ({
    src: path.join(root, 'public', 'photos', `ultra-bee-2026-${c}-cutout.webp`),
    out: `ultra-bee-2026-${c}-v2.webp`,
  })),
};

/** The bike's box (solid pixels only, not the soft shadow) and its tyres' lowest row (dark, solid pixels). */
async function measure(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  let x0 = W, x1 = 0, tyreBottom = 0;
  for (let p = 0; p < W * H; p++) {
    if (data[p * 4 + 3] < 200) continue;
    const x = p % W, y = (p / W) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (data[p * 4] + data[p * 4 + 1] + data[p * 4 + 2] < 150 && y > tyreBottom) tyreBottom = y;
  }
  return { data, W, H, x0, x1, tyreBottom };
}

for (const [model, items] of Object.entries(models)) {
  const measured = [];
  for (const item of items) measured.push({ ...item, ...(await measure(item.src)) });
  const avg = measured.reduce((sum, m) => sum + (m.x1 - m.x0 + 1), 0) / measured.length;
  const scale = BIKE_W / avg;
  console.log(`${model}: bike ${avg.toFixed(0)} px wide in the source, scale ${scale.toFixed(3)}${scale > 1 ? ' (enlarged)' : ''}`);
  for (const m of measured) {
    const left = Math.round((m.x0 + m.x1) / 2 - OUT_W / 2 / scale);
    const top = Math.round(m.tyreBottom - BOTTOM / scale);
    const w = Math.round(OUT_W / scale), h = Math.round(OUT_H / scale);
    const padded = await sharp(m.data, { raw: { width: m.W, height: m.H, channels: 4 } })
      .extend({ top: Math.max(0, -top), left: Math.max(0, -left), bottom: Math.max(0, top + h - m.H), right: Math.max(0, left + w - m.W), background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .raw().toBuffer({ resolveWithObject: true });
    const file = path.join(root, 'public', 'photos', m.out);
    await sharp(padded.data, { raw: padded.info })
      .extract({ left: Math.max(0, left), top: Math.max(0, top), width: w, height: h })
      .resize(OUT_W, OUT_H, { fit: 'fill', kernel: 'lanczos3' })
      .webp({ quality: 88, alphaQuality: 100, effort: 6 })
      .toFile(file);
    console.log(`  wrote ${m.out}`);
  }
}
