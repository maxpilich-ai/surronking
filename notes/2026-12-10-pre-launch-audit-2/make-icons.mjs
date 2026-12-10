// Owner's item 28 (2026-12-10): make public/favicon.ico (16, 32 and 48 px) and
// public/apple-touch-icon.png (180 px, for iPhone home screens) from public/favicon.svg,
// so all three show the same picture. The iPhone icon is square with no rounded corners
// and no transparency: iOS rounds the corners itself and would show see-through parts
// as black.
//
//   node notes/2026-12-10-pre-launch-audit-2/make-icons.mjs <playwright folder>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.join(process.argv[2], 'package.json'))('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const svg = readFileSync(path.join(root, 'public', 'favicon.svg'), 'utf8');
const square = svg.replace(/ rx="\d+"/, ''); // no rounded corners for the iPhone icon

const browser = await chromium.launch();
async function png(source, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  const buffer = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  return buffer;
}

try {
  writeFileSync(path.join(root, 'public', 'apple-touch-icon.png'), await png(square, 180));
  // An .ico file is a small header, one directory entry per size, then the PNG images.
  const sizes = [16, 32, 48];
  const images = [];
  for (const s of sizes) images.push(await png(svg, s));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const entries = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(s, 0); e.writeUInt8(s, 1); // width, height
    e.writeUInt8(0, 2); e.writeUInt8(0, 3); // no palette, reserved
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); // planes, bits per pixel
    e.writeUInt32LE(images[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += images[i].length;
    return e;
  });
  writeFileSync(path.join(root, 'public', 'favicon.ico'), Buffer.concat([header, ...entries, ...images]));
  console.log('wrote public/apple-touch-icon.png and public/favicon.ico (16, 32, 48)');
} finally {
  await browser.close();
}
