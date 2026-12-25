// Labelled contact sheets, one per asset: node tools/art/sheet.mjs art/raw/samples art/samples [cellWidth]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const [inDir, outDir, cw = '480'] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const groups = {};
for (const f of fs.readdirSync(inDir).filter((x) => x.endsWith('.png')).sort()) {
  const m = f.match(/^(.*)-(\d+)\.png$/);
  if (m) (groups[m[1]] ??= []).push(f);
}
for (const [id, files] of Object.entries(groups)) {
  const meta = await sharp(path.join(inDir, files[0])).metadata();
  const w = Number(cw), h = Math.round((w * meta.height) / meta.width), label = 34;
  const cols = meta.width > meta.height ? 2 : files.length;
  const rows = Math.ceil(files.length / cols);
  const composites = [];
  for (let i = 0; i < files.length; i++) {
    const x = (i % cols) * w, y = Math.floor(i / cols) * (h + label);
    composites.push({ input: await sharp(path.join(inDir, files[i])).resize(w, h).toBuffer(), left: x, top: y + label });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${label}"><rect width="100%" height="100%" fill="#14172e"/><text x="10" y="23" font-family="Arial" font-size="18" fill="#efe6cf">${id} ${i + 1}</text></svg>`;
    composites.push({ input: Buffer.from(svg), left: x, top: y });
  }
  const out = path.join(outDir, `sheet-${id}.jpg`);
  await sharp({ create: { width: cols * w, height: rows * (h + label), channels: 3, background: '#14172e' } }).composite(composites).jpeg({ quality: 88 }).toFile(out);
  console.log(out);
}
