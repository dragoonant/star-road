// Turns animation clips into a keyed sprite sheet, a review board and an animated preview page.
// node tools/art/video-sheet.mjs tools/art/video-ishara.json art/raw/video/ishara art/anim/ishara-v2
// Per clip in the manifest: frames (how many to keep), fps (playback), loop (find one clean cycle), from/to (optional source frame range).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
const [manifestPath, rawDir, outDir] = process.argv.slice(2);
const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const CELL = 256, BASE = 236, K = 0.4; // 640px source drawn at 0.4; feet stay where the clip put them
const isGround = (r, g, b) => r > 110 && r - g > 55 && b - g > 20 && b > 60 && r >= b * 0.95;
async function load(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
function key({ data, w, h }) {
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) { const p = stack.pop(), i = p * 4; if (data[i + 3] === 0 || !isGround(data[i], data[i + 1], data[i + 2])) continue; data[i + 3] = 0; const x = p % w; if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (p >= w) stack.push(p - w); if (p < w * (h - 1)) stack.push(p + w); }
  for (let p = 0; p < w * h; p++) { const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2]; if (r > 130 && r - g > 80 && b - g > 45 && r >= b && b > 85) data[i + 3] = 0; } // enclosed pockets
  for (let pass = 0; pass < 2; pass++) { const clear = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const p = y * w + x, i = p * 4; if (data[i + 3] === 0) continue; const r = data[i], g = data[i + 1], b = data[i + 2]; if (!(r > 95 && r - g > 35 && b - g > 12 && b > 50)) continue; if (data[i - 1] === 0 || data[i + 7] === 0 || data[(p - w) * 4 + 3] === 0 || data[(p + w) * 4 + 3] === 0) clear.push(p); } for (const p of clear) data[p * 4 + 3] = 0; }
  return data;
}
const small = async (file) => (await sharp(file).resize(64, 64).greyscale().raw().toBuffer());
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const names = Object.keys(m.clips); const rows = []; const report = [];
for (const name of names) {
  const c = m.clips[name]; const dir = `${rawDir}/${name}`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${rawDir}/${name}.mp4`, `${dir}/%03d.png`]);
  const total = fs.readdirSync(dir).length; const f = (i) => `${dir}/${String(i + 1).padStart(3, '0')}.png`;
  let from = c.from ?? 0, to = c.to ?? total - 1;
  if (c.loop) { // one cycle: the later frame that looks most like the first
    const a = await small(f(from)); let best = 1e9, at = to;
    for (let i = from + (c.minCycle ?? 14); i <= Math.min(total - 1, from + (c.maxCycle ?? 60)); i++) { const d = diff(a, await small(f(i))); if (d < best) { best = d; at = i; } }
    to = at - 1; report.push(`${name}: cycle of ${at - from} source frames (match ${best.toFixed(1)})`);
  }
  const n = Math.min(c.frames ?? 12, to - from + 1); const picks = [];
  for (let k = 0; k < n; k++) picks.push(Math.round(from + (c.loop ? (k * (to - from + 1)) / n : (k * (to - from)) / Math.max(1, n - 1))));
  const cells = [];
  for (const i of picks) {
    const src = await load(f(i)); key(src);
    const s = Math.round(src.w * K);
    const buf = await sharp(src.data, { raw: { width: src.w, height: src.h, channels: 4 } }).resize(s, s).png().toBuffer();
    cells.push(buf);
  }
  rows.push({ name, c, cells, size: Math.round(640 * K) });
  if (!c.loop) report.push(`${name}: ${n} of ${to - from + 1} source frames`);
}
const maxN = Math.max(...rows.map((r) => r.cells.length)); const S = rows[0].size; // S == CELL
const comps = []; const strips = {};
for (let r = 0; r < rows.length; r++) {
  const row = rows[r].cells.map((input, i) => ({ input, left: i * S, top: 0 }));
  rows[r].cells.forEach((input, i) => comps.push({ input, left: i * S, top: r * S }));
  strips[rows[r].name] = (await sharp({ create: { width: rows[r].cells.length * S, height: S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(row).webp({ quality: 88 }).toBuffer()).toString('base64');
}
await sharp({ create: { width: maxN * S, height: rows.length * S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).png().toFile(`${outDir}/sheet.png`);
const LAB = 30;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${maxN * S}" height="${rows.length * (S + LAB)}">${rows.map((r, i) => `<rect x="0" y="${i * (S + LAB)}" width="${maxN * S}" height="${LAB}" fill="#232a66"/><text x="10" y="${i * (S + LAB) + 21}" font-family="Georgia, serif" font-size="18" font-weight="700" fill="#ffe2a8">${r.name} · ${r.cells.length} frames · ${r.c.fps} fps${r.c.loop ? ' · loops' : ''}</text>`).join('')}</svg>`;
await sharp({ create: { width: maxN * S, height: rows.length * (S + LAB), channels: 3, background: '#161b46' } }).composite([{ input: Buffer.from(svg), left: 0, top: 0 }, ...comps.map((c) => ({ ...c, top: Math.floor(c.top / S) * (S + LAB) + LAB }))]).jpeg({ quality: 88 }).toFile(`${outDir}/board.jpg`);
const bg = (await sharp('public/art/bg/road.webp').resize({ width: 900 }).webp({ quality: 70 }).toBuffer()).toString('base64');
const css = rows.map(({ name, c, cells }) => { const N = cells.length, hold = c.loop ? 0 : 0.8, T = N / c.fps + hold; return `.a-${name}{background-image:url(data:image/webp;base64,${strips[name]});animation:k-${name} ${T.toFixed(2)}s steps(1) infinite}@keyframes k-${name}{${cells.map((_, i) => `${((i / c.fps / T) * 100).toFixed(2)}%{background-position:-${i * S}px 0}`).join('')}}`; }).join('\n');
fs.writeFileSync(`${outDir}/preview.html`, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Animation preview</title>
<style>body{margin:0;background:#0b0e26;color:#efe6cf;font:14px/1.3 'Segoe UI',sans-serif;padding:12px}h1{font:700 20px Georgia,serif;color:#ffe2a8;margin:0 0 4px}p{margin:0 0 10px;color:#a9a58f}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}.card{border:1px solid #5560b0;border-radius:10px;overflow:hidden;background:#141942}
.stage{height:250px;background:url(data:image/webp;base64,${bg}) center 80%/cover;display:flex;align-items:flex-end;justify-content:center;overflow:hidden}
.spr{width:${S}px;height:${S}px;flex:none;background-repeat:no-repeat;margin-bottom:-6px;filter:drop-shadow(0 5px 4px rgba(0,0,0,.5))}
.cap{padding:6px 10px;font:700 14px Georgia,serif;color:#ffe2a8;display:flex;justify-content:space-between}.cap span{font:12px 'Segoe UI',sans-serif;color:#a9a58f}
${css}</style><h1>${m.title ?? 'Animation preview'}</h1><p>Each animation plays at its game speed. One-shot animations hold their last frame, then repeat.</p><div class="grid">
${rows.map(({ name, c, cells }) => `<div class="card"><div class="stage"><div class="spr a-${name}"></div></div><div class="cap">${name}<span>${cells.length} frames · ${c.fps} fps</span></div></div>`).join('')}</div>`);
console.log(report.join('\n')); console.log(`${outDir}: sheet.png ${maxN * S}x${rows.length * S}, board.jpg, preview.html`);
