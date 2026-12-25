// Builds menu art from the raw candidates: portraits (2:3) and item icons (1:1).
// node tools/art/cards.mjs            writes public/art/portraits and public/art/items
// node tools/art/cards.mjs --sheets   also writes contact sheets of every candidate to art/raw/portraits
import fs from 'node:fs';
import sharp from 'sharp';
const RAW = 'art/raw/portraits';
const manifest = JSON.parse(fs.readFileSync('tools/art/portraits.json', 'utf8'));
const picks = JSON.parse(fs.readFileSync('tools/art/portrait-picks.json', 'utf8')); // id -> candidate number, default 1
fs.mkdirSync('public/art/portraits', { recursive: true }); fs.mkdirSync('public/art/items', { recursive: true });
let n = 0;
for (const a of manifest.assets) {
  const src = `${RAW}/${a.id}-${picks[a.id] ?? 1}.png`;
  if (!fs.existsSync(src)) { console.log(`missing ${a.id}`); continue; }
  if (a.id.startsWith('p-')) await sharp(src).resize(512, 768, { fit: 'cover', position: 'top' }).webp({ quality: 86 }).toFile(`public/art/portraits/${a.id.slice(2)}.webp`);
  else await sharp(src).resize(256, 256, { fit: 'cover' }).webp({ quality: 86 }).toFile(`public/art/items/${a.id.replace(/^k-/, '')}.webp`);
  n++;
}
console.log(`${n} of ${manifest.assets.length} built`);
if (process.argv.includes('--sheets')) {
  const groups = { portraits: manifest.assets.filter((a) => a.id.startsWith('p-')), items: manifest.assets.filter((a) => !a.id.startsWith('p-')) };
  for (const [name, list] of Object.entries(groups)) {
    const w = name === 'portraits' ? 250 : 200, h = name === 'portraits' ? 375 : 200, cols = name === 'portraits' ? 8 : 12, comps = [];
    let i = 0;
    for (const a of list) for (const k of [1, 2]) { const f = `${RAW}/${a.id}-${k}.png`; if (fs.existsSync(f)) comps.push({ input: await sharp(f).resize(w, h, { fit: 'cover', position: 'top' }).toBuffer(), left: (i % cols) * w, top: Math.floor(i / cols) * h }); i++; }
    await sharp({ create: { width: cols * w, height: Math.ceil(i / cols) * h, channels: 3, background: '#000' } }).composite(comps).jpeg({ quality: 82 }).toFile(`${RAW}/sheet-${name}.jpg`);
  }
}
