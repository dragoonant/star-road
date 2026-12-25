import { describe, expect, it } from 'vitest';
import { advance, content, front, query } from '../../src/engine/index';
import type { Command, Effect, StatusKind, UnitDef } from '../../src/engine/index';
import unitsJson from '../../src/data/units.json';
import enemiesJson from '../../src/data/enemies.json';
import constellationsJson from '../../src/data/constellations.json';
import { battle, charge, edit, enemy, freeze, HITTER, mem, of, run } from './helpers';

const fx = (kind: StatusKind, mag: number, ticks = 1000, extra: Partial<Effect> = {}): Effect =>
  ({ id: `${kind}:normal`, kind, mag, ticks, bracket: 'normal', permanent: false, pulse: 0, ...extra });
const HOLD: Command = { type: 'setHold', on: true };
const RELEASE: Command = { type: 'releaseZenith' };
/** Damage of the first hit Ishara (slot 0) lands, in a battle built from the options. */
function firstHit(o: Parameters<typeof battle>[0] = {}, cmds: Command[] = [], prep?: (s: ReturnType<typeof battle>['s']) => void, slot = 0): number {
  const b = battle(o);
  const s = prep ? edit(b.s, prep) : b.s;
  return of(run(s, b.c, 100, cmds).ev, 'damage').find((e) => e.slot === slot && e.src === 'attack')!.amount as number;
}

describe('Zenith', () => {
  it('ZEN-1 each member has a bar and a Zenith with its own multiplier, or the default', () => {
    const { s, c } = battle();
    expect(of(advance(charge(s, [0]), [], c).events, 'damage')[0]).toMatchObject({ amount: 10350, src: 'zenith' }); // 23000 x 4.5 / 10
    const plain: UnitDef = { ...content.units['ishara']!, id: 'plain', zenith: { name: 'Plain' } };
    const b = battle({ units: { plain }, parties: [{ members: ['plain'] }] });
    expect(of(advance(charge(b.s, [0]), [], b.c).events, 'damage')[0]!.amount).toBe(9200);
    expect(query.zenithPreview(s, c, 0, 0)!.damage).toBe(10350);
  });
  it('ZEN-2 the bar gains 8 per hit landed, 4 when damaged, 10 when an ally fires a Zenith, and stops at 100', () => {
    const { s, c } = battle();
    expect(mem(run(s, c, 80).s, 0).bar).toBe(8);
    const r = advance(charge(edit(s, (n) => { mem(n, 1).bar = 95; }), [0]), [], c).state;
    expect(front(r.parties[0]!).map((m) => m.bar)).toEqual([0, 100, 10, 10]);
    const h = battle({ enemies: [HITTER] });
    const hit = run(freeze(h.s), h.c, 80);
    const victim = of(hit.ev, 'damage').find((e) => e.side === 'party')!;
    expect(mem(hit.s, victim.slot as number).bar).toBe(4);
  });
  it('ZEN-3 a ready member with a full bar fires its Zenith as its action and the bar empties', () => {
    const { s, c } = battle();
    const r = advance(charge(s, [0]), [], c);
    expect(of(r.events, 'zenith')[0]).toMatchObject({ slot: 0, name: 'Meridian Flame' });
    expect([mem(r.state, 0).bar, mem(r.state, 0).gauge]).toEqual([0, 0]);
  });
  it('ZEN-4 holding changes nothing before the bar is full; with a full bar the member waits and stays ready', () => {
    const { s, c } = battle();
    expect(of(run(s, c, 80, [HOLD]).ev, 'attack').find((e) => e.slot === 0)!.tick).toBe(79);
    const r = run(charge(s, [0]), c, 50, [HOLD]);
    expect(r.ev.filter((e) => e.slot === 0 && ['attack', 'zenith', 'skillUsed'].includes(e.type))).toEqual([]);
    expect(mem(r.s, 0)).toMatchObject({ gauge: 1000, bar: 100, heldSince: 0 });
  });
  it('ZEN-5 fireZenith fires one held member; releaseZenith fires every held member in slot order', () => {
    const { s, c } = battle();
    const held = advance(charge(s, [0, 1]), [HOLD], c).state;
    expect(of(advance(held, [{ type: 'fireZenith', slot: 1 }], c).events, 'zenith').map((e) => e.slot)).toEqual([1]);
    const r = advance(held, [RELEASE], c);
    expect(of(r.events, 'zenith').map((e) => e.slot)).toEqual([0, 1]);
    expect(mem(r.state, 0).hold).toBe(true);
    expect(of(advance(s, [RELEASE], c).events, 'commandRejected').length).toBe(1);
  });
  it('ZEN-6 STS-2 Blind makes attacks miss (no damage, no bar) but never a Zenith', () => {
    const o = { tuning: { 'status.blind.missChance': 1 } };
    const b = battle(o);
    const blind = edit(b.s, (n) => { mem(n, 0).effects.push(fx('blind', 1)); });
    const r = run(blind, b.c, 80);
    expect(of(r.ev, 'attack').filter((e) => e.slot === 0).length).toBe(1);
    expect(of(r.ev, 'damage').filter((e) => e.slot === 0)).toEqual([]);
    expect(mem(r.s, 0).bar).toBe(0);
    expect(of(advance(charge(blind, [0]), [], b.c).events, 'damage')[0]!.amount).toBe(10350);
    const half = battle();
    expect(of(run(edit(half.s, (n) => { mem(n, 0).effects.push(fx('blind', 1)); }), half.c, 80).ev, 'missRoll')[0]!.chance).toBe(0.3);
  });
});

describe('Conjunction', () => {
  const conj = (ev: ReturnType<typeof run>['ev']) => of(ev, 'damage').filter((e) => e.src === 'conjunction');
  it('CNJ-1 CNJ-2 the first Zenith opens a 3 s window; later Zeniths add links without extending it', () => {
    const { s, c } = battle();
    const held = advance(charge(s, [0, 1]), [HOLD], c).state;
    const first = run(held, c, 30, [{ type: 'fireZenith', slot: 0 }]);
    expect(of(first.ev, 'windowOpened').length).toBe(1);
    expect(query.window(first.s, 0)).toEqual({ links: 1, secondsLeft: 1.5 });
    const second = run(first.s, c, 29, [{ type: 'fireZenith', slot: 1 }]);
    expect(of(second.ev, 'conjunction')).toEqual([]);
    const closed = run(second.s, c, 1);
    expect(of(closed.ev, 'conjunction')[0]).toMatchObject({ links: 2 });
  });
  it('CNJ-3 a window with one link closes with no burst', () => {
    const { s, c } = battle();
    const r = run(charge(s, [0]), c, 70);
    expect(of(r.ev, 'windowClosed')[0]).toMatchObject({ links: 1 });
    expect(conj(r.ev)).toEqual([]);
  });
  it('CNJ-4 the burst is the linked Zenith damage times the share for 2, 3 or 4 links; four links burst at once; soft-capped', () => {
    const { s, c } = battle();
    const two = run(advance(charge(s, [0, 1]), [HOLD], c).state, c, 60, [RELEASE]);
    expect(conj(two.ev)[0]!.amount).toBe(4687); // (10350 + 8400) x 0.25
    expect(of(two.ev, 'conjunction')[0]).toMatchObject({ element: 'ember', share: 0.25 });
    const three = run(advance(charge(s, [0, 1, 2]), [HOLD], c).state, c, 60, [RELEASE]);
    expect(conj(three.ev)[0]!.amount).toBe(8557); // (10350 + 8400 + 5700) x 0.35
    const four = advance(advance(charge(s, [0, 1, 2, 3]), [HOLD], c).state, [RELEASE], c);
    expect(conj(four.events)[0]!.amount).toBe(16425); // 32850 x 0.5, same tick
    const capped = battle({ tuning: { 'cap.conjunction': 1000 } });
    const cr = advance(advance(charge(capped.s, [0, 1, 2, 3]), [HOLD], capped.c).state, [RELEASE], capped.c);
    expect(conj(cr.events)[0]!.amount).toBe(4085); // 1000 + 15425 x 0.2
    expect(cr.state.parties[0]!.stats.conjunctions).toBe(1);
  });
  it('CNJ-5 windows are per party: Zeniths of two parties do not link', () => {
    const b = battle({ kind: 'raid', parties: [{ members: ['ishara'] }, { members: ['junia'], behavior: { zenith: 'asap' } }] });
    const r = run(charge(charge(b.s, [0], 0), [0], 1), b.c, 70);
    expect(of(r.ev, 'zenith').length).toBe(2);
    expect(of(r.ev, 'windowClosed').length).toBe(2);
    expect(of(r.ev, 'conjunction')).toEqual([]);
  });
});

describe('damage', () => {
  it('DMG-1 attack x multiplier x modifiers over defence, rounded down, never below the minimum', () => {
    expect(firstHit()).toBe(2300);
    expect(firstHit({}, [], (n) => { mem(n, 0).atk = 0; })).toBe(1);
  });
  it('DMG-2 BUF-3 attack-up sums inside a bracket and multiplies across brackets', () => {
    const party = [{ members: ['ishara', 'vesk', 'aurelle', 'oren'], main: 'forge' }];
    const office: Command = { type: 'useSkill', slot: 2, skill: 0 }, cornered: Command = { type: 'useSkill', slot: 1, skill: 2 }, call: Command = { type: 'invoke', index: 0 };
    expect(firstHit({ parties: party }, [office, cornered], undefined, 1)).toBe(7425); // 22000 x 1.25 x 1.2 x 1.5 / 10, x 1.5 Dusk against Dawn
    expect(firstHit({ parties: party }, [cornered, call], undefined, 1)).toBe(7128); // elemental 1.2, unique 1 + 0.5 + 0.3, x 1.5 element
  });
  it('DMG-3 BUF-5 defence-up and capped defence-down change the divisor', () => {
    expect(firstHit({}, [], (n) => { n.enemies[0]!.effects.push(fx('defDown', 0.25)); })).toBe(3066);
    expect(firstHit({}, [], (n) => { n.enemies[0]!.effects.push(fx('defUp', 0.4)); })).toBe(1642);
    expect(firstHit({ tuning: { 'debuff.cap.defDown': 0.1 } }, [], (n) => { n.enemies[0]!.effects.push(fx('defDown', 0.25)); })).toBe(2555);
    expect(firstHit({ tuning: { 'debuff.cap.atkDown': 0.2 } }, [], (n) => { mem(n, 0).effects.push(fx('atkDown', 0.9)); })).toBe(1840);
    const slowed = battle();
    const r = run(edit(slowed.s, (n) => { mem(n, 0).effects.push(fx('slow', 0.9), fx('haste', 0.1)); }), slowed.c, 200);
    expect(of(r.ev, 'attack').find((e) => e.slot === 0)!.tick).toBe(133); // fill x (1 + 0.1 - 0.5): slow is capped at 0.5
    const fast = battle({ tuning: { 'buff.cap.haste': 0.2 } });
    expect(of(run(edit(fast.s, (n) => { mem(n, 0).effects.push(fx('haste', 3)); }), fast.c, 100).ev, 'attack').find((e) => e.slot === 0)!.tick).toBe(66);
  });
  it('DMG-4 variance is uniform inside its range', () => {
    const b = battle({ tuning: { 'dmg.varianceMin': 0.95, 'dmg.varianceMax': 1.05 } });
    const hits = of(run(b.s, b.c, 800).ev, 'damage').filter((e) => e.slot === 0).map((e) => e.amount as number);
    expect(hits.every((h) => h >= 2185 && h <= 2415)).toBe(true);
    expect(new Set(hits).size).toBeGreaterThan(3);
  });
  it('DMG-5 a critical multiplies by 1.5; critical-up raises the chance', () => {
    expect(firstHit({ tuning: { 'crit.baseRate': 1 } })).toBe(3450);
    const b = battle();
    const r = run(edit(b.s, (n) => { mem(n, 0).effects.push(fx('critUp', 1)); }), b.c, 80);
    expect(of(r.ev, 'damage').find((e) => e.slot === 0)).toMatchObject({ crit: true, critChance: 1, amount: 3450 });
  });
  it('DMG-6 damage above a soft cap counts at the excess rate; a skill may carry its own cap', () => {
    expect(firstHit({ tuning: { 'cap.attack': 1000 } })).toBe(1260);
    const b = battle({ tuning: { 'cap.zenith': 5000 } });
    expect(of(advance(charge(b.s, [0]), [], b.c).events, 'damage')[0]!.amount).toBe(6070);
    const base = content.units['ishara']!;
    const own: UnitDef = { ...base, id: 'own', skills: [base.skills[0]!, { ...base.skills[1]!, effects: [{ type: 'damage', mult: 0.9, hits: 1, cap: 500 }] }, base.skills[2]!] };
    const o = battle({ units: { own }, parties: [{ members: ['own'] }] });
    expect(of(run(o.s, o.c, 80, [{ type: 'useSkill', slot: 0, skill: 1 }]).ev, 'damage')[0]!.amount).toBe(814);
    const sk = battle({ tuning: { 'cap.skill': 1000 } });
    expect(of(run(sk.s, sk.c, 80, [{ type: 'useSkill', slot: 0, skill: 1 }]).ev, 'damage').find((e) => e.slot === 0)!.amount).toBe(1214);
  });
  it('DMG-7 enemy attacks use the same formula with the member defence and no soft cap', () => {
    const b = battle({ enemies: [HITTER], tuning: { 'cap.attack': 10, 'status.taunt.hostilityMult': 1e9 } });
    const s = edit(freeze(b.s), (n) => { mem(n, 0).effects.push(fx('taunt', 1)); });
    expect(of(run(s, b.c, 80).ev, 'damage')[0]).toMatchObject({ side: 'party', slot: 0, amount: 500 });
    const o = edit(freeze(b.s), (n) => { mem(n, 2).effects.push(fx('taunt', 1)); });
    expect(of(run(o, b.c, 80).ev, 'damage')[0]).toMatchObject({ slot: 2, amount: 357 }); // 5000 / 14
  });
  it('DMG-8 a shield absorbs damage before HP', () => {
    const b = battle({ enemies: [HITTER], tuning: { 'status.taunt.hostilityMult': 1e9 } });
    const r = run(freeze(b.s), b.c, 80, [{ type: 'useSkill', slot: 2, skill: 0 }]); // Oren: taunt + shield 3000
    expect(of(r.ev, 'damage')[0]).toMatchObject({ slot: 2, amount: 0, absorbed: 357 });
    expect(mem(r.s, 2).hp).toBe(11000);
    expect(mem(r.s, 2).effects.find((e) => e.kind === 'shield')!.mag).toBe(2643);
  });
});

describe('elements', () => {
  it('ELM-2 strong is x1.5, weak is x0.75, Dawn and Dusk are strong against each other', () => {
    expect(firstHit({ enemies: [enemy({ id: 'g', element: 'gale' })] })).toBe(3450);
    expect(firstHit({ enemies: [enemy({ id: 't', element: 'tide' })] })).toBe(1725);
    expect(firstHit({ enemies: [enemy({ id: 'e', element: 'ember' })] })).toBe(2300);
    expect(firstHit({ enemies: [enemy({ id: 'k', element: 'dusk' })], parties: [{ members: ['aurelle'] }] })).toBe(2700);
    expect(firstHit({ parties: [{ members: ['vesk'] }] })).toBe(3300);
  });
  it('ELM-3 a damage effect uses its own element when it names one, otherwise its owner element', () => {
    const base = content.units['ishara']!;
    const dusk: UnitDef = { ...base, id: 'dusky', skills: [base.skills[0]!, { ...base.skills[1]!, effects: [{ type: 'damage', mult: 0.9, element: 'dusk' }] }, base.skills[2]!] };
    const b = battle({ units: { dusky: dusk }, parties: [{ members: ['dusky'] }] });
    expect(of(run(b.s, b.c, 80, [{ type: 'useSkill', slot: 0, skill: 1 }]).ev, 'damage')[0]!.amount).toBe(3105);
    const a = battle({ enemies: [enemy({ id: 'k', element: 'dusk' })], parties: [{ members: ['ishara'], main: 'archer' }] });
    expect(of(advance(a.s, [{ type: 'invoke', index: 0 }], a.c).events, 'damage')[0]!.amount).toBe(20700); // Dawn constellation, 23000 x 6 x 1.5 / 10
  });
});

describe('timed effects', () => {
  it('BUF-1 BUF-2 an effect has id, magnitude, duration and bracket; the same id keeps the stronger magnitude and longer time', () => {
    const b = battle({ parties: [{ members: ['ishara', 'vesk', 'aurelle', 'oren'] }] });
    const r = advance(b.s, [{ type: 'useSkill', slot: 2, skill: 0 }, { type: 'useSkill', slot: 0, skill: 0 }], b.c).state;
    expect(mem(r, 0).effects).toEqual([{ id: 'atkUp:normal', kind: 'atkUp', mag: 0.4, ticks: 279, bracket: 'normal', permanent: false, pulse: 0 }]);
    expect(mem(r, 1).effects[0]).toMatchObject({ mag: 0.25, ticks: 279 });
    expect(of(run(r, b.c, 80).ev, 'damage').find((e) => e.slot === 0)!.amount).toBe(3220);
  });
  it('BUF-4 the sum of one bracket is capped', () => {
    const party = [{ members: ['ishara', 'vesk', 'aurelle', 'oren'], main: 'forge' }];
    expect(firstHit({ parties: party, tuning: { 'buff.cap.atkUp': 0.6 } }, [{ type: 'useSkill', slot: 1, skill: 2 }, { type: 'invoke', index: 0 }], undefined, 1)).toBe(6336); // 22000 x 1.2 x 1.6 x 1.5 / 10
    expect(firstHit({ tuning: { 'buff.cap.defUp': 0.1 } }, [], (n) => { n.enemies[0]!.effects.push(fx('defUp', 0.4)); })).toBe(2090);
  });
  it('BUF-6 a debuff lands with accuracy x (1 - resistance), never below the minimum; no accuracy always lands', () => {
    const slow: Command = { type: 'useSkill', slot: 1, skill: 0 };
    const chance = (resist: number) => { const b = battle({ enemies: [enemy({ id: 'r', resist: { slow: resist } })] }); return of(advance(b.s, [slow], b.c).events, 'statusRoll')[0]!; };
    expect(chance(0.3).chance).toBeCloseTo(0.595, 6);
    expect(chance(1).chance).toBe(0.05);
    expect(chance(0)).toMatchObject({ kind: 'slow', accuracy: 0.85 });
    const b = battle({ enemies: [enemy({ id: 'r', resist: { slow: 0.3 } })] });
    expect(query.landChance(b.s, b.s.enemies[0]!, 'slow', 0.85)).toBeCloseTo(0.595, 6);
    expect(query.landChance(b.s, b.s.enemies[0]!, 'slow', undefined)).toBe(1);
  });
  it('BUF-7 each landing raises that enemy resistance to the same debuff by 0.1', () => {
    const { s, c } = battle();
    const r = advance(charge(s, [0]), [], c); // Meridian Flame applies burn with accuracy 1
    expect(of(r.events, 'statusRoll')[0]).toMatchObject({ kind: 'burn', landed: true, chance: 1 });
    expect(r.state.enemies[0]!.resist['burn']).toBe(0.1);
    expect(of(advance(r.state, [{ type: 'useSkill', slot: 0, skill: 2 }], c).events, 'statusRoll')[0]!.chance).toBeCloseTo(0.81, 6);
    expect(r.state.parties[0]!.stats.debuffs).toBe(1);
  });
  it('BUF-8 dispel removes the enemy buff with least time left, cleanse the ally debuff with least time left; permanent effects stay', () => {
    const { s, c } = battle({ parties: [{ members: ['ishara', 'maelis', 'oren', 'kestrel'] }] });
    const st = edit(s, (n) => {
      n.enemies[0]!.effects.push(fx('atkUp', 0.3, 100), fx('defUp', 0.3, 50), fx('critUp', 0.3, 10, { permanent: true }));
      mem(n, 0).effects.push(fx('blind', 1, 30), fx('slow', 0.2, 90));
    });
    const r = advance(st, [{ type: 'useSkill', slot: 3, skill: 1 }, { type: 'useSkill', slot: 1, skill: 1 }], c).state;
    expect(r.enemies[0]!.effects.map((e) => e.kind).filter((k) => k !== 'blind')).toEqual(['atkUp', 'critUp']);
    expect(mem(r, 0).effects.map((e) => e.kind)).toEqual(['slow']);
  });
});

describe('statuses', () => {
  it('STS-1 the data uses only the listed status ids', () => {
    const allowed = ['atkUp', 'defUp', 'atkDown', 'defDown', 'haste', 'slow', 'critUp', 'doubleUp', 'tripleUp', 'burn', 'poison', 'blind', 'regen', 'shield', 'taunt', 'stun'];
    const kinds = new Set<string>();
    JSON.stringify([unitsJson, enemiesJson, constellationsJson], (k, v) => { if (k === 'kind' && typeof v === 'string' && !['strike', 'instant', 'hits', 'damage', 'debuffs', 'zeniths', 'quest', 'raid'].includes(v)) kinds.add(v); return v as unknown; });
    expect([...kinds].filter((k) => !allowed.includes(k))).toEqual([]);
    expect(kinds.size).toBeGreaterThan(8);
  });
  it('STS-3 TGT-3 taunt multiplies the member hostility weight by 4', () => {
    const b = battle({ enemies: [HITTER] });
    const r = run(freeze(b.s), b.c, 80, [{ type: 'useSkill', slot: 2, skill: 0 }]);
    expect(of(r.ev, 'targetRoll').find((e) => e.what === 'member')!.weights).toEqual([1, 1, 4, 1]);
    expect(of(r.ev, 'targetRoll').find((e) => e.what === 'party')!.weights).toEqual([1]);
  });
  it('STS-4 burn, poison and regen pulse every second: capped on enemies, uncapped on members', () => {
    const { s, c } = battle();
    const st = edit(s, (n) => {
      n.enemies[0]!.effects.push(fx('burn', 1, 100, { pulse: 20 }), fx('poison', 1, 100, { pulse: 20 }));
      mem(n, 0).effects.push(fx('burn', 1, 100, { pulse: 20 }));
      mem(n, 1).hp = 1000; mem(n, 1).effects.push(fx('regen', 0.04, 100, { pulse: 20 }));
    });
    expect(of(run(st, c, 19).ev, 'damage')).toEqual([]);
    const r = run(st, c, 20);
    expect(of(r.ev, 'damage').filter((e) => e.src === 'dot').map((e) => e.amount)).toEqual([5000, 8000, 39]); // caps; 0.5% of 7800
    expect(mem(r.s, 1).hp).toBe(1304); // 4% of 7600
    expect(of(run(st, c, 40).ev, 'damage').filter((e) => e.src === 'dot').length).toBe(6);
    expect(mem(r.s, 0).bar).toBe(0);
  });
  it('STS-5 a stunned member cannot use skills or fire a Zenith; a stun-immune boss shrugs it off', () => {
    const { s, c } = battle();
    const st = edit(charge(s, [0]), (n) => { mem(n, 0).effects.push(fx('stun', 1)); });
    const r = advance(st, [{ type: 'useSkill', slot: 0, skill: 0 }, { type: 'fireZenith', slot: 0 }], c);
    expect(of(r.events, 'commandRejected').map((e) => e.reason)).toEqual(['stunned', 'stunned']);
    expect(of(r.events, 'zenith')).toEqual([]);
    const base = content.units['ishara']!;
    const stunner: UnitDef = { ...base, id: 'stunner', skills: [{ id: 'st', name: 'Stun', kind: 'instant', cooldownSec: 5, target: 'enemy', effects: [{ type: 'status', kind: 'stun', mag: 1, durationSec: 5 }] }] };
    const cmd: Command = { type: 'useSkill', slot: 0, skill: 0 };
    const immune = battle({ units: { stunner }, parties: [{ members: ['stunner'] }], enemies: [enemy({ id: 'boss', stunImmune: true, spd: 100 })] });
    expect(of(advance(immune.s, [cmd], immune.c).events, 'statusRoll')[0]).toMatchObject({ immune: true, landed: false });
    const soft = battle({ units: { stunner }, parties: [{ members: ['stunner'] }], enemies: [enemy({ id: 'soft', spd: 100 })] });
    const sr = run(soft.s, soft.c, 50, [cmd]);
    expect(sr.s.enemies[0]!.gauge).toBe(0);
  });
});
