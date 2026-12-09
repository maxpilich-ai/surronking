// The owner's new Light Bee X photos (2026-12-08): four screenshots, 4800x2760,
// on a flat pale lavender background with rounded corners. This cuts each bike
// out, keeps its floor shadow as a soft see-through shadow, and puts all four
// on one 1200x800 (3:2) canvas at the same scale and in the same spot, framed
// like the Light Bee X2 photos. Writes public/photos/lbx-2026-<colour>-v2.webp.
//
//   node notes/2026-12-08-light-bee-x-photos/lbx-photos.mjs [--measure]
//
// Sources are in photos-new/ (the owner's git-ignored drop folder).
import sharp from 'sharp';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const colours = ['white', 'black', 'green', 'purple'];
const BG = [246, 245, 250]; // the screenshots' background, exactly (no noise: measured)
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

// Framing, from the Light Bee X2 photos shown in the 3:2 stage: the bike is
// 73% of the box's width, and its lowest point is 19% of the height from the bottom.
const OUT_W = 1200, OUT_H = 800;
const BIKE_W = Math.round(OUT_W * 0.73);
const BOTTOM = Math.round(OUT_H * (1 - 0.19));

async function cutOut(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const dist = (p) => Math.hypot(data[p * 4] - BG[0], data[p * 4 + 1] - BG[1], data[p * 4 + 2] - BG[2]);
  // Background: the lavender, within 6 (the rounded corners' smoothing is a
  // shade darker), or see-through, in
  // a patch that touches the edge or is at least 30 pixels (seen through the
  // wheels). Strict on purpose: the White bike's pale frame is 37+ away.
  const like = (p) => data[p * 4 + 3] < 255 || dist(p) <= 6;
  const isBg = new Uint8Array(N), seen = new Uint8Array(N);
  for (let s = 0; s < N; s++) {
    if (seen[s] || !like(s)) continue;
    const patch = [s];
    seen[s] = 1;
    let edge = false;
    for (let k = 0; k < patch.length; k++) {
      const p = patch[k], x = p % W, y = (p / W) | 0;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      for (const q of [x + 1 < W ? p + 1 : -1, x > 0 ? p - 1 : -1, y + 1 < H ? p + W : -1, y > 0 ? p - W : -1]) {
        if (q < 0 || seen[q] || !like(q)) continue;
        seen[q] = 1;
        patch.push(q);
      }
    }
    if (edge || patch.length >= 30) for (const p of patch) isBg[p] = 1;
  }
  // The tyres' lowest point: the lowest row with dark, solid pixels.
  let tyreBottom = 0;
  for (let p = 0; p < N; p++) if (!isBg[p] && data[p * 4] + data[p * 4 + 1] + data[p * 4 + 2] < 150) tyreBottom = Math.max(tyreBottom, (p / W) | 0);
  const out = Buffer.alloc(N * 4);
  for (let p = 0; p < N; p++) {
    if (isBg[p]) continue;
    const i = p * 4, y = (p / W) | 0;
    const c = [data[i], data[i + 1], data[i + 2]];
    // Floor shadow: near the tyres' lowest point, a pixel that is the
    // lavender evenly darkened becomes see-through black.
    const k = c.map((v, j) => v / BG[j]);
    if (y > tyreBottom - 60 && Math.min(...k) > 0.45 && Math.max(...k) - Math.min(...k) < 0.04) {
      out[i + 3] = clamp((1 - (k[0] + k[1] + k[2]) / 3) * 255);
      continue;
    }
    // Soft outline: pixels touching the background are part lavender.
    const x = p % W;
    const touches = (x + 1 < W && isBg[p + 1]) || (x > 0 && isBg[p - 1]) || (p + W < N && isBg[p + W]) || (p >= W && isBg[p - W]);
    let a = 1;
    if (touches) a = Math.min(1, dist(p) / 60);
    if (a <= 0.02) continue;
    for (let j = 0; j < 3; j++) out[i + j] = clamp((c[j] - BG[j] * (1 - a)) / a);
    out[i + 3] = clamp(a * 255);
  }
  // The bike's box: solid pixels only (not the shadow).
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let p = 0; p < N; p++) {
    if (out[p * 4 + 3] < 200) continue;
    const x = p % W, y = (p / W) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { out, W, H, box: { x0, x1, y0, y1 }, tyreBottom };
}

const measured = {};
for (const c of colours) {
  const r = await cutOut(path.join(root, 'photos-new', `lbx-2026-${c}-new.png`));
  measured[c] = r;
  const { x0, x1, y0, y1 } = r.box;
  console.log(`${c}: bike box x ${x0}-${x1} (${x1 - x0 + 1} wide), y ${y0}-${y1} (${y1 - y0 + 1} tall), tyres' lowest row ${r.tyreBottom}`);
}
if (process.argv.includes('--measure')) process.exit(0);

// One scale for all four, from their average width (the same bike), so no
// colour is bigger than another. Each is centred, tyres on the same line.
const widths = colours.map((c) => measured[c].box.x1 - measured[c].box.x0 + 1);
const scale = BIKE_W / (widths.reduce((a, b) => a + b) / widths.length);
console.log(`scale ${scale.toFixed(4)} (bike ${BIKE_W} px wide on a ${OUT_W}x${OUT_H} canvas, tyres at row ${BOTTOM})`);
for (const c of colours) {
  const { out, W, H, box, tyreBottom } = measured[c];
  const cx = (box.x0 + box.x1) / 2;
  // The source area that lands on the canvas, in source pixels.
  const left = Math.round(cx - OUT_W / 2 / scale);
  const top = Math.round(tyreBottom - BOTTOM / scale);
  const w = Math.round(OUT_W / scale), h = Math.round(OUT_H / scale);
  // Pad the source with transparency where the canvas reaches past it.
  const padded = await sharp(out, { raw: { width: W, height: H, channels: 4 } })
    .extend({ top: Math.max(0, -top), left: Math.max(0, -left), bottom: Math.max(0, top + h - H), right: Math.max(0, left + w - W), background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw().toBuffer({ resolveWithObject: true });
  const file = path.join(root, 'public', 'photos', `lbx-2026-${c}-v2.webp`);
  await sharp(padded.data, { raw: padded.info })
    .extract({ left: Math.max(0, left), top: Math.max(0, top), width: w, height: h })
    .resize(OUT_W, OUT_H, { fit: 'fill', kernel: 'lanczos3' })
    .webp({ quality: 88, alphaQuality: 100, effort: 6 })
    .toFile(file);
  const meta = await sharp(file).metadata();
  console.log(`  wrote ${path.basename(file)} ${meta.width}x${meta.height}`);
}
