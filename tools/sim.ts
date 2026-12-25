// Headless battles played by the deterministic bot, with the invariants of spec section 23 checked every tick.
// npm run sim -- [--games 50] [--seed 1] [--encounter raid-vhal] [--parties 2] [--zenith chain|asap|onEclipsed] [--skills onCooldown|saveForEclipsed] [--passive]
import { advance, botCommands, content, createBattle, DEFAULT_BEHAVIOR, front, serialize, tn } from '../src/engine/index';
import type { Behavior, Command, Setup, State } from '../src/engine/index';

const args = process.argv.slice(2);
const arg = (name: string, dflt: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1]! : dflt;
};
const games = Number(arg('games', '50'));
const seed0 = Number(arg('seed', '1'));
const only = arg('encounter', '');
const partiesArg = Number(arg('parties', '0'));
const passive = args.includes('--passive'); // the player sends nothing: the floor a new player starts from
const behavior: Behavior = { ...DEFAULT_BEHAVIOR, zenith: arg('zenith', 'chain') as Behavior['zenith'], skills: arg('skills', 'onCooldown') as Behavior['skills'] };

const ROSTER = ['ishara', 'maelis', 'oren', 'kestrel', 'aurelle', 'vesk', 'junia', 'dob', 'corvane', 'pell', 'hesper', 'tamsin'];
function setupFor(encounterId: string, seed: number, nParties: number): Setup {
  if (nParties <= 1) return { encounterId, seed, parties: [{ members: ROSTER.slice(0, 6), main: 'forge', subs: ['cupbearer', 'archer', 'shieldbearer'], behavior }] };
  return { encounterId, seed, parties: [
    { members: ['ishara', 'maelis', 'oren', 'kestrel'], main: 'forge', subs: ['cupbearer', 'archer'], behavior },
    { members: ['aurelle', 'vesk', 'junia', 'dob'], main: 'shieldbearer', subs: [], behavior },
    { members: ['corvane', 'pell', 'hesper', 'tamsin'], main: 'archer', subs: [], behavior },
  ].slice(0, nParties) };
}

export function invariants(s: State, prev: State | null): string[] {
  const bad: string[] = [];
  const gmax = tn(s, 'atb.gaugeMax'), bmax = tn(s, 'zenith.barMax');
  const seen = new Set<string>();
  for (const p of s.parties) {
    const slots = new Set<number>();
    for (const m of p.members) {
      if (seen.has(m.uid)) bad.push(`INV-6 ${m.uid} appears twice`);
      seen.add(m.uid);
      if (m.pos === 'front') { if (slots.has(m.slot)) bad.push(`INV-6 two members in slot ${m.slot}`); slots.add(m.slot); }
      if (!(m.hp >= 0 && m.hp <= m.maxHp)) bad.push(`INV-1 hp ${m.uid} ${m.hp}`);
      if (!(m.gauge >= 0 && m.gauge <= gmax)) bad.push(`INV-1 gauge ${m.uid}`);
      if (!(m.bar >= 0 && m.bar <= bmax)) bad.push(`INV-1 bar ${m.uid}`);
      if (m.cds.some((c) => c < 0) || m.instantLock < 0) bad.push(`INV-1 cooldown ${m.uid}`);
      if (m.effects.some((e) => !e.permanent && e.ticks <= 0)) bad.push(`INV-1 expired effect ${m.uid}`);
      if (m.pos === 'fallen' && m.hp !== 0) bad.push(`INV-1 fallen with hp ${m.uid}`);
    }
    if (front(p).length > tn(s, 'party.frontline')) bad.push('INV-6 too many in front');
  }
  for (const e of s.enemies) {
    if (!(e.hp >= 0 && e.hp <= e.maxHp)) bad.push(`INV-1 enemy hp ${e.id}`);
    if (!(e.gauge >= 0 && e.gauge <= gmax)) bad.push(`INV-1 enemy gauge ${e.id}`);
    if (e.pips < 0 || e.pips > e.maxPips) bad.push(`INV-1 pips ${e.id}`);
    if (e.modeGauge < 0 || e.modeGauge > e.modeMax) bad.push(`INV-1 mode gauge ${e.id}`);
  }
  if (prev) {
    if (s.tick < prev.tick) bad.push('INV-2 tick went back');
    s.parties.forEach((p, i) => {
      const q = prev.parties[i]!;
      for (const k of Object.keys(p.stats) as (keyof typeof p.stats)[]) if (p.stats[k] < q.stats[k]) bad.push(`INV-2 ${k} decreased`);
    });
  }
  if (s.tick > s.limitTicks) bad.push('INV-5 ran past the time limit');
  return bad;
}

export interface RunResult { state: State; failures: string[]; events: Record<string, number> }
export function playOne(setup: Setup, checkEvery = 1): RunResult {
  let s = createBattle(setup);
  const failures: string[] = [];
  const events: Record<string, number> = {};
  const botEvery = Math.round((tn(s, 'ai.decisionIntervalSec') * 1000) / tn(s, 'time.tickMs'));
  let guard = 0;
  while (!s.over && guard++ < s.limitTicks + 10) {
    const cmds: Command[] = !passive && s.tick % botEvery === 0 ? botCommands(s, s.controlled, behavior) : [];
    const r = advance(s, cmds);
    for (const e of r.events) events[e.type] = (events[e.type] ?? 0) + 1;
    if (r.state.tick % checkEvery === 0 || r.state.over) failures.push(...invariants(r.state, s));
    s = r.state;
  }
  if (!s.over) failures.push('INV-5 the battle did not end');
  // INV-4: the state round-trips, and replaying the command log from the seed gives the same state.
  if (serialize(JSON.parse(serialize(s)) as State) !== serialize(s)) failures.push('INV-4 round trip');
  let r2 = createBattle(setup);
  let li = 0;
  while (!r2.over) {
    const cmds: Command[] = [];
    while (li < s.log.length && s.log[li]![0] === r2.tick) cmds.push(s.log[li++]![2]);
    r2 = advance(r2, cmds).state;
  }
  if (serialize(r2) !== serialize(s)) failures.push('INV-4 replay differs');
  return { state: s, failures, events };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tools/sim.ts')) {
  const encs = only ? [only] : Object.keys(content.encounters).filter((id) => id !== 'practice');
  let failed = 0;
  console.log(`sim: ${games} games per encounter, seed ${seed0}, bot zenith=${behavior.zenith} skills=${behavior.skills}`);
  console.log('encounter        parties  win%   avg s   min s   max s  fallen/game  zeniths  conj  cancels  specials');
  for (const id of encs) {
    const enc = content.encounters[id];
    if (!enc) { console.error(`no encounter ${id}`); process.exit(1); }
    const n = partiesArg || (enc.kind === 'raid' ? 3 : 1);
    let wins = 0, tSum = 0, tMin = Infinity, tMax = 0, fallen = 0, zen = 0, conj = 0, cancels = 0, specials = 0;
    for (let g = 0; g < games; g++) {
      const r = playOne(setupFor(id, seed0 + g, n));
      if (r.failures.length) { failed += r.failures.length; console.error(`  ${id} seed ${seed0 + g}: ${[...new Set(r.failures)].slice(0, 5).join('; ')}`); }
      const sec = (r.state.tick * tn(r.state, 'time.tickMs')) / 1000;
      if (r.state.over === 'victory') wins++;
      tSum += sec; tMin = Math.min(tMin, sec); tMax = Math.max(tMax, sec);
      for (const p of r.state.parties) { fallen += p.members.filter((m) => m.pos === 'fallen').length; zen += p.stats.zeniths; conj += p.stats.conjunctions; cancels += p.stats.cancels; }
      specials += r.events['specialResolved'] ?? 0;
    }
    const f = (v: number, w: number, d = 1): string => v.toFixed(d).padStart(w);
    console.log(`${id.padEnd(16)} ${String(n).padStart(7)} ${f((100 * wins) / games, 5, 0)} ${f(tSum / games, 7)} ${f(tMin, 7)} ${f(tMax, 7)} ${f(fallen / games, 12, 2)} ${f(zen / games, 8)} ${f(conj / games, 5)} ${f(cancels / games, 8)} ${f(specials / games, 9)}`);
  }
  if (failed) { console.error(`sim FAILED: ${failed} invariant failures`); process.exit(1); }
  console.log('sim OK: 0 invariant failures');
}
