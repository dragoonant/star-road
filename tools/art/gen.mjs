// Generates every asset in a manifest through the local Flux Studio (port 7880), one job at a time.
// node tools/art/gen.mjs tools/art/samples.json art/raw/samples [--force] [--limit N] [--dry-run]
import fs from 'node:fs';
import path from 'node:path';

const [manifestPath, outDir, ...flags] = process.argv.slice(2);
const force = flags.includes('--force');
const dry = flags.includes('--dry-run');
const limit = flags.includes('--limit') ? Number(flags[flags.indexOf('--limit') + 1]) : Infinity;
const BASE = 'http://localhost:7880';
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const j = async (url, init) => { const r = await fetch(url, init); if (!r.ok) throw new Error(`${url} ${r.status} ${await r.text()}`); return r.json(); };
const post = (url, body) => j(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

if (!dry) await post(`${BASE}/api/settings`, { freeAfter: false });
let n = 0;
for (const a of manifest.assets) {
  if (n >= limit) break;
  const batch = a.batch ?? 4;
  const done = fs.existsSync(path.join(outDir, `${a.id}-${batch}.png`));
  if (done && !force) { console.log(`skip ${a.id} (exists)`); continue; }
  const prompt = a.useStyle ? `${manifest[a.style ?? 'style']}, ${a.prompt}` : a.prompt;
  if (dry) { console.log(`${a.id}: ${prompt}\n`); continue; }
  n++;
  // never share the GPU: wait while another generator on this machine is working
  // the first job needs two quiet minutes (a pipeline has short gaps between its stages); later jobs need ten quiet seconds
  const need = n === 1 ? 12 : 2;
  for (let clear = 0, waited = 0; clear < need; waited += 10) { if (waited > 10 * 3600) { console.error('gave up: the GPU stayed busy for ten hours'); process.exit(2); } const st = await j(`${BASE}/api/status`).catch(() => null); clear = st && st.busyWith.length === 0 && st.gpu.util < 30 ? clear + 1 : 0; if (clear < need) await new Promise((r) => setTimeout(r, 10000)); }
  const t0 = Date.now();
  const { id } = await post(`${BASE}/api/jobs`, { model: 'klein', prompt, aspect: a.aspect, megapixels: 1, batch, seed: a.seed });
  let job;
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    job = await j(`${BASE}/api/jobs/${id}`);
    if (job.status === 'done' || job.status === 'error' || job.status === 'failed' || job.status === 'cancelled') break;
  }
  if (job.status !== 'done') { console.error(`${a.id}: ${job.status} ${job.error ?? ''}`); continue; }
  for (let i = 0; i < job.images.length; i++) {
    const r = await fetch(`${BASE}/files/${id}/${job.images[i]}`);
    fs.writeFileSync(path.join(outDir, `${a.id}-${i + 1}.png`), Buffer.from(await r.arrayBuffer()));
  }
  console.log(`${a.id}: ${job.images.length} images in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
if (!dry) await post(`${BASE}/api/settings`, { freeAfter: true });
