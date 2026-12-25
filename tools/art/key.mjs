// Sprite cutout from a magenta ground: node tools/art/key.mjs <in.png> <out.webp> [height]
// Clears the magenta connected to the image border, removes the pink fringe, trims and resizes.
import sharp from 'sharp';
const [input, output, size = '384'] = process.argv.slice(2);
const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const ground = (i) => { const r = data[i], g = data[i + 1], b = data[i + 2]; return r > 140 && r - g > 70 && b - g > 15 && r >= b * 0.9; };
const pinkish = (i) => { const r = data[i], g = data[i + 1], b = data[i + 2]; return r > 120 && r - g > 45 && b - g > 8 && r >= b * 0.85; };
const stack = [];
for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
while (stack.length) {
  const p = stack.pop();
  if (data[p * 4 + 3] === 0 || !ground(p * 4)) continue;
  data[p * 4 + 3] = 0;
  const x = p % w;
  if (x > 0) stack.push(p - 1);
  if (x < w - 1) stack.push(p + 1);
  if (p >= w) stack.push(p - w);
  if (p < w * (h - 1)) stack.push(p + w);
}
// pockets of ground enclosed by the figure (between legs, behind strings)
for (let p = 0; p < w * h; p++) { const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2]; if (r > 165 && r - g > 105 && b - g > 40 && r >= b * 0.95) data[i + 3] = 0; }
for (let pass = 0; pass < 3; pass++) { // fringe: pink pixels that touch the cleared ground
  const clear = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    if (data[p * 4 + 3] === 0 || !pinkish(p * 4)) continue;
    if (data[(p - 1) * 4 + 3] === 0 || data[(p + 1) * 4 + 3] === 0 || data[(p - w) * 4 + 3] === 0 || data[(p + w) * 4 + 3] === 0) clear.push(p);
  }
  for (const p of clear) data[p * 4 + 3] = 0;
}
await sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim().resize({ height: Number(size), fit: 'inside' }).webp({ quality: 90 }).toFile(output);
console.log(output);
