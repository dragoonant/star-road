import { describe, expect, it } from 'vitest';
import { advance, content, createBattle, front, query } from '../../src/engine/index';
import type { Command, Effect, EnemyDef, StatusKind } from '../../src/engine/index';
import { battle, charge, edit, enemy, freeze, HITTER, mem, of, run } from './helpers';

const fx = (kind: StatusKind, mag: number, ticks = 1000, extra: Partial<Effect> = {}): Effect =>
  ({ id: `${kind}:normal`, kind, mag, ticks, bracket: 'normal', permanent: false, pulse: 0, ...extra });
const SOLO = [{ members: ['ishara'] }];
const special = (o: Partial<EnemyDef['specials'][number]> = {}): EnemyDef['specials'][number] =>
  ({ id: 'sp', name: 'Special', scope: 'party', castSec: 1, effects: [{ type: 'damage', mult: 1 }], ...o });

describe('targeting', () => {
  it('TGT-1 single-target actions hit the party target; when it dies the target moves to the lowest living index', () => {
    const b = battle({ enemies: [enemy({ id: 'a', hp: 2000 }), enemy({ id: 'b' })] });
    const r = run(b.s, b.c, 80);
    expect(of(r.ev, 'enemyDied')[0]).toMatchObject({ enemy: 0 });
    expect(r.s.parties[0]!.target).toBe(1);
    expect(of(advance(r.s, [{ type: 'setTarget', enemy: 0 }], b.c).events, 'commandRejected').length).toBe(1);
    const other = run(b.s, b.c, 80, [{ type: 'setTarget', enemy: 1 }]);
    expect(of(other.ev, 'damage').every((e) => e.enemy === 1)).toBe(true);
  });
  it('TGT-2 TGT-3 an enemy picks a party by damage share, then a front member of it', () => {
    const b = battle({ kind: 'raid', enemies: [HITTER], parties: [{ members: ['ishara', 'oren'] }, { members: ['junia', 'kestrel'] }] });
    const even = of(run(freeze(b.s), b.c, 80).ev, 'targetRoll');
    expect(even.map((e) => [e.what, e.weights])).toEqual([['party', [1, 1]], ['member', [1, 1]]]);
    const skew = edit(freeze(b.s), (n) => { n.enemies[0]!.damageByParty = [300, 100]; });
    expect(of(run(skew, b.c, 80).ev, 'targetRoll')[0]!.weights).toEqual([2.5, 1.5]);
  });
  it('TGT-4 an area action hits one party or every party, as its scope says', () => {
    const count = (scope: 'party' | 'raid') => {
      const e = enemy({ id: 'aoe', atk: 5000, spd: 100, pips: 1, specials: [special({ scope })], phases: [{ script: [], specials: ['sp'] }] });
      const b = battle({ kind: 'raid', enemies: [e], parties: [{ members: ['ishara', 'oren', 'vesk'] }, { members: ['junia', 'kestrel'] }] });
      const r = run(freeze(b.s), b.c, 400); // the AI party may slow the enemy, so allow time
      const at = of(r.ev, 'specialResolved')[0]!.tick;
      return of(r.ev, 'damage').filter((d) => d.tick === at).map((d) => d.party);
    };
    expect(count('raid').sort()).toEqual([0, 0, 0, 1, 1]);
    const one = count('party');
    expect(new Set(one).size).toBe(1);
    expect([2, 3]).toContain(one.length);
  });
});

describe('enemies', () => {
  it('ENM-1 a ready enemy uses the first script entry whose conditions hold, otherwise a basic attack', () => {
    const e = enemy({
      id: 's', atk: 1000, spd: 100,
      skills: [{ id: 'a', name: 'A', scope: 'single', effects: [{ type: 'damage', mult: 2 }] }, { id: 'buff', name: 'Buff', scope: 'self', effects: [{ type: 'status', kind: 'atkUp', mag: 0.5, durationSec: 60 }] }],
      phases: [{ script: [{ when: { everyN: 3 }, use: 'a' }, { when: { noBuff: 'atkUp' }, use: 'buff' }, { when: { hpBelow: 0.5 }, use: 'a' }], specials: [] }],
    });
    const b = battle({ enemies: [e] });
    const r = run(freeze(b.s), b.c, 330);
    expect(of(r.ev, 'enemyAction').map((x) => x.skill)).toEqual(['buff', 'attack', 'a', 'attack']);
    expect(of(r.ev, 'damage').map((d) => d.amount)).toContain(300); // 1000 x 2 x 1.5 / 10 on a defence-10 member
    const low = run(edit(freeze(b.s), (n) => { n.enemies[0]!.hp = 100; n.enemies[0]!.effects.push(fx('atkUp', 0.1)); }), b.c, 80);
    expect(of(low.ev, 'enemyAction')[0]!.skill).toBe('a');
  });
  it('ENM-2 enemy state is built from its data: stats, pips, mode gauge, resistances', () => {
    const s = createBattle({ encounterId: 'raid-vhal', seed: 1, parties: [{ members: ['ishara'] }] });
    const d = content.enemies['vhal']!;
    expect(s.enemies[0]).toMatchObject({ id: 'vhal', element: 'gale', hp: d.hp, maxHp: d.hp, atk: d.atk, def: d.def, spd: d.spd, maxPips: 4, modeMax: d.modeGauge, resist: { slow: 0.3, blind: 0.3 }, phase: 0 });
    expect(s.kind).toBe('raid');
  });
  it('ENM-3 triggers fire once, highest threshold first: element, stats, cleanse, phase, forced special', () => {
    const two = enemy({ id: 't', hp: 4000, atk: 100, triggers: [{ hpPct: 0.5, atkMult: 2 }, { hpPct: 0.8, element: 'gale' }] });
    const b = battle({ enemies: [two], parties: SOLO });
    const r = run(b.s, b.c, 80);
    expect(of(r.ev, 'trigger').map((e) => e.hpPct)).toEqual([0.8, 0.5]);
    expect(r.s.enemies[0]).toMatchObject({ atk: 200, element: 'gale', fired: [1, 0] });
    const phased = enemy({ id: 'p', hp: 1e6, pips: 3, specials: [special({ castSec: 2 })], phases: [{ script: [], specials: [] }, { script: [], specials: ['sp'] }], triggers: [{ hpPct: 0.999, phase: 1, cleanse: true, special: 'sp' }] });
    const p = battle({ enemies: [phased], parties: SOLO });
    const st = edit(p.s, (n) => { n.enemies[0]!.pips = 1; n.enemies[0]!.effects.push(fx('defDown', 0.01), fx('atkUp', 0.1)); });
    const hit = run(st, p.c, 80);
    expect(hit.s.enemies[0]).toMatchObject({ phase: 1, pips: 1 });
    expect(hit.s.enemies[0]!.effects.map((e) => e.kind)).toEqual(['atkUp']);
    expect(of(hit.ev, 'castStarted')[0]).toMatchObject({ forced: true, special: 'sp' });
    const after = run(hit.s, p.c, 400);
    expect(of(after.ev, 'specialResolved').length).toBe(1);
    expect(of(after.ev, 'trigger')).toEqual([]);
    expect(after.s.enemies[0]!.pips).toBe(1); // a forced special leaves pips unchanged
  });
});

describe('growth and scaling', () => {
  it('UNIT-4 SKL-6 a setup applies HP and attack multipliers and unlocks skills; a locked skill cannot be commanded', () => {
    const plain = battle({ parties: [{ members: ['ishara'] }] });
    const grown = battle({ parties: [{ members: ['ishara'], mods: { ishara: { hp: 1.5, atk: 2, skills: 2 } } }] });
    expect([mem(plain.s, 0).maxHp, mem(plain.s, 0).atk, mem(plain.s, 0).cds.length]).toEqual([7800, 23000, 3]);
    expect([mem(grown.s, 0).maxHp, mem(grown.s, 0).hp, mem(grown.s, 0).atk, mem(grown.s, 0).cds.length]).toEqual([11700, 11700, 46000, 2]);
    expect(of(advance(grown.s, [{ type: 'useSkill', slot: 0, skill: 2 }], grown.c).events, 'commandRejected')[0]!.reason).toBe('no such skill');
    expect(of(run(grown.s, grown.c, 80).ev, 'damage')[0]!.amount).toBe(4600);
  });
  it('ENM-5 a setup scales enemy HP, mode gauge and attack, summoned enemies included', () => {
    const boss = enemy({ id: 'boss', hp: 4000, atk: 1000, modeGauge: 500, triggers: [{ hpPct: 0.99, summon: ['add'] }] });
    const b = battle({ enemies: [boss], parties: SOLO });
    b.c.enemies['add'] = enemy({ id: 'add', hp: 2000, atk: 300 });
    const s = createBattle({ ...b.s.setup, scale: { hp: 2, atk: 1.5 } }, b.c);
    expect(s.enemies[0]).toMatchObject({ hp: 8000, maxHp: 8000, atk: 1500, modeMax: 1000 });
    const r = run(edit(s, (n) => { n.tuning = b.s.tuning; }), b.c, 80);
    expect(r.s.enemies[1]).toMatchObject({ id: 'add', maxHp: 4000, atk: 450 });
  });
});

describe('summons', () => {
  it('ENM-4 a trigger summons enemies with an empty gauge; they are targeted, hit by area actions and needed for victory', () => {
    const boss = enemy({ id: 'boss', hp: 4000, triggers: [{ hpPct: 0.9, summon: ['add', 'add', 'missing'] }] });
    const b = battle({ enemies: [boss], parties: SOLO });
    b.c.enemies['add'] = enemy({ id: 'add', name: 'Add', hp: 2000 });
    const r = run(b.s, b.c, 80);
    expect(of(r.ev, 'summoned').map((e) => [e.enemy, e.id, e.by])).toEqual([[1, 'add', 0], [2, 'add', 0]]);
    expect(r.s.enemies.map((e) => [e.index, e.id, e.gauge, e.pips, e.damageByParty])).toEqual([[0, 'boss', 0, 0, [2300]], [1, 'add', 0, 0, [0]], [2, 'add', 0, 0, [0]]]);
    const killBoss = edit(r.s, (n) => { n.enemies[0]!.hp = 1; });
    const k = run(killBoss, b.c, 80);
    expect(k.s.enemies[0]!.dead).toBe(true);
    expect(k.s.over).toBe(''); // the summoned enemies still stand
    expect(k.s.parties[0]!.target).toBe(1);
    const end = run(edit(k.s, (n) => { n.enemies[1]!.hp = 1; n.enemies[2]!.hp = 1; }), b.c, 400);
    expect(end.s.over).toBe('victory');
  });
});

describe('Omens', () => {
  it('OMN-1 OMN-2 OMN-5 pips build per action; full pips start a telegraphed cast; the cast resolves and resets pips and gauge', () => {
    const b = battle({ enemies: [HITTER] });
    const s = freeze(b.s);
    expect(run(s, b.c, 80).s.enemies[0]!.pips).toBe(1);
    expect(run(s, b.c, 160).s.enemies[0]!.pips).toBe(2);
    const cast = run(s, b.c, 240);
    expect(of(cast.ev, 'castStarted')[0]).toMatchObject({ tick: 239, name: 'Big One', scope: 'party', castTicks: 40, cancel: { kind: 'hits', amount: 3 }, forced: false });
    expect(of(cast.ev, 'enemyAction').length).toBe(2);
    expect(query.cast(cast.s, b.c, cast.s.enemies[0]!)).toMatchObject({ name: 'Big One', secondsLeft: 2, cancelKind: 'hits', need: 3, progress: 0 });
    expect(query.secondsToReady(cast.s, cast.s.enemies[0]!)).toBe(0);
    const mid = run(cast.s, b.c, 39);
    expect(mid.ev.filter((e) => e.type === 'enemyAction' || e.type === 'specialResolved')).toEqual([]);
    const done = run(mid.s, b.c, 1);
    expect(of(done.ev, 'specialResolved')[0]).toMatchObject({ skill: 'sp' });
    expect(of(done.ev, 'damage').map((d) => d.amount).sort()).toEqual([1000, 1000, 1000, 714]);
    expect(done.s.enemies[0]).toMatchObject({ pips: 0, gauge: 0, cast: null });
  });
  it('OMN-3 OMN-4 meeting the cancel condition during the cast cancels the special, resets pips and staggers the enemy', () => {
    const b = battle({ enemies: [HITTER] });
    const cast = run(freeze(b.s), b.c, 240).s;
    const ready = edit(cast, (n) => { mem(n, 0).gauge = 1000; });
    const r = advance(ready, [{ type: 'useSkill', slot: 0, skill: 1 }], b.c); // four hits
    expect(of(r.events, 'specialCancelled')[0]).toMatchObject({ enemy: 0, special: 'sp', party: 0 });
    expect(r.state.enemies[0]).toMatchObject({ cast: null, pips: 0, stagger: 39 }); // 40 ticks, one already counted this tick
    expect(r.state.parties[0]!.stats.cancels).toBe(1);
    const quiet = run(r.state, b.c, 38);
    expect(quiet.ev.filter((e) => e.type === 'enemyAction' || e.type === 'specialResolved')).toEqual([]);
    for (const kind of ['hits', 'damage', 'debuffs', 'zeniths'] as const) {
      const e = enemy({ id: 'c', hp: 1e9, pips: 1, specials: [special({ castSec: 5, cancel: { kind, amount: 1 } })], phases: [{ script: [], specials: ['sp'] }] });
      const k = battle({ enemies: [e], parties: SOLO });
      const casting = edit(charge(k.s, [0]), (n) => { n.enemies[0]!.cast = { special: 'sp', ticksLeft: 100, total: 100, kind, need: 1, progress: 0, forced: false }; });
      expect(of(advance(casting, [], k.c).events, 'specialCancelled').length, kind).toBe(1); // one Zenith is a hit, damage, a burn and a Zenith
    }
  });
  it('OMN-6 stall removes pips, never below 0, and does nothing during a cast', () => {
    const b = battle({ enemies: [HITTER] });
    const pin: Command = { type: 'useSkill', slot: 2, skill: 2 };
    const one = run(freeze(b.s), b.c, 80).s;
    expect(advance(one, [pin], b.c).state.enemies[0]!.pips).toBe(0);
    expect(advance(freeze(b.s), [pin], b.c).state.enemies[0]!.pips).toBe(0);
    const cast = run(freeze(b.s), b.c, 240).s;
    expect(advance(cast, [pin], b.c).state.enemies[0]).toMatchObject({ pips: 2 });
    expect(advance(cast, [pin], b.c).state.enemies[0]!.cast).not.toBeNull();
  });
});

describe('modes', () => {
  const moded = (o: Partial<EnemyDef> = {}) => enemy({ id: 'm', modeGauge: 5000, ...o });
  it('MOD-1 MOD-2 an enemy with a mode gauge starts Normal at 0 and becomes Ascendant when damage fills it', () => {
    const b = battle({ enemies: [moded()], parties: SOLO });
    expect(query.mode(b.s, b.s.enemies[0]!)).toEqual({ mode: 'normal', fraction: 0, secondsLeft: 0 });
    expect(run(b.s, b.c, 160).s.enemies[0]).toMatchObject({ mode: 'normal', modeGauge: 4600 });
    const r = run(b.s, b.c, 240);
    expect(r.s.enemies[0]).toMatchObject({ mode: 'ascendant', modeGauge: 5000 });
    expect(of(r.ev, 'modeChanged')[0]).toMatchObject({ mode: 'ascendant' });
    const none = battle({ parties: SOLO });
    expect(run(none.s, none.c, 240).s.enemies[0]).toMatchObject({ mode: 'normal', modeGauge: 0 });
  });
  it('MOD-3 OMN-1 Ascendant: attack x1.3, action gauge x1.25, two pips per action', () => {
    const b = battle({ enemies: [moded({ atk: 5000, spd: 100, pips: 4, modeGauge: 1e9 })], tuning: { 'status.taunt.hostilityMult': 1e9 } });
    const s = edit(freeze(b.s), (n) => { n.enemies[0]!.mode = 'ascendant'; n.enemies[0]!.modeGauge = 1e9; mem(n, 0).effects.push(fx('taunt', 1)); });
    expect(query.secondsToReady(s, s.enemies[0]!)).toBe(3.2);
    const r = run(s, b.c, 64);
    expect(of(r.ev, 'damage')[0]).toMatchObject({ tick: 63, amount: 650 });
    expect(r.s.enemies[0]!.pips).toBe(2);
  });
  it('MOD-4 in Ascendant damage drains the gauge, Zenith damage at x1.5; empty means Eclipsed', () => {
    const b = battle({ enemies: [moded({ modeGauge: 20000 })], parties: SOLO });
    const s = edit(charge(b.s, [0]), (n) => { n.enemies[0]!.mode = 'ascendant'; n.enemies[0]!.modeGauge = 20000; });
    const z = advance(s, [], b.c).state;
    expect(z.enemies[0]!.modeGauge).toBe(4475); // 20000 - 10350 x 1.5
    const a = run(z, b.c, 80);
    expect(a.s.enemies[0]!.modeGauge).toBe(2175); // burn pulses in between do not move it (MOD-6)
    expect(run(a.s, b.c, 80).s.enemies[0]!.mode).toBe('eclipsed');
  });
  it('MOD-5 Eclipsed for 12 s: the cast is cancelled, gauge and pips freeze, damage taken x1.25, then Normal at 0', () => {
    const e = moded({ atk: 5000, spd: 100, pips: 3, specials: [special()], phases: [{ script: [], specials: ['sp'] }] });
    const b = battle({ enemies: [e], parties: SOLO });
    const s = edit(b.s, (n) => {
      const en = n.enemies[0]!;
      en.mode = 'ascendant'; en.modeGauge = 100; en.pips = 1; en.gauge = 500;
      en.cast = { special: 'sp', ticksLeft: 500, total: 500, kind: '', need: 0, progress: 0, forced: false };
      mem(n, 0).gauge = 1000;
    });
    const r = advance(s, [], b.c);
    expect(r.state.enemies[0]).toMatchObject({ mode: 'eclipsed', cast: null, stagger: 0, modeGauge: 0, pips: 1, gauge: 500 });
    expect(query.mode(r.state, r.state.enemies[0]!).secondsLeft).toBe(12);
    const during = run(r.state, b.c, 239);
    expect(during.s.enemies[0]).toMatchObject({ mode: 'eclipsed', pips: 1, gauge: 500 });
    expect(of(during.ev, 'damage').filter((d) => d.src === 'attack').every((d) => d.amount === 2875)).toBe(true);
    expect(during.ev.filter((x) => x.type === 'enemyAction' || x.type === 'castStarted')).toEqual([]);
    const back = run(during.s, b.c, 1);
    expect(of(back.ev, 'modeChanged')[0]).toMatchObject({ mode: 'normal' });
    expect(back.s.enemies[0]).toMatchObject({ mode: 'normal', modeGauge: 2300 }); // reset to 0, then Ishara's attack on the same tick refills it
  });
  it('MOD-6 damage-over-time pulses do not move the mode gauge', () => {
    const b = battle({ enemies: [moded()] });
    const s = edit(freeze(b.s), (n) => { n.enemies[0]!.effects.push(fx('burn', 1, 100, { pulse: 20 })); });
    const r = run(s, b.c, 45);
    expect(of(r.ev, 'damage').length).toBe(2);
    expect(r.s.enemies[0]!.modeGauge).toBe(0);
  });
});

describe('knock-outs', () => {
  const KILLER = enemy({ id: 'killer', atk: 1e8, spd: 100 });
  it('KO-1 KO-2 a knocked-out member leaves the front and loses timed effects; after 1 s the first reserve steps in with an empty gauge', () => {
    const b = battle({ enemies: [KILLER], parties: [{ members: ['ishara', 'junia', 'oren', 'kestrel', 'aurelle', 'vesk'], main: 'forge' }] });
    const s = edit(freeze(b.s), (n) => { for (const m of n.parties[0]!.members) { m.effects.push(fx('defUp', 0.1)); m.queued = 0; if (m.pos === 'back') { m.bar = 40; m.gauge = 300; } } });
    const r = run(s, b.c, 80);
    const ko = of(r.ev, 'knockedOut')[0]!;
    const fallen = r.s.parties[0]!.members.find((m) => m.uid === ko.uid)!;
    expect(fallen).toMatchObject({ pos: 'fallen', hp: 0, queued: -1 });
    expect(fallen.effects.map((e) => e.permanent)).toEqual([true]);
    expect(front(r.s.parties[0]!).length).toBe(3);
    expect(of(run(r.s, b.c, 19).ev, 'swappedIn')).toEqual([]);
    const sw = run(r.s, b.c, 20);
    expect(of(sw.ev, 'swappedIn')[0]).toMatchObject({ uid: 'aurelle', slot: ko.slot });
    expect(mem(sw.s, ko.slot as number)).toMatchObject({ uid: 'aurelle', gauge: 0, bar: 40 });
  });
  it('KO-3 END-2 a party with nobody left is wiped, its open window closes with what it has, and all parties wiped is a defeat', () => {
    const b = battle({ enemies: [KILLER], parties: SOLO });
    const s = edit(freeze(b.s), (n) => { n.parties[0]!.window = { ticksLeft: 500, links: [{ uid: 'ishara', damage: 1000, element: 'ember' }, { uid: 'x', damage: 1000, element: 'ember' }], target: 0 }; });
    const r = run(s, b.c, 80);
    expect(of(r.ev, 'partyWiped').length).toBe(1);
    expect(of(r.ev, 'damage').find((d) => d.src === 'conjunction')!.amount).toBe(500);
    expect(r.s.parties[0]).toMatchObject({ wiped: true, window: null });
    expect([r.s.over, r.s.overReason]).toEqual(['defeat', 'every party is wiped']);
  });
  it('KO-4 revive returns a fallen member to an empty front slot at the stated HP', () => {
    const b = battle({ parties: [{ members: ['aurelle', 'ishara'] }] });
    const s = edit(b.s, (n) => { const m = n.parties[0]!.members[1]!; m.pos = 'fallen'; m.hp = 0; });
    const r = advance(s, [{ type: 'useSkill', slot: 0, skill: 2 }], b.c);
    expect(of(r.events, 'revived')[0]).toMatchObject({ uid: 'ishara', pos: 'front', slot: 1 });
    expect(mem(r.state, 1)).toMatchObject({ uid: 'ishara', hp: 3120 });
  });
});

describe('constellations', () => {
  const firstHit = (main?: string) => { const b = battle({ parties: [{ members: ['ishara', 'junia', 'oren', 'kestrel', 'aurelle'], main }] }); return { b, hit: of(run(b.s, b.c, 80).ev, 'damage').find((e) => e.slot === 0)!.amount }; };
  it('CST-1 a party brings one main and up to four subs', () => {
    const b = battle({ parties: [{ members: ['ishara'], main: 'forge', subs: ['shieldbearer', 'cupbearer', 'archer', 'forge', 'cupbearer', 'nope'] }] });
    expect(b.s.parties[0]!.constellations.map((k) => k.id)).toEqual(['forge', 'shieldbearer', 'cupbearer', 'archer', 'forge']);
    expect(battle().s.parties[0]!.constellations).toEqual([{ id: '', cd: 0 }]);
  });
  it('CST-2 the main aura is a permanent effect on the whole party from the first tick', () => {
    expect(firstHit().hit).toBe(2300);
    const { b, hit } = firstHit('forge');
    expect(hit).toBe(2760);
    expect(b.s.parties[0]!.members.every((m) => m.effects.some((e) => e.permanent && e.kind === 'atkUp' && e.bracket === 'elemental'))).toBe(true);
  });
  it('CST-3 subs are locked for the first 20 s, each has its own cooldown, and any invoke locks the party for 10 s', () => {
    const b = battle({ parties: [{ members: ['ishara', 'oren'], main: 'forge', subs: ['shieldbearer', 'cupbearer'] }] });
    const main: Command = { type: 'invoke', index: 0 }, sub1: Command = { type: 'invoke', index: 1 }, sub2: Command = { type: 'invoke', index: 2 };
    const r = advance(b.s, [sub1, main, main], b.c);
    expect(of(r.events, 'commandRejected').map((e) => e.reason)).toEqual(['that constellation is not ready', 'that constellation is not ready']);
    expect(of(r.events, 'invoked').map((e) => e.id)).toEqual(['forge']);
    expect(r.state.parties[0]!.constellations[0]!.cd).toBe(1199);
    const later = run(r.state, b.c, 400).s;
    const r2 = advance(later, [sub1, sub2], b.c);
    expect(of(r2.events, 'invoked').map((e) => e.id)).toEqual(['shieldbearer']);
    expect(of(r2.events, 'commandRejected')[0]!.reason).toBe('the party invoked too recently');
    expect(mem(r2.state, 0).effects.find((e) => e.kind === 'shield')!.mag).toBe(2500);
    expect(of(advance(run(r2.state, b.c, 199).s, [sub2], b.c).events, 'invoked').length).toBe(1);
  });
});
