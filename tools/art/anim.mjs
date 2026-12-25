// Generates animation frames for one character by image edit from its reference sprite (Flux Studio, port 7880).
// node tools/art/anim.mjs tools/art/anim-ishara.json art/raw/anim/ishara [--force] [--only anim[:frame]]
import fs from 'node:fs';
import path from 'node:path';
const [manifestPath, outDir, ...flags] = process.argv.slice(2);
const force = flags.includes('--force');
const only = flags.includes('--only') ? flags[flags.indexOf('--only') + 1] : '';
const BASE = 'http://localhost:7880';
const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const j = async (url, init) => { const r = await fetch(url, init); if (!r.ok) throw new Error(`${url} ${r.status} ${await r.text()}`); return r.json(); };
const post = (url, body) => j(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const ref = `data:image/png;base64,${fs.readFileSync(m.reference).toString('base64')}`;
await post(`${BASE}/api/settings`, { freeAfter: false });
const t0 = Date.now(); let n = 0;
for (const [name, a] of Object.entries(m.anims)) for (let i = 0; i < a.frames.length; i++) {
  const key = `${name}:${i + 1}`;
  if (only && only !== name && only !== key) continue;
  const file = path.join(outDir, `${name}-${i + 1}.png`);
  if (fs.existsSync(file) && !force) continue;
  const { id } = await post(`${BASE}/api/jobs`, { model: 'klein', mode: 'edit', images: [ref], prompt: `${m.lead} ${a.frames[i]}`, aspect: '1:1', megapixels: 1, batch: 1, seed: (m.seed ?? 8100) + n });
  let job;
  for (;;) { await new Promise((r) => setTimeout(r, 1500)); job = await j(`${BASE}/api/jobs/${id}`); if (['done', 'error', 'failed', 'cancelled'].includes(job.status)) break; }
  if (job.status !== 'done') { console.error(`${key}: ${job.status} ${job.error ?? ''}`); continue; }
  const r = await fetch(`${BASE}/files/${id}/${job.images[0]}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); n++;
}
await post(`${BASE}/api/settings`, { freeAfter: true });
console.log(`${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
