// Cuts a grid sprite sheet on a magenta ground into keyed frames, a clean sheet, a board and an animated preview.
// node tools/art/grid-sheet.mjs <sheet.png> <outDir> <cols> <rows> name:fps[:loop][:frames] ...
import fs from 'node:fs';
import sharp from 'sharp';
const [src, outDir, colsS, rowsS, ...specs] = process.argv.slice(2);
const cols = +colsS, rows = +rowsS;
fs.mkdirSync(outDir, { recursive: true });
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const mag = (r, g, b) => r > 150 && b > 150 && g < 110 && r - g > 90 && b - g > 90;
// border flood, then every strict-magenta pixel, then soften the fringe by removing the magenta cast from edge pixels
const stack = []; for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
while (stack.length) { const p = stack.pop(), i = p * 4; if (data[i + 3] === 0 || !mag(data[i], data[i + 1], data[i + 2])) continue; data[i + 3] = 0; const x = p % w; if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (p >= w) stack.push(p - w); if (p < w * (h - 1)) stack.push(p + w); }
for (let p = 0; p < w * h; p++) { const i = p * 4; if (mag(data[i], data[i + 1], data[i + 2])) data[i + 3] = 0; }
for (let pass = 0; pass < 2; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
  const p = y * w + x, i = p * 4; if (data[i + 3] === 0) continue;
  if (!(data[i - 1] === 0 || data[i + 7] === 0 || data[(p - w) * 4 + 3] === 0 || data[(p + w) * 4 + 3] === 0)) continue;
  const r = data[i], g = data[i + 1], b = data[i + 2]; const m = Math.min(r, b) - g; // how magenta the pixel is
  if (m > 40 && b > g + 30) { const k = Math.min(1, m / 200); data[i] = Math.round(r - m * 0.5 * k); data[i + 2] = Math.max(g, Math.round(b - m * k)); data[i + 3] = Math.round(255 * (1 - k * 0.85)); }
}
const keyed = sharp(data, { raw: { width: w, height: h, channels: 4 } });
await keyed.clone().png().toFile(`${outDir}/sheet.png`);
const cw = Math.floor(w / cols), ch = Math.floor(h / rows);
const anims = specs.map((s, r) => { const [name, fps, loop, n] = s.split(':'); return { name, fps: +fps, loop: loop === 'loop', n: +(n || cols), r }; });
const strips = {};
for (const a of anims) strips[a.name] = (await sharp(await keyed.clone().extract({ left: 0, top: a.r * ch, width: cw * a.n, height: ch }).png().toBuffer()).webp({ quality: 92 }).toBuffer()).toString('base64');
const LAB = 34, sheetBuf = await keyed.clone().png().toBuffer(); const parts = [];
for (const a of anims) parts.push({ input: await sharp(sheetBuf).extract({ left: 0, top: a.r * ch, width: w, height: ch }).png().toBuffer(), left: 0, top: a.r * (ch + LAB) + LAB });
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${rows * (ch + LAB)}">${anims.map((a) => `<rect x="0" y="${a.r * (ch + LAB)}" width="${w}" height="${LAB}" fill="#232a66"/><text x="12" y="${a.r * (ch + LAB) + 24}" font-family="Georgia, serif" font-size="22" font-weight="700" fill="#ffe2a8">${a.name} · ${a.n} frames · ${a.fps} fps${a.loop ? ' · loops' : ''}</text>`).join('')}</svg>`;
await sharp({ create: { width: w, height: rows * (ch + LAB), channels: 3, background: '#161b46' } }).composite([{ input: Buffer.from(svg), left: 0, top: 0 }, ...parts]).jpeg({ quality: 88 }).toFile(`${outDir}/board.jpg`);
const bg = (await sharp('public/art/bg/road.webp').resize({ width: 1000 }).webp({ quality: 72 }).toBuffer()).toString('base64');
const css = anims.map((a) => { const hold = a.loop ? 0 : 0.7, T = a.n / a.fps + hold; return `.a-${a.name}{background-image:url(data:image/webp;base64,${strips[a.name]});animation:k-${a.name} ${T.toFixed(2)}s steps(1) infinite}@keyframes k-${a.name}{${Array.from({ length: a.n }, (_, i) => `${((i / a.fps / T) * 100).toFixed(2)}%{background-position:-${i * cw}px 0}`).join('')}}`; }).join('\n');
fs.writeFileSync(`${outDir}/preview.html`, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Animation preview</title>
<style>body{margin:0;background:#0b0e26;color:#efe6cf;font:14px/1.3 'Segoe UI',sans-serif;padding:12px}h1{font:700 20px Georgia,serif;color:#ffe2a8;margin:0 0 4px}p{margin:0 0 10px;color:#a9a58f}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:10px}.card{border:1px solid #5560b0;border-radius:10px;overflow:hidden;background:#141942}
.stage{height:${ch + 20}px;background:url(data:image/webp;base64,${bg}) center 82%/cover;display:flex;align-items:flex-end;justify-content:center;overflow:hidden}
.spr{width:${cw}px;height:${ch}px;flex:none;background-repeat:no-repeat;margin-bottom:6px;filter:drop-shadow(0 5px 4px rgba(0,0,0,.45))}
.cap{padding:6px 10px;font:700 14px Georgia,serif;color:#ffe2a8;display:flex;justify-content:space-between}.cap span{font:12px 'Segoe UI',sans-serif;color:#a9a58f}
${css}</style><h1>Ishara Venn: animation draft 3</h1><p>Each animation plays at its game speed. One-shot animations hold their last frame, then repeat.</p><div class="grid">
${anims.map((a) => `<div class="card"><div class="stage"><div class="spr a-${a.name}"></div></div><div class="cap">${a.name}<span>${a.n} frames · ${a.fps} fps</span></div></div>`).join('')}</div>`);
console.log(`${outDir}: cell ${cw}x${ch}`);
