// Lifts bikes off the backgrounds built into some supplier photos, so every
// bike can stand on the same backdrop (Module 8; owner's request 2026-12-07).
// Writes new transparent WebP files next to the originals; the originals stay.
//
//   node notes/2026-12-07-photo-cutouts/cutout.mjs
//
// 1. Ultra Bee (2 files): the tan fade is a see-through layer of one colour per
//    row, the same across the whole row, solid at the top and clear at the
//    bottom. A bike pixel is solid. Each pixel is "un-blended": the layer's
//    known colour and opacity for that row are taken out, leaving the bike and
//    its soft edges and shadow, with the fade gone.
// 2. Light Bee X Green, Purple and Black (Black added 2026-12-08): a flat pale lavender square with a white
//    floor shadow. Background = lavender, or near-white grey (the floor),
//    either joined to the picture's edge or in a patch of at least 150 pixels
//    (the lavender seen through the wheels). The pixels at the bike's edge get
//    soft transparency by how close they are to lavender.
// The fade's colours are printed so the page backdrop can match them exactly.
import sharp from 'sharp';
import path from 'node:path';

const dir = path.resolve(import.meta.dirname, '../../public/photos');
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

async function load(file) {
  const { data, info } = await sharp(path.join(dir, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, W: info.width, H: info.height };
}
async function save({ data, W, H }, file) {
  await sharp(data, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 88, alphaQuality: 100, effort: 6 }).toFile(path.join(dir, file));
  const meta = await sharp(path.join(dir, file)).metadata();
  console.log(`  wrote ${file} ${meta.width}x${meta.height}`);
}

// ---- 1. The Ultra Bee fade ---------------------------------------------------
async function unfade(src, out) {
  const img = await load(src);
  const { data, W, H } = img;
  // The layer's colour and opacity per row, read from a strip left of the bike.
  const layer = [];
  for (let y = 0; y < H; y++) {
    const samples = [];
    for (let x = 12; x <= 40; x++) samples.push([...data.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)]);
    const med = (k) => samples.map((s) => s[k]).sort((a, b) => a - b)[samples.length >> 1];
    layer.push({ r: med(0), g: med(1), b: med(2), a: med(3) / 255 });
  }
  for (let y = 0; y < H; y++) {
    const L = layer[y];
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const a = data[i + 3] / 255;
      if (a === 0) continue;
      if (L.a <= 0.002 || a <= L.a + 1 / 255) { data[i + 3] = 0; continue; } // only the layer here
      // a = af + ab(1 - af)  =>  af = (a - ab) / (1 - ab)
      const af = (a - L.a) / (1 - L.a);
      // premultiplied: C*a = F*af + B*ab*(1 - af)
      for (const [k, b] of [[0, L.r], [1, L.g], [2, L.b]]) {
        data[i + k] = clamp((data[i + k] * a - b * L.a * (1 - af)) / af);
      }
      data[i + 3] = clamp(af * 255);
    }
  }
  await save(img, out);
  return layer;
}

// ---- 2. The lavender square ----------------------------------------------------
async function unsquare(src, out) {
  const img = await load(src);
  const { data, W, H } = img;
  const at = (x, y) => (y * W + x) * 4;
  // The background colour: the median of the border pixels.
  const border = [];
  for (let x = 0; x < W; x++) border.push(at(x, 0), at(x, H - 1));
  for (let y = 0; y < H; y++) border.push(at(0, y), at(W - 1, y));
  const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [med(0), med(1), med(2)];
  const dist = (i) => Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]);
  const NEAR = 14; // this close to the background, and joined to the edge: background
  const EDGE = 60; // softness for the bike's outline
  const floor = (i) => Math.min(data[i], data[i + 1], data[i + 2]) >= 236 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) <= 10;
  const like = (i) => dist(i) <= NEAR || floor(i);
  // Group background-like pixels into patches; a patch is background if it
  // touches the edge or is big (lavender seen through the wheels).
  const isBg = new Uint8Array(W * H);
  const seen = new Uint8Array(W * H);
  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      if (seen[sy * W + sx] || !like(at(sx, sy))) continue;
      const patch = [];
      let edge = false;
      const stack = [[sx, sy]];
      seen[sy * W + sx] = 1;
      while (stack.length) {
        const [x, y] = stack.pop();
        patch.push(y * W + x);
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[ny * W + nx] || !like(at(nx, ny))) continue;
          seen[ny * W + nx] = 1;
          stack.push([nx, ny]);
        }
      }
      if (edge || patch.length >= 150) for (const p of patch) isBg[p] = 1;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = at(x, y);
      if (isBg[y * W + x]) { data[i + 3] = 0; continue; }
      // Soft outline: only pixels touching the background.
      let touches = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && isBg[ny * W + nx]) touches = true;
      }
      if (!touches) continue;
      const a = Math.min(1, dist(i) / EDGE);
      if (a <= 0.02) { data[i + 3] = 0; continue; }
      for (let k = 0; k < 3; k++) data[i + k] = clamp((data[i + k] - bg[k] * (1 - a)) / a);
      data[i + 3] = clamp(a * 255);
    }
  }
  // Small solid specks touching the picture's edge are marks in the supplier's
  // file (the Black has grey corner marks), not bike: clear them.
  const solid = (p) => data[p * 4 + 3] > 10;
  const done = new Uint8Array(W * H);
  let specks = 0;
  for (let p = 0; p < W * H; p++) {
    const x0 = p % W, y0 = (p / W) | 0;
    if (done[p] || !solid(p) || (x0 && y0 && x0 !== W - 1 && y0 !== H - 1)) continue;
    const patch = [p];
    done[p] = 1;
    for (let k = 0; k < patch.length && patch.length < 100; k++) {
      const x = patch[k] % W, y = (patch[k] / W) | 0;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const q = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || done[q] || !solid(q)) continue;
        done[q] = 1;
        patch.push(q);
      }
    }
    if (patch.length < 100) { for (const q of patch) data[q * 4 + 3] = 0; specks++; }
  }
  console.log(`  background removed: rgb(${bg.join(', ')})${specks ? `; ${specks} edge speck(s) cleared` : ''}`);
  await save(img, out);
}

console.log('Ultra Bee: remove the fade');
const layer = await unfade('ultra-bee-2026-desert-brown.png', 'ultra-bee-2026-desert-brown-cutout.webp');
await unfade('ultra-bee-2026-carbon-black.png', 'ultra-bee-2026-carbon-black-cutout.webp');
console.log('Light Bee X: remove the lavender square');
await unsquare('lbx-2026-green.png', 'lbx-2026-green-cutout.webp');
await unsquare('lbx-2026-purple.png', 'lbx-2026-purple-cutout.webp');
await unsquare('lbx-2026-black.webp', 'lbx-2026-black-cutout.webp');

// The fade as it looks over a white page, top to bottom, for the CSS backdrop.
console.log('The fade over white (percent of picture height: colour):');
const H = layer.length;
for (const pct of [0, 10, 25, 50, 75, 100]) {
  const L = layer[Math.min(H - 1, Math.max(3, Math.round((pct / 100) * (H - 1))))];
  const over = [L.r, L.g, L.b].map((c) => clamp(c * L.a + 255 * (1 - L.a)));
  console.log(`  ${pct}%: #${over.map((c) => c.toString(16).padStart(2, '0')).join('')}  (layer ${Math.round(L.a * 100)}% opaque)`);
}
