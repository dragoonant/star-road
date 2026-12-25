import { describe, expect, it } from 'vitest';
import { advance, botCommands, DEFAULT_BEHAVIOR, front } from '../../src/engine/index';
import type { Behavior, Command, GameEvent, State } from '../../src/engine/index';
import { playOne } from '../../tools/sim';
import { battle, charge, edit, enemy, freeze, mem, of, run, until } from './helpers';

const zen = (ev: GameEvent[], party = 1) => of(ev, 'zenith').filter((e) => e.party === party);
const used = (ev: GameEvent[], party = 1) => of(ev, 'skillUsed').filter((e) => e.party === party).map((e) => e.skill);
const MODED = enemy({ id: 'moded', modeGauge: 1e12, specials: [{ id: 'sp', name: 'S', scope: 'raid', effects: [] }] });
const ascend = (s: State) => edit(s, (n) => { n.enemies[0]!.mode = 'ascendant'; n.enemies[0]!.modeGauge = 1e12; });
const eclipse = (s: State) => edit(s, (n) => { n.enemies[0]!.mode = 'eclipsed'; n.enemies[0]!.modeTicks = 400; });
function raid(behavior: Partial<Behavior> = {}, o: { enemies?: ReturnType<typeof enemy>[]; p1?: string[]; tuning?: Record<string, number> } = {}) {
  return battle({ kind: 'raid', enemies: o.enemies, tuning: o.tuning, parties: [{ members: ['ishara'] }, { members: o.p1 ?? ['aurelle', 'vesk', 'junia', 'dob'], behavior }] });
}

describe('raids', () => {
  it('RAID-1 up to four parties fight the same enemies', () => {
    const b = battle({ kind: 'raid', parties: [['ishara'], ['junia'], ['oren'], ['kestrel'], ['vesk']].map((members) => ({ members })) });
    expect(b.s.parties.map((p) => p.members[0]!.uid)).toEqual(['ishara', 'junia', 'oren', 'kestrel']);
  });
  it('RAID-2 commands act on the controlled party only; setBehavior may address any party', () => {
    const b = raid();
    const r = advance(b.s, [{ type: 'useSkill', slot: 0, skill: 0 }, { type: 'setBehavior', party: 1, behavior: { zenith: 'asap' } }, { type: 'setBehavior', party: 7, behavior: {} }], b.c);
    expect(used(r.events, 0)).toEqual(['ishara.kindle']);
    expect(r.state.parties[1]!.behavior.zenith).toBe('asap');
    expect(of(r.events, 'commandRejected')[0]!.reason).toBe('no such party');
    expect(r.state.log.map((l) => l[1])).toEqual([0, 0]);
  });
  it('RAID-3 when the controlled party is wiped, control passes after 1.5 s to the next living party and its behavior stops', () => {
    const blaster = enemy({ id: 'blaster', atk: 5000, spd: 100, skills: [{ id: 'aoe', name: 'Wave', scope: 'raid', effects: [{ type: 'damage', mult: 1 }] }], phases: [{ script: [{ use: 'aoe' }], specials: [] }] });
    const b = battle({ kind: 'raid', enemies: [blaster], tuning: { 'status.blind.missChance': 0 }, parties: [{ members: ['ishara'] }, { members: ['junia', 'kestrel'] }] });
    const s = edit(freeze(b.s), (n) => { mem(n, 0).hp = 1; });
    const r = until(s, b.c, (_, ev) => of(ev, 'partyWiped').length > 0); // the AI party may slow the enemy first
    const wipedAt = of(r.ev, 'partyWiped')[0]!.tick;
    expect(of(r.ev, 'partyWiped')[0]).toMatchObject({ party: 0 });
    expect(r.s.over).toBe('');
    expect(of(advance(r.s, [{ type: 'releaseZenith' }], b.c).events, 'commandRejected')[0]!.reason).toMatch(/wiped/);
    const t = run(r.s, b.c, 30);
    expect(of(t.ev, 'controlPassed')[0]).toMatchObject({ party: 1, tick: wipedAt + 30 });
    expect(t.s.controlled).toBe(1);
    expect(mem(t.s, 0, 1).hold).toBe(true); // set by its AI while it was an AI party
    const mine = run(t.s, b.c, 30, [{ type: 'setHold', on: false }]);
    expect(front(mine.s.parties[1]!).map((m) => m.hold)).toEqual([false, false]);
    expect(mine.s.log.at(-1)![1]).toBe(1);
  });
  it('RAID-4 the battle tracks damage, hits, debuffs, Zeniths, Conjunctions and cancels per party', () => {
    const b = raid({ zenith: 'asap' });
    const r = run(charge(charge(b.s, [0], 0), [0, 1], 1), b.c, 200);
    expect(r.s.parties[0]!.stats).toMatchObject({ zeniths: 1, conjunctions: 0, debuffs: 1, cancels: 0 });
    expect(r.s.parties[1]!.stats).toMatchObject({ zeniths: 2, conjunctions: 1 });
    for (const p of r.s.parties) { expect(p.stats.damage).toBeGreaterThan(0); expect(p.stats.hits).toBeGreaterThan(0); }
    expect(r.s.enemies[0]!.damageByParty).toEqual(r.s.parties.map((p) => p.stats.damage));
  });
});

describe('AI party behavior', () => {
  it('AIB-1 a behavior is plain JSON with defaults; setup and setBehavior change only the fields they name', () => {
    expect(DEFAULT_BEHAVIOR).toEqual({ zenith: 'chain', skills: 'onCooldown', heal: true, cancel: true, target: 'followPlayer' });
    const b = raid({ zenith: 'onEclipsed' });
    expect(b.s.parties[1]!.behavior).toEqual({ ...DEFAULT_BEHAVIOR, zenith: 'onEclipsed' });
    const two = battle({ kind: 'raid', enemies: [enemy({ id: 'a', hp: 5e8 }), enemy({ id: 'b', hp: 9e8 }), enemy({ id: 'c', hp: 9e8 })], parties: [{ members: ['ishara'] }, { members: ['junia'], behavior: { target: 'boss' } }, { members: ['oren'], behavior: { target: 'lowestHp' } }, { members: ['kestrel'] }] });
    const r = run(two.s, two.c, 3, [{ type: 'setTarget', enemy: 2 }]);
    expect(r.s.parties.map((p) => p.target)).toEqual([2, 1, 0, 2]);
  });
  it('AIB-2 an AI party decides every 0.5 s, from the state only, with no randomness', () => {
    const b = raid({}, { p1: ['maelis', 'dob'] });
    expect(botCommands(b.s, 1, DEFAULT_BEHAVIOR, b.c)).toEqual(botCommands(b.s, 1, DEFAULT_BEHAVIOR, b.c));
    const hurtAt5 = (tuning: Record<string, number>) => {
      const x = raid({}, { p1: ['maelis', 'dob'], tuning });
      const s = edit(run(x.s, x.c, 5).s, (n) => { mem(n, 1, 1).hp = 100; });
      const rng = [...s.rng];
      const r = run(s, x.c, 4);
      expect(r.s.rng).toEqual(rng); // deciding consumed no randomness
      return used(run(s, x.c, 100).ev).filter((k) => k === 'maelis.lowtide' || k === 'dob.hands').length;
    };
    expect(hurtAt5({})).toBeGreaterThan(0);
    expect(hurtAt5({ 'ai.decisionIntervalSec': 1000 })).toBe(0);
  });
  it('AIB-3 chain: members hold and release when three are ready, or when the oldest hold reaches 8 s', () => {
    const b = raid();
    const three = run(charge(b.s, [0, 1, 2], 1), b.c, 2);
    expect(zen(three.ev).length).toBe(3);
    const two = charge(b.s, [0, 1], 1);
    expect(zen(run(two, b.c, 150).ev)).toEqual([]);
    expect(zen(run(two, b.c, 175).ev).length).toBe(2);
    const small = raid({}, { p1: ['vesk', 'junia'] });
    expect(zen(run(charge(small.s, [0, 1], 1), small.c, 2).ev).length).toBe(2);
  });
  it('AIB-4 onEclipsed: members hold until the target is Eclipsed; without modes it behaves as chain', () => {
    const b = raid({ zenith: 'onEclipsed' }, { enemies: [MODED] });
    const waiting = run(charge(b.s, [0, 1, 2], 1), b.c, 100);
    expect(zen(waiting.ev)).toEqual([]);
    expect(zen(run(eclipse(waiting.s), b.c, 12).ev).length).toBe(3);
    expect(zen(run(waiting.s, b.c, 80).ev).length).toBe(3); // the 8 s maximum hold still applies
    const plain = raid({ zenith: 'onEclipsed' });
    expect(zen(run(charge(plain.s, [0, 1, 2], 1), plain.c, 2).ev).length).toBe(3);
  });
  it('AIB-5 saveForEclipsed: buffs and strikes wait for Eclipsed; healing does not wait', () => {
    const b = raid({ skills: 'saveForEclipsed' }, { enemies: [MODED], p1: ['aurelle', 'vesk', 'maelis'] });
    expect(used(run(b.s, b.c, 12).ev)).toContain('aurelle.office'); // in Normal mode nothing waits
    const waiting = run(ascend(b.s), b.c, 100);
    expect(used(waiting.ev)).toEqual([]);
    expect(used(run(eclipse(waiting.s), b.c, 12).ev)).toContain('aurelle.office');
    const hurt = edit(waiting.s, (n) => { mem(n, 1, 1).hp = 100; });
    expect(used(run(hurt, b.c, 12).ev)).toEqual(['maelis.lowtide', 'maelis.rain']);
    const d = raid({ skills: 'saveForEclipsed' }, { enemies: [MODED], p1: ['oren', 'vesk'] });
    expect(used(run(ascend(d.s), d.c, 30).ev)).toEqual(['oren.stand', 'oren.hymn']); // defensive skills are never saved
  });
  it('AIB-6 heal on: a heal is used when a front member is at or below half HP', () => {
    const go = (heal: boolean, hp: number) => {
      const b = raid({ heal }, { p1: ['maelis', 'dob', 'junia'] });
      return used(run(edit(b.s, (n) => { mem(n, 2, 1).hp = hp; }), b.c, 12).ev).filter((k) => k === 'maelis.lowtide' || k === 'dob.hands').length;
    };
    expect(go(true, 3800)).toBeGreaterThan(0); // exactly half of 7600
    expect(go(true, 3900)).toBe(0);
    expect(go(false, 100)).toBe(0);
  });
  it('AIB-7 cancel on: during a cast with a cancel condition the party spends what advances it, ignoring the waits', () => {
    const casting = (kind: 'zeniths' | 'debuffs', behavior: Partial<Behavior>, p1: string[]) => {
      const b = raid(behavior, { enemies: [MODED], p1 });
      return { b, s: edit(ascend(charge(b.s, [0], 1)), (n) => { n.enemies[0]!.cast = { special: 'sp', ticksLeft: 300, total: 300, kind, need: 9, progress: 0, forced: false }; }) };
    };
    const z = casting('zeniths', { zenith: 'onEclipsed' }, ['vesk', 'junia']);
    expect(zen(run(z.s, z.b.c, 2).ev).length).toBe(1);
    const off = casting('zeniths', { zenith: 'onEclipsed', cancel: false }, ['vesk', 'junia']);
    expect(zen(run(off.s, off.b.c, 50).ev)).toEqual([]);
    const d = casting('debuffs', { skills: 'saveForEclipsed', zenith: 'onEclipsed' }, ['kestrel', 'aurelle']);
    const r = run(edit(d.s, (n) => { mem(n, 0, 1).bar = 0; }), d.b.c, 12);
    expect(used(r.ev).sort()).toEqual(['kestrel.dust', 'kestrel.hamstring']);
    expect(r.s.enemies[0]!.cast!.progress).toBe(of(r.ev, 'statusRoll').filter((e) => e.landed).length);
  });
});

describe('battle end and invariants', () => {
  it('END-1 END-4 victory when every enemy is down; afterwards the state does not change and commands are rejected', () => {
    const b = battle({ enemies: [enemy({ id: 'weak', hp: 2000 })], parties: [{ members: ['ishara'] }] });
    const r = run(b.s, b.c, 100);
    expect([r.s.over, r.s.tick]).toEqual(['victory', 80]);
    expect(of(r.ev, 'battleOver')).toEqual([{ type: 'battleOver', tick: 80, result: 'victory', reason: 'every enemy is down' }]);
    const after = advance(r.s, [], b.c);
    expect(after.state).toBe(r.s);
    expect(after.events).toEqual([]);
    const cmd: Command = { type: 'setHold', on: true };
    expect(of(advance(r.s, [cmd], b.c).events, 'commandRejected')[0]!.reason).toBe('the battle is over');
  });
  it('INV-1 INV-2 INV-4 INV-6 a whole bot-played quest and a raid keep every invariant, round-trip and replay from their logs', () => {
    const quest = playOne({ encounterId: 'quest-mixed', seed: 11, parties: [{ members: ['ishara', 'maelis', 'oren', 'kestrel', 'aurelle', 'vesk'], main: 'forge', subs: ['cupbearer', 'archer'] }] });
    expect(quest.failures).toEqual([]);
    expect(quest.state.over).not.toBe('');
    expect(quest.state.log.length).toBeGreaterThan(20);
    const big = playOne({ encounterId: 'raid-vhal', seed: 12, tuning: { 'limit.raidSec': 120 }, parties: [{ members: ['ishara', 'maelis', 'oren', 'kestrel'], main: 'forge' }, { members: ['aurelle', 'vesk', 'junia', 'dob'], main: 'shieldbearer' }] });
    expect(big.failures).toEqual([]);
    expect(big.state.over).toBe('defeat'); // two minutes is not enough: the limit ends it (INV-5)
  });
});
