// Builds game animation atlases from the generated 8x6 sprite sheets (magenta ground).
// node tools/art/atlas.mjs  -> public/art/anim/<id>.webp + src/data/anim.json + art/anim/roster/board-*.jpg
import fs from 'node:fs';
import sharp from 'sharp';
const RAW = 'art/raw/gemini', OUT = 'public/art/anim';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync('art/anim/roster', { recursive: true });
const IDS = ['ishara', 'dob', 'maelis', 'junia', 'oren', 'kestrel', 'aurelle', 'vesk', 'corvane', 'pell', 'hesper', 'tamsin', 'jackal', 'tortoise', 'moth', 'wisp', 'vhal'];
const ROWS = [['idle', 6, true], ['run', 12, true], ['attack', 12, false], ['cast', 9, false], ['hit', 10, false], ['fall', 8, false]];
const FIRST6 = ['hesper', 'tamsin']; // the second half of these sheets changes pose
const mag = (r, g, b) => r > 150 && b > 150 && g < 110 && r - g > 90 && b - g > 90;
function key(data, w, h) {
  const stack = []; for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) { const p = stack.pop(), i = p * 4; if (data[i + 3] === 0 || !mag(data[i], data[i + 1], data[i + 2])) continue; data[i + 3] = 0; const x = p % w; if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (p >= w) stack.push(p - w); if (p < w * (h - 1)) stack.push(p + w); }
  for (let p = 0; p < w * h; p++) { const i = p * 4; if (mag(data[i], data[i + 1], data[i + 2])) data[i + 3] = 0; }
  // glows painted over the ground keep a bright magenta cast: take the cast out and let them go translucent
  for (let p = 0; p < w * h; p++) { const i = p * 4; if (data[i + 3] === 0) continue; const r = data[i], g = data[i + 1], b = data[i + 2], m = Math.min(r, b) - g; if (m > 70 && r > 165 && b > 165 && Math.abs(r - b) < 50) { const k = Math.min(1, m / 180); data[i] = Math.round(r - m * 0.55 * k); data[i + 2] = Math.max(g, Math.round(b - m * 0.9 * k)); data[i + 3] = Math.round(data[i + 3] * (1 - k * 0.75)); } }
  for (let pass = 0; pass < 2; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x, i = p * 4; if (data[i + 3] === 0) continue;
    if (!(data[i - 1] === 0 || data[i + 7] === 0 || data[(p - w) * 4 + 3] === 0 || data[(p + w) * 4 + 3] === 0)) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2]; const m = Math.min(r, b) - g;
    if (m > 40 && b > g + 30) { const k = Math.min(1, m / 200); data[i] = Math.round(r - m * 0.5 * k); data[i + 2] = Math.max(g, Math.round(b - m * k)); data[i + 3] = Math.round(255 * (1 - k * 0.85)); }
  }
}
async function keyed(file) { const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); key(data, info.width, info.height); return { data, w: info.width, h: info.height }; }
const img = (k) => sharp(k.data, { raw: { width: k.w, height: k.h, channels: 4 } });
async function bbox(buf) { const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true }); let y0 = info.height, y1 = 0, x0 = info.width, x1 = 0; for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 40) { if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x; } return { x0, x1, y0, y1 }; }
const meta = {}; const boards = [];
for (const id of IDS) {
  const a = await keyed(`${RAW}/${id}-sheet-1.png`); const cw = Math.floor(a.w / 8), ch = Math.floor(a.h / 6);
  let sheet = await img(a).png().toBuffer(); const counts = [8, 8, 8, 8, 8, 8];
  const extra = `${RAW}/${id}-sheet-2.png`;
  if (fs.existsSync(extra)) { // a 6x4 sheet: row 0 = run (6 frames), row 2 = idle (6 frames), drawn larger; rescale to this sheet's figure size
    const b = await keyed(extra); const bw = Math.floor(b.w / 6), bh = Math.floor(b.h / 4);
    const cell = (k, x, y, w, h) => img(k).extract({ left: x, top: y, width: w, height: h }).png().toBuffer();
    const ha = await bbox(await cell(a, 0, 0, cw, ch)), hb = await bbox(await cell(b, 0, 2 * bh, bw, bh));
    const s = (ha.y1 - ha.y0) / (hb.y1 - hb.y0); const comps = [];
    const nf = FIRST6.includes(id) ? 6 : 12; // rows 1-2 are the run and rows 3-4 the idle, read in order
    for (const [srcRow, dstRow] of [[2, 0], [0, 1]]) for (let i = 0; i < nf; i++) {
      const c = await cell(b, (i % 6) * bw, (srcRow + Math.floor(i / 6)) * bh, bw, bh); const bb = await bbox(c);
      const piece = await sharp(c).extract({ left: bb.x0, top: bb.y0, width: bb.x1 - bb.x0 + 1, height: bb.y1 - bb.y0 + 1 }).resize({ width: Math.max(1, Math.round((bb.x1 - bb.x0 + 1) * s)) }).png().toBuffer({ resolveWithObject: true });
      const cx = ((bb.x0 + bb.x1) / 2 - bw / 2) * s + cw / 2, foot = dstRow * ch + ha.y1 - (bh - 1 - bb.y1 > bh * 0.2 ? 0 : 0);
      comps.push({ input: piece.data, left: Math.round(Math.max(0, Math.min(cw - piece.info.width, cx - piece.info.width / 2)) + i * cw), top: Math.max(dstRow * ch, foot - piece.info.height + 1 + Math.round((bb.y1 - hb.y1) * s)) });
    }
    const lower = await sharp(sheet).extract({ left: 0, top: 2 * ch, width: a.w, height: a.h - 2 * ch }).png().toBuffer();
    sheet = await sharp({ create: { width: cw * 12, height: a.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: lower, left: 0, top: 2 * ch }, ...comps]).png().toBuffer();
    counts[0] = nf; counts[1] = nf;
  }
  await sharp(sheet).webp({ quality: 86, alphaQuality: 90 }).toFile(`${OUT}/${id}.webp`);
  const fb = await bbox(await sharp(sheet).extract({ left: 0, top: 0, width: cw, height: ch }).png().toBuffer());
  meta[id] = { cell: [cw, ch], fig: { cx: Math.round((fb.x0 + fb.x1) / 2), top: fb.y0, base: fb.y1 }, anims: Object.fromEntries(ROWS.map(([n, fps, loop], r) => [n, { row: r, n: counts[r], fps: counts[r] === 12 ? (n === 'run' ? 16 : 8) : fps, loop }])) };
  boards.push({ id, buf: await sharp(sheet).resize({ width: 1168 }).png().toBuffer() });
  if (process.argv.includes('--strips')) await sharp(sheet).extract({ left: 0, top: 0, width: Math.min(cw * 12, (await sharp(sheet).metadata()).width), height: ch * 2 }).flatten({ background: '#161b46' }).resize({ width: 1500 }).jpeg({ quality: 84 }).toFile('art/anim/roster/strip-' + id + '.jpg');
}
fs.writeFileSync('src/data/anim.json', JSON.stringify(meta, null, 1) + '\n');
for (let part = 0; part * 6 < boards.length; part++) {
  const us = boards.slice(part * 6, part * 6 + 6); const H = 900, LAB = 30; const comps = [];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2336" height="${Math.ceil(us.length / 2) * (H + LAB)}">${us.map((u, i) => `<text x="${(i % 2) * 1168 + 10}" y="${Math.floor(i / 2) * (H + LAB) + 22}" font-family="Georgia, serif" font-size="20" font-weight="700" fill="#ffe2a8">${u.id}: idle, run, attack, cast, hit, defeated</text>`).join('')}</svg>`;
  for (let i = 0; i < us.length; i++) comps.push({ input: await sharp(us[i].buf).resize({ width: 1168, height: H, fit: 'inside' }).png().toBuffer(), left: (i % 2) * 1168, top: Math.floor(i / 2) * (H + LAB) + LAB });
  await sharp({ create: { width: 2336, height: Math.ceil(us.length / 2) * (H + LAB), channels: 3, background: '#161b46' } }).composite([{ input: Buffer.from(svg), left: 0, top: 0 }, ...comps]).jpeg({ quality: 86 }).toFile(`art/anim/roster/board-${part + 1}.jpg`);
}
console.log(IDS.length, 'atlases;', fs.readdirSync(OUT).map((f) => `${f} ${(fs.statSync(`${OUT}/${f}`).size / 1024) | 0}k`).join(', '));
