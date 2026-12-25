// Builds a sprite sheet and an animated preview page from generated frames.
// node tools/art/anim-sheet.mjs tools/art/anim-ishara.json art/raw/anim/ishara art/anim/ishara
import fs from 'node:fs';
import sharp from 'sharp';
const [manifestPath, rawDir, outDir] = process.argv.slice(2);
const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const CELL = 320, BASE = 290, SCALE = 0.36; // every frame is drawn at the same scale, feet on one baseline
const ground = (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; return r > 140 && r - g > 70 && b - g > 15 && r >= b * 0.9; };
async function cut(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info; const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) { const p = stack.pop(); if (data[p * 4 + 3] === 0 || !ground(data, p * 4)) continue; data[p * 4 + 3] = 0; const x = p % w; if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (p >= w) stack.push(p - w); if (p < w * (h - 1)) stack.push(p + w); }
  for (let p = 0; p < w * h; p++) { const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2]; if (r > 165 && r - g > 105 && b - g > 40 && r >= b * 0.95) data[i + 3] = 0; }
  for (let pass = 0; pass < 3; pass++) { const clear = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const p = y * w + x, i = p * 4; if (data[i + 3] === 0) continue; const r = data[i], g = data[i + 1], b = data[i + 2]; if (!(r > 120 && r - g > 45 && b - g > 8 && r >= b * 0.85)) continue; if (data[i - 1] === 0 || data[i + 7] === 0 || data[(p - w) * 4 + 3] === 0 || data[(p + w) * 4 + 3] === 0) clear.push(p); } for (const p of clear) data[p * 4 + 3] = 0; }
  let x0 = w, x1 = 0, y1 = 0, y0 = h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y > y1) y1 = y; if (y < y0) y0 = y; }
  const k = (SCALE * 1024) / w; // sources differ in size; normalise to a 1024-wide source
  const img = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).resize({ width: Math.max(1, Math.round((x1 - x0 + 1) * k)) }).png().toBuffer({ resolveWithObject: true });
  return { buf: img.data, w: img.info.width, h: img.info.height, cx: ((x0 + x1) / 2 - w / 2) * k };
}
const names = Object.keys(m.anims); const maxN = Math.max(...names.map((n) => m.anims[n].frames.length));
const comps = []; const strips = {};
for (let r = 0; r < names.length; r++) {
  const a = m.anims[names[r]]; const row = [];
  for (let i = 0; i < a.frames.length; i++) {
    const f = await cut(`${rawDir}/${names[r]}-${i + 1}.png`);
    const left = Math.round(Math.max(0, Math.min(CELL - f.w, CELL / 2 + f.cx - f.w / 2))), top = Math.max(0, BASE - f.h);
    const piece = f.h > BASE ? await sharp(f.buf).resize({ height: BASE }).png().toBuffer() : f.buf;
    comps.push({ input: piece, left: i * CELL + left, top: r * CELL + top }); row.push({ input: piece, left: i * CELL + left, top });
  }
  strips[names[r]] = (await sharp({ create: { width: a.frames.length * CELL, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(row).webp({ quality: 90 }).toBuffer()).toString('base64');
}
await sharp({ create: { width: maxN * CELL, height: names.length * CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).png().toFile(`${outDir}/sheet.png`);
// a labelled board on a dark ground, for review
const label = (t, x, y) => `<text x="${x}" y="${y}" font-family="Georgia, serif" font-size="22" font-weight="700" fill="#ffe2a8">${t}</text>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${maxN * CELL}" height="${names.length * CELL}">${names.map((n, r) => `<line x1="0" x2="${maxN * CELL}" y1="${r * CELL + BASE}" y2="${r * CELL + BASE}" stroke="#3c4587" stroke-width="1"/>` + label(`${n} · ${m.anims[n].frames.length} frames · ${m.anims[n].fps} fps${m.anims[n].loop ? ' · loops' : ''}`, 10, r * CELL + 26)).join('')}</svg>`;
await sharp({ create: { width: maxN * CELL, height: names.length * CELL, channels: 3, background: '#161b46' } }).composite([{ input: Buffer.from(svg) }, ...comps]).jpeg({ quality: 90 }).toFile(`${outDir}/board.jpg`);
const bg = fs.existsSync('public/art/bg/road.webp') ? (await sharp('public/art/bg/road.webp').resize({ width: 900 }).webp({ quality: 70 }).toBuffer()).toString('base64') : '';
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Animation preview</title>
<style>body{margin:0;background:#0b0e26;color:#efe6cf;font:14px/1.3 'Segoe UI',sans-serif;padding:12px}h1{font:700 20px Georgia,serif;color:#ffe2a8;margin:0 0 4px}p{margin:0 0 10px;color:#a9a58f}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}.card{border:1px solid #5560b0;border-radius:10px;overflow:hidden;background:#141942}
.stage{height:230px;background:url(data:image/webp;base64,${bg}) center 78%/cover;display:flex;align-items:flex-end;justify-content:center}
.spr{width:${CELL}px;height:${CELL}px;background-repeat:no-repeat;transform:scale(.72);transform-origin:center bottom;margin-bottom:-14px;filter:drop-shadow(0 6px 4px rgba(0,0,0,.5))}
.cap{padding:6px 10px;font:700 14px Georgia,serif;color:#ffe2a8;display:flex;justify-content:space-between}.cap span{font:12px 'Segoe UI',sans-serif;color:#a9a58f}
${names.map((n) => { const a = m.anims[n], N = a.frames.length; return `.a-${n}{background-image:url(data:image/webp;base64,${strips[n]});animation:k-${n} ${(a.loop ? N / a.fps : N / a.fps + 0.9).toFixed(2)}s steps(1) infinite}@keyframes k-${n}{${a.frames.map((_, i) => `${((i / (a.loop ? N : N + 0.9 * a.fps)) * 100).toFixed(2)}%{background-position:-${i * CELL}px 0}`).join('')}}`; }).join('\n')}
</style><h1>${m.title ?? 'Animation preview'}</h1><p>Each animation plays at its game speed. One-shot animations hold their last frame, then repeat.</p><div class="grid">
${names.map((n) => `<div class="card"><div class="stage"><div class="spr a-${n}"></div></div><div class="cap">${n}<span>${m.anims[n].frames.length} frames · ${m.anims[n].fps} fps</span></div></div>`).join('')}</div>`;
fs.writeFileSync(`${outDir}/preview.html`, html);
console.log(`${outDir}/sheet.png, board.jpg, preview.html`);
