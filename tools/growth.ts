// Growth sim (spec 20-collection, MINV): a bot walks whole journeys - battles, rewards, draws, builds - and reports
// how hard each chapter is and how the economy flows. npm run growth -- --journeys 20 [--seed 1] [--maxBattles 120]
import { advance, botCommands, content, createBattle, tn } from '../src/engine/index';
import type { State } from '../src/engine/index';
import * as M from '../src/meta/index';
import type { Profile } from '../src/meta/index';

const args = process.argv.slice(2);
const arg = (k: string, d: number): number => (args.includes(`--${k}`) ? Number(args[args.indexOf(`--${k}`) + 1]) : d);
const journeys = arg('journeys', 10), seed0 = arg('seed', 1), maxBattles = arg('maxBattles', 120);
const C = M.metaContent;

function fight(p: Profile, nodeId: string, seed: number): State {
  const r = M.buildSetup(C, p, nodeId, seed); if (!r.ok) throw new Error(r.reason);
  let s = createBattle(r.setup);
  const every = Math.round((tn(s, 'ai.decisionIntervalSec') * 1000) / tn(s, 'time.tickMs'));
  while (!s.over) s = advance(s, s.tick % every === 0 ? botCommands(s, s.controlled, { zenith: 'chain', skills: 'onCooldown', heal: true, cancel: true, target: 'followPlayer' }) : []).state;
  return s;
}
function prepare(p: Profile, nodeId: string, stats: { draws: number; ssr: number }): Profile {
  while (p.stardust >= tn0('gaz.costTen')) { const r = M.draw(C, p, C.road.banners[stats.draws % 3 < 3 ? 0 : 0]!.id, 10); if (!r.ok) break; p = r.profile; stats.draws += 10; stats.ssr += r.results.filter((x) => x.rarity === 'SSR').length; }
  for (const uid of Object.keys(p.pilgrims)) for (;;) { const r = M.uncapPilgrim(C, p, uid); if (!r.ok) break; p = r.profile; }
  p = M.autoEquip(C, p);
  for (let again = true; again;) { // merge copies, then spend star-glass on the cheapest equipped level
    again = false;
    for (const uid of p.reliquary) { if (uid === null) continue; const f = M.mergeable(p, uid).find((x) => !p.reliquary.includes(x.uid)); if (f) { const r = M.mergeWeapon(C, p, uid, f.uid); if (r.ok) { p = r.profile; again = true; } } }
  }
  for (;;) {
    const cand = p.reliquary.filter((x): x is number => x !== null).map((u) => M.weaponSheet(C, p, u)!).filter((w) => w.canLevel).sort((a, b) => a.cost - b.cost)[0];
    if (!cand) break; const r = M.levelWeapon(C, p, cand.uid); if (!r.ok) break; p = r.profile;
  }
  const enemy = content.enemies[content.encounters[M.findNode(C, nodeId)!.encounterId]!.enemies[0]!]!;
  return M.autoFill(C, p, enemy.element);
}
const tn0 = (k: string): number => C.tuning[k]!;

const chapters = C.road.chapters.map((n) => n.id);
const rows: Record<string, { tries: number; firstWins: number; reached: number; secs: number; fallen: number; level: number }> = {};
for (const id of [...chapters, ...C.road.sky.map((n) => n.id)]) rows[id] = { tries: 0, firstWins: 0, reached: 0, secs: 0, fallen: 0, level: 0 };
let failures = 0, finished = 0, battlesTotal = 0, drawsTotal = 0, ssrTotal = 0, dustTotal = 0, grinds = 0;
const check = (p: Profile, where: string): void => { const bad = M.invariants(C, p); if (bad.length) { failures += bad.length; if (failures < 6) console.error(`  ${where}: ${bad[0]}`); } };

for (let j = 0; j < journeys; j++) {
  let p = M.newProfile(C, seed0 + j * 7919);
  const stats = { draws: 0, ssr: 0 };
  let battles = 0, losses = 0;
  const seenFirst = new Set<string>();
  while (battles < maxBattles) {
    const view = M.nodes(C, p);
    const next = view.find((n) => n.group === 'road' && n.open && n.clears === 0);
    const sky = view.find((n) => n.group === 'sky' && n.open && n.clears === 0);
    if (!next && !sky) { finished++; break; }
    let target = next ?? sky!;
    if (losses >= 2) { const board = view.filter((n) => n.group === 'board' && n.open); target = board[battles % Math.max(1, board.length)] ?? view.find((n) => n.group === 'road' && n.clears > 0) ?? target; grinds++; losses = 0; }
    else if (sky && next && battles % 3 === 2) target = sky;
    p = prepare(p, target.id, stats); check(p, 'prepare');
    const s = fight(p, target.id, seed0 + j * 1000 + battles);
    battles++;
    const row = rows[target.id];
    if (row) {
      row.tries++;
      if (!seenFirst.has(target.id)) { seenFirst.add(target.id); row.reached++; if (s.over === 'victory') row.firstWins++; row.level += Object.values(p.pilgrims).filter((_, i) => i >= 0).reduce((a, o) => Math.max(a, o.level), 0); }
      row.secs += s.tick * tn(s, 'time.tickMs') / 1000; row.fallen += s.parties.reduce((a, q) => a + q.members.filter((m) => m.pos === 'fallen').length, 0);
    }
    const before = p.stardust;
    const r = M.finishBattle(C, p, target.id, s); if (!r.ok) throw new Error(r.reason);
    p = r.profile; dustTotal += p.stardust - before; check(p, 'finish');
    if (s.over === 'victory') losses = 0; else if (target.id === (next ?? sky!).id) losses++;
  }
  battlesTotal += battles; drawsTotal += stats.draws; ssrTotal += stats.ssr;
}
console.log(`growth: ${journeys} journeys, ${finished} finished the Road and the Sky within ${maxBattles} battles`);
console.log('node         reached  first-try win%  tries/journey  avg sec  fallen/try  top level');
for (const [id, r] of Object.entries(rows)) console.log(`${id.padEnd(12)} ${String(r.reached).padStart(7)}  ${(r.reached ? (100 * r.firstWins) / r.reached : 0).toFixed(0).padStart(13)}  ${(r.tries / journeys).toFixed(1).padStart(13)}  ${(r.tries ? r.secs / r.tries : 0).toFixed(0).padStart(7)}  ${(r.tries ? r.fallen / r.tries : 0).toFixed(1).padStart(10)}  ${(r.reached ? r.level / r.reached : 0).toFixed(0).padStart(9)}`);
console.log(`per journey: ${(battlesTotal / journeys).toFixed(1)} battles, ${(grinds / journeys).toFixed(1)} Board runs after two losses, ${(dustTotal / journeys).toFixed(0)} Stardust earned from battles and tasks, ${(drawsTotal / journeys).toFixed(0)} draws, ${(ssrTotal / journeys).toFixed(1)} SSR`);
console.log(failures === 0 ? 'growth OK: 0 invariant failures' : `growth FAILED: ${failures} invariant failures`);
if (failures) process.exit(1);
