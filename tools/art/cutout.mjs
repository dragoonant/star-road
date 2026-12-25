// Stand-in sprite cutout: node tools/art/cutout.mjs <in.png> <out.webp> [size] [flip]
// Clears the near-white background connected to the image border, trims, and resizes.
import sharp from 'sharp';
const [input, output, size = '384', flip = ''] = process.argv.slice(2);
const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const light = (i) => { const r = data[i], g = data[i + 1], b = data[i + 2]; return Math.min(r, g, b) > 176 && Math.max(r, g, b) - Math.min(r, g, b) < 14; }; // white ground and its grey shadow
const seen = new Uint8Array(w * h);
const stack = [];
for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
while (stack.length) {
  const p = stack.pop();
  if (seen[p] || !light(p * 4)) continue;
  seen[p] = 1; data[p * 4 + 3] = 0;
  const x = p % w;
  if (x > 0) stack.push(p - 1);
  if (x < w - 1) stack.push(p + 1);
  if (p >= w) stack.push(p - w);
  if (p < w * (h - 1)) stack.push(p + w);
}
let img = sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim();
if (flip) img = img.flop();
await img.resize({ height: Number(size), fit: 'inside' }).webp({ quality: 88 }).toFile(output);
console.log(output);
