// Approval board: node tools/art/board.mjs <out.jpg> <cellWidth> <cols> "<label>=<file>" ...
import sharp from 'sharp';
const [out, cw, colsArg, ...items] = process.argv.slice(2);
const w = Number(cw), cols = Number(colsArg), label = 40;
const cells = [];
for (const it of items) {
  const [text, file] = it.split('=');
  const meta = await sharp(file).metadata();
  const h = Math.round((w * meta.height) / meta.width);
  cells.push({ text, h, buf: await sharp(file).resize(w, h).toBuffer() });
}
const rowH = [];
cells.forEach((c, i) => { const r = Math.floor(i / cols); rowH[r] = Math.max(rowH[r] ?? 0, c.h + label); });
const composites = [];
cells.forEach((c, i) => {
  const r = Math.floor(i / cols), x = (i % cols) * w, y = rowH.slice(0, r).reduce((a, b) => a + b, 0);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${label}"><rect width="100%" height="100%" fill="#14172e"/><text x="12" y="27" font-family="Arial" font-size="21" fill="#efe6cf">${c.text}</text></svg>`;
  composites.push({ input: Buffer.from(svg), left: x, top: y }, { input: c.buf, left: x, top: y + label });
});
await sharp({ create: { width: cols * w, height: rowH.reduce((a, b) => a + b, 0), channels: 3, background: '#14172e' } }).composite(composites).jpeg({ quality: 90 }).toFile(out);
console.log(out);
