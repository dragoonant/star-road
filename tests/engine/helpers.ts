import { advance, content, createBattle, front } from '../../src/engine/index';
import type { Command, Content, EnemyDef, GameEvent, Member, PartySetup, State } from '../../src/engine/index';

/** Removes every random spread so damage is exact: no variance, no criticals, no multi-attacks, gauges start at 0. */
export const FLAT: Record<string, number> = {
  'dmg.varianceMin': 1, 'dmg.varianceMax': 1, 'crit.baseRate': 0,
  'attack.doubleRate': 0, 'attack.tripleRate': 0, 'atb.startGaugeMin': 0, 'atb.startGaugeMax': 0,
};

export function enemy(o: Partial<EnemyDef> & { id: string }): EnemyDef {
  return {
    name: o.id, element: 'dawn', hp: 1e9, atk: 0, def: 10, spd: 0, pips: 0, modeGauge: 0,
    skills: [], specials: [], phases: [{ script: [], specials: [] }], ...o,
  };
}
/** Never acts (speed 0), neutral to Ember, Tide, Stone and Gale. */
export const DUMMY = enemy({ id: 'dummy' });
/** Attacks every 4 s for 500 against defence 10; after 2 actions casts a 2 s party special cancelled by 3 hits. */
export const HITTER = enemy({
  id: 'hitter', atk: 5000, spd: 100, pips: 2,
  specials: [{ id: 'sp', name: 'Big One', scope: 'party', castSec: 2, effects: [{ type: 'damage', mult: 2 }], cancel: { kind: 'hits', amount: 3 } }],
  phases: [{ script: [], specials: ['sp'] }],
});

export interface Opts { enemies?: EnemyDef[]; parties?: PartySetup[]; tuning?: Record<string, number>; kind?: 'quest' | 'raid'; seed?: number; units?: Content['units'] }
export const BASE = ['ishara', 'junia', 'oren', 'kestrel'];

export function battle(o: Opts = {}): { s: State; c: Content } {
  const enemies = o.enemies ?? [DUMMY];
  const c: Content = {
    ...content,
    units: { ...content.units, ...(o.units ?? {}) },
    enemies: { ...content.enemies, ...Object.fromEntries(enemies.map((e) => [e.id, e])) },
    encounters: { t: { id: 't', name: 'test', kind: o.kind ?? 'quest', enemies: enemies.map((e) => e.id) } },
  };
  const s = createBattle({ encounterId: 't', seed: o.seed ?? 7, parties: o.parties ?? [{ members: BASE }], tuning: { ...FLAT, ...(o.tuning ?? {}) } }, c);
  return { s, c };
}

export interface Run { s: State; ev: GameEvent[] }
export function run(s: State, c: Content, ticks: number, first: Command[] = []): Run {
  const ev: GameEvent[] = [];
  let cur = s;
  for (let i = 0; i < ticks; i++) {
    const r = advance(cur, i === 0 ? first : [], c);
    cur = r.state;
    ev.push(...r.events);
  }
  return { s: cur, ev };
}
export function until(s: State, c: Content, pred: (s: State, ev: GameEvent[]) => boolean, max = 4000): Run {
  const ev: GameEvent[] = [];
  let cur = s;
  for (let i = 0; i < max && !pred(cur, ev); i++) {
    const r = advance(cur, [], c);
    cur = r.state;
    ev.push(...r.events);
  }
  return { s: cur, ev };
}
export const of = (ev: GameEvent[], type: string): GameEvent[] => ev.filter((e) => e.type === type);
export const mem = (s: State, slot: number, party = 0): Member => front(s.parties[party]!).find((m) => m.slot === slot)!;
/** A copy of the state with edits applied (the state is plain JSON, so tests may set up any situation). */
export function edit(s: State, f: (s: State) => void): State {
  const n = structuredClone(s);
  f(n);
  return n;
}
/** Stops every party member from acting, so only enemies and commands move the battle. */
export function freeze(s: State): State {
  return edit(s, (n) => { for (const p of n.parties) for (const m of p.members) m.spd = 0; });
}
export function charge(s: State, slots: number[], party = 0): State {
  return edit(s, (n) => { for (const m of front(n.parties[party]!)) if (slots.includes(m.slot)) { m.bar = 100; m.gauge = 1000; } });
}
