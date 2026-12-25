// Animates a sprite with the local Video Studio (port 7870, Wan 2.2 14B image-to-video) and saves the clip.
// node tools/art/video.mjs tools/art/video-ishara.json art/raw/video/ishara [--only name] [--force]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const [manifestPath, outDir, ...flags] = process.argv.slice(2);
const only = flags.includes('--only') ? flags[flags.indexOf('--only') + 1] : '';
const force = flags.includes('--force');
const BASE = 'http://localhost:7870';
const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const j = async (url, init) => { const r = await fetch(url, init); if (!r.ok) throw new Error(`${url} ${r.status} ${await r.text()}`); return r.json(); };
for (const [name, c] of Object.entries(m.clips)) {
  if (only && only !== name) continue;
  const out = path.join(outDir, `${name}.mp4`);
  if (fs.existsSync(out) && !force) { console.log(`skip ${name}`); continue; }
  const png = await sharp(c.start ?? m.start).resize(640, 640, { fit: 'contain', background: m.ground ?? '#e0208c' }).png().toBuffer();
  const t0 = Date.now();
  const { id } = await j(`${BASE}/api/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: m.model ?? 'wan14b', mode: 'i2v', preset: m.preset ?? 'draft', res: '480p', aspect: '1:1', seconds: c.seconds ?? 3, prompt: `${m.lead} ${c.prompt} ${m.tail}`, image: `data:image/png;base64,${png.toString('base64')}`, seed: c.seed ?? m.seed ?? 4242 }) });
  let job;
  for (;;) { await new Promise((r) => setTimeout(r, 4000)); job = await j(`${BASE}/api/jobs/${id}`); if (['done', 'error', 'failed', 'cancelled'].includes(job.status)) break; }
  if (job.status !== 'done') { console.error(`${name}: ${job.status} ${job.error ?? ''} ${(job.log ?? []).slice(-2).join(' | ')}`); continue; }
  const r = await fetch(`${BASE}/files/${id}/${job.video ?? 'video.mp4'}`);
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  console.log(`${name}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
