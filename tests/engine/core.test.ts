import { describe, expect, it } from 'vitest';
import { advance, content, createBattle, front, legalCommands, query } from '../../src/engine/index';
import { BEATS } from '../../src/engine/battle';
import type { Command } from '../../src/engine/index';
import { battle, charge, edit, mem, of, run } from './helpers';

const KINDLE: Command = { type: 'useSkill', slot: 0, skill: 0 };
const FLURRY: Command = { type: 'useSkill', slot: 0, skill: 1 };
const BRAND: Command = { type: 'useSkill', slot: 0, skill: 2 };

describe('sim contract', () => {
  it('ARCH-1 RAID-1 createBattle seats 4 in front and 2 in reserve, drops extras and units already used by another party', () => {
    const { s } = battle({ kind: 'raid', parties: [{ members: ['ishara', 'junia', 'oren', 'kestrel', 'aurelle', 'vesk', 'dob'] }, { members: ['ishara', 'maelis'] }] });
    expect(front(s.parties[0]!).map((m) => m.uid)).toEqual(['ishara', 'junia', 'oren', 'kestrel']);
    expect(s.parties[0]!.members.filter((m) => m.pos === 'back').map((m) => m.uid)).toEqual(['aurelle', 'vesk']);
    expect(s.parties[1]!.members.map((m) => m.uid)).toEqual(['maelis']);
  });
  it('ARCH-2 advance is pure, moves exactly one tick, and drops an illegal command with a reason', () => {
    const { s, c } = battle();
    const before = JSON.stringify(s);
    const r = advance(s, [{ type: 'fireZenith', slot: 0 }, { type: 'useSkill', slot: 9, skill: 0 }], c);
    expect(JSON.stringify(s)).toBe(before);
    expect(r.state.tick).toBe(1);
    expect(of(r.events, 'commandRejected').map((e) => e.reason)).toEqual(['the Zenith bar is not full', 'no front member in that slot']);
    expect(() => advance(s, [{ type: 'nonsense' } as unknown as Command, null as unknown as Command], c)).not.toThrow();
  });
  it('ARCH-3 every command listed by legalCommands is accepted, and no command at all is legal', () => {
    const { s, c } = battle({ parties: [{ members: ['ishara', 'junia', 'oren', 'kestrel'], main: 'forge' }] });
    for (const state of [s, charge(s, [0, 1])]) {
      const legal = legalCommands(state, 0, c);
      expect(legal.length).toBeGreaterThan(10);
      for (const cmd of legal) expect(of(advance(state, [cmd], c).events, 'commandRejected')).toEqual([]);
    }
    expect(advance(s, [], c).state.tick).toBe(1);
  });
  it('ARCH-4 query.hitPreview gives the number the sim then deals', () => {
    const { s, c } = battle();
    expect(query.hitPreview(s, 0, 0, 1)!.damage).toBe(2300);
    const r = run(s, c, 80);
    expect(of(r.ev, 'damage').find((e) => e.slot === 0)!.amount).toBe(2300);
    expect(query.secondsToReady(s, mem(s, 0))).toBe(4);
  });
  it('ARCH-5 the state is plain JSON and round-trips', () => {
    const s0 = createBattle({ encounterId: 'quest-mixed', seed: 3, parties: [{ members: ['ishara', 'maelis', 'oren', 'kestrel', 'aurelle', 'vesk'], main: 'forge', subs: ['archer'] }] });
    const { s } = run(s0, content, 300);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it('ARCH-6 the same seed and commands give the same battle; another seed gives another', () => {
    const mk = (seed: number) => run(createBattle({ encounterId: 'quest-jackals', seed, parties: [{ members: ['ishara', 'junia', 'oren', 'kestrel'] }] }), content, 400, [KINDLE]).s;
    expect(JSON.stringify(mk(5))).toBe(JSON.stringify(mk(5)));
    expect(JSON.stringify(mk(5).enemies)).not.toBe(JSON.stringify(mk(6).enemies));
  });
  it('ARCH-7 rolls and damage are events that carry their breakdown', () => {
    const { s, c } = battle();
    const { ev } = run(s, c, 80);
    const atk = of(ev, 'attack').find((e) => e.slot === 0)!;
    expect(atk).toMatchObject({ hits: 1, triple: 0, double: 0 });
    expect(typeof atk.tripleRoll).toBe('number');
    expect(of(ev, 'damage').find((e) => e.slot === 0)).toMatchObject({ atk: 23000, mult: 1, atkMod: 1, defMod: 1, elementMod: 1, crit: false, variance: 1, src: 'attack' });
  });
  it('ARCH-8 the state logs accepted commands with tick and party; rejected ones are not logged', () => {
    const { s, c } = battle();
    const hold: Command = { type: 'setHold', on: true };
    const r = run(s, c, 3, [hold, { type: 'fireZenith', slot: 0 }]);
    expect(r.s.log).toEqual([[0, 0, hold]]);
  });
  it('ARCH-9 AI parties and enemies act inside advance with no commands from outside', () => {
    const { s, c } = battle({ kind: 'raid', parties: [{ members: ['ishara'] }, { members: ['junia', 'kestrel'] }] });
    const r = run(s, c, 200);
    expect(r.s.parties[1]!.stats.damage).toBeGreaterThan(0);
    expect(of(r.ev, 'skillUsed').some((e) => e.party === 1)).toBe(true);
  });
});

describe('time', () => {
  it('TIME-1 commands resolve before actions in the same tick', () => {
    const { s, c } = battle();
    const at79 = run(s, c, 79).s;
    const r = advance(at79, [KINDLE], c);
    expect(of(r.events, 'damage')[0]!.amount).toBe(3220); // 23000 x 1.4 / 10
  });
  it('TIME-2 Focus is a client feature: the slow factor does not change the sim', () => {
    const a = run(battle({ tuning: { 'time.focusSlowFactor': 1 } }).s, content, 300).s;
    const b = run(battle({ tuning: { 'time.focusSlowFactor': 0.25 } }).s, content, 300).s;
    expect(a.enemies).toEqual(b.enemies);
    expect(a.parties).toEqual(b.parties);
  });
  it('TIME-3 END-3 INV-5 reaching the time limit is a defeat', () => {
    const { s, c } = battle({ tuning: { 'limit.questSec': 2 } });
    const r = run(s, c, 60);
    expect(r.s.tick).toBe(40);
    expect(r.s.over).toBe('defeat');
    expect(r.s.overReason).toMatch(/time limit/);
    const raid = battle({ kind: 'raid', tuning: { 'limit.raidSec': 3 } });
    expect(raid.s.limitTicks).toBe(60);
  });
});

describe('units and the action gauge', () => {
  it('UNIT-1 UNIT-2 only front members fill gauges, act and gain bar', () => {
    const { s, c } = battle({ parties: [{ members: ['ishara', 'junia', 'oren', 'kestrel', 'aurelle', 'vesk'] }] });
    const r = run(s, c, 200).s;
    for (const m of r.parties[0]!.members.filter((q) => q.pos === 'back')) expect([m.gauge, m.bar]).toEqual([0, 0]);
    expect(mem(r, 0)).toMatchObject({ element: 'ember', maxHp: 7800, atk: 23000, def: 10, spd: 100 });
    expect(mem(r, 0).bar).toBeGreaterThan(0);
  });
  it('UNIT-3 ELM-1 six elements: a four-way wheel, and Dawn and Dusk beat each other', () => {
    expect(BEATS).toEqual({ ember: 'gale', gale: 'stone', stone: 'tide', tide: 'ember', dawn: 'dusk', dusk: 'dawn' });
  });
  it('ATB-1 starting gauges are rolled inside the start range', () => {
    const { s } = battle({ tuning: { 'atb.startGaugeMin': 0, 'atb.startGaugeMax': 300 } });
    const g = front(s.parties[0]!).map((m) => m.gauge);
    expect(g.every((v) => v >= 0 && v <= 300)).toBe(true);
    expect(new Set(g).size).toBeGreaterThan(1);
  });
  it('ATB-2 speed 100 is ready in 4 s; haste shortens it; a stunned unit does not fill', () => {
    const { s, c } = battle();
    expect(of(run(s, c, 79).ev, 'attack').filter((e) => e.slot === 0)).toEqual([]);
    expect(of(run(s, c, 80).ev, 'attack').filter((e) => e.slot === 0).length).toBe(1);
    const hasted = run(s, c, 80, [{ type: 'useSkill', slot: 1, skill: 2 }]); // Junia, haste 0.4
    expect(of(hasted.ev, 'attack').find((e) => e.slot === 1)!.tick).toBe(51);
    expect(of(run(s, c, 80).ev, 'attack').find((e) => e.slot === 1)!.tick).toBe(72);
    const stunned = edit(s, (n) => { mem(n, 0).effects.push({ id: 'stun:normal', kind: 'stun', mag: 1, ticks: 500, bracket: 'normal', permanent: false, pulse: 0 }); });
    expect(mem(run(stunned, c, 50).s, 0).gauge).toBe(0);
  });
  it('ATB-3 acting empties the gauge', () => {
    const { s, c } = battle();
    expect(mem(run(s, c, 80).s, 0).gauge).toBe(0);
  });
});

describe('party actions', () => {
  it('ACT-1 a ready member fires its Zenith, else its queued strike, else waits if holding, else attacks', () => {
    const { s, c } = battle();
    const full = charge(s, [0]);
    const queued = edit(full, (n) => { mem(n, 0).queued = 1; });
    expect(advance(queued, [], c).events.map((e) => e.type)).toContain('zenith');
    const held = edit(queued, (n) => { mem(n, 0).hold = true; });
    const r = advance(held, [], c);
    expect(of(r.events, 'skillUsed')[0]).toMatchObject({ skill: 'ishara.flurry' });
    expect(of(r.events, 'zenith')).toEqual([]);
    const waiting = edit(full, (n) => { mem(n, 0).hold = true; });
    const w = run(waiting, c, 5);
    expect(w.ev.filter((e) => e.slot === 0 && (e.type === 'attack' || e.type === 'zenith'))).toEqual([]);
    const plain = edit(s, (n) => { mem(n, 0).gauge = 1000; });
    expect(of(advance(plain, [], c).events, 'attack').length).toBe(1);
  });
  it('ACT-2 double and triple attacks roll per attack and are capped', () => {
    const hits = (tuning: Record<string, number>) => { const b = battle({ tuning }); return of(run(b.s, b.c, 80).ev, 'damage').filter((e) => e.slot === 0).length; };
    expect(hits({})).toBe(1);
    expect(hits({ 'attack.doubleRate': 1 })).toBe(2);
    expect(hits({ 'attack.tripleRate': 1 })).toBe(3);
    expect(hits({ 'attack.tripleRate': 1, 'attack.doubleRate': 1, 'attack.multiRateCap': 0 })).toBe(1);
  });
  it('ACT-3 with auto-attack off a ready member waits for a command', () => {
    const { s, c } = battle();
    const r = run(s, c, 120, [{ type: 'setAutoAttack', slot: 0, on: false }]);
    expect(of(r.ev, 'attack').filter((e) => e.slot === 0)).toEqual([]);
    expect(mem(r.s, 0).gauge).toBe(1000);
  });
});

describe('skills', () => {
  it('SKL-1 DMG-8 effects: heal (never above max HP), shield, bar gift', () => {
    const { s, c } = battle({ parties: [{ members: ['ishara', 'dob', 'maelis', 'oren'] }] });
    const hurt = edit(s, (n) => { mem(n, 0).hp = 1000; });
    const r = advance(hurt, [{ type: 'useSkill', slot: 1, skill: 1, ally: 0 }, { type: 'useSkill', slot: 3, skill: 0 }], c);
    expect(mem(r.state, 0).hp).toBe(2560); // 1000 + 20% of 7800
    expect(mem(r.state, 3).effects.find((e) => e.kind === 'shield')!.mag).toBe(3000);
    const r2 = advance(s, [{ type: 'useSkill', slot: 2, skill: 0 }, { type: 'useSkill', slot: 1, skill: 2, ally: 0 }], c);
    expect(front(r2.state.parties[0]!).every((m) => m.hp === m.maxHp)).toBe(true);
    expect(mem(r2.state, 0).bar).toBe(25);
  });
  it('SKL-2 an instant resolves at once, costs no action, goes on cooldown and locks the next instant for 0.3 s', () => {
    const { s, c } = battle();
    const r = advance(s, [KINDLE, BRAND], c);
    expect(of(r.events, 'skillUsed').map((e) => e.skill)).toEqual(['ishara.kindle']);
    expect(of(r.events, 'commandRejected')[0]!.reason).toMatch(/too soon/);
    expect(mem(r.state, 0).cds[0]).toBe(399);
    const later = run(s, c, 6, [KINDLE]).s;
    const again = advance(later, [BRAND, KINDLE], c);
    expect(of(again.events, 'skillUsed').map((e) => e.skill)).toEqual(['ishara.brand']);
    expect(of(again.events, 'commandRejected')[0]!.reason).toMatch(/cooldown/);
    expect(of(run(s, c, 80, [KINDLE]).ev, 'attack').find((e) => e.slot === 0)!.tick).toBe(79);
  });
  it('SKL-3 a strike commanded early is queued and replaces the next action; cancelQueue drops it', () => {
    const { s, c } = battle();
    const r = run(s, c, 80, [FLURRY]);
    expect(of(r.ev, 'skillQueued').length).toBe(1);
    expect(of(r.ev, 'attack').filter((e) => e.slot === 0)).toEqual([]);
    expect(of(r.ev, 'damage').filter((e) => e.slot === 0).map((e) => e.amount)).toEqual([2070, 2070, 2070, 2070]);
    const ready = edit(s, (n) => { mem(n, 0).gauge = 1000; mem(n, 0).autoAttack = false; });
    expect(of(advance(ready, [FLURRY], c).events, 'skillUsed').length).toBe(1);
    const q = advance(s, [FLURRY], c).state;
    const dropped = run(q, c, 79, [{ type: 'cancelQueue', slot: 0 }]);
    expect(of(dropped.ev, 'attack').filter((e) => e.slot === 0).length).toBe(1);
    expect(mem(advance(q, [FLURRY], c).state, 0).queued).toBe(1);
  });
  it('SKL-4 a cooldown starts when the skill resolves, not when it is queued', () => {
    const { s, c } = battle();
    expect(mem(run(s, c, 79, [FLURRY]).s, 0).cds[1]).toBe(0);
    expect(mem(run(s, c, 80, [FLURRY]).s, 0).cds[1]).toBe(200);
  });
  it('SKL-5 strike hits build the Zenith bar; an instant does not', () => {
    const { s, c } = battle();
    expect(mem(run(s, c, 80, [FLURRY]).s, 0).bar).toBe(32);
    expect(mem(run(s, c, 10, [KINDLE]).s, 0).bar).toBe(0);
  });
});
