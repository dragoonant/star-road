import { describe, expect, it } from 'vitest';
import { advance, createBattle } from '../../src/engine/index';
import type { State } from '../../src/engine/index';
import * as M from '../../src/meta/index';
import type { Profile } from '../../src/meta/index';

// A fixed Road and fixed growth numbers, so retuning the game's data does not move these tests.
const node = (id: string, name: string, encounterId: string, hp: number, atk: number, first: number, stardust: number, xp: number, glass: number, unlock?: string): M.NodeDef => ({ id, name, encounterId, scale: { hp, atk }, first, stardust, xp, glass, ...(unlock ? { unlock } : {}) });
const C: M.MetaContent = {
  ...M.metaContent,
  tuning: { ...M.metaContent.tuning, 'col.statPerLevel': 0.02, 'camp.taskDust': 150 },
  road: {
    ...M.metaContent.road,
    chapters: [node('ch1', 'Glass on the Road', 'quest-jackals', 1, 1, 600, 40, 120, 20), node('ch2', 'Requiem Lanterns', 'quest-moths', 1, 1, 600, 40, 150, 20), node('ch3', 'The Slag Ford', 'quest-tortoise', 1, 1, 700, 50, 180, 25), node('ch4', 'The Glass Pack', 'quest-pack', 1.2, 1.1, 700, 50, 220, 25),
      node('ch5', 'Three Lights Out', 'quest-mixed', 1.3, 1.2, 800, 60, 260, 30), node('ch6', 'Loose Strings', 'quest-wisps', 1.6, 1.4, 800, 60, 300, 30), node('ch7', 'Two Mountains Walking', 'quest-ford2', 1.8, 1.5, 900, 70, 360, 35), node('ch8', 'The Last Mile Marker', 'quest-mixed', 2.4, 1.8, 1200, 80, 420, 40)],
    board: [node('bd-drill', 'Lantern Drill', 'quest-jackals', 1.2, 1, 0, 30, 320, 10, 'ch2'), node('bd-glass', 'Glass Gleaning', 'quest-pack', 1.4, 1.2, 0, 30, 120, 60, 'ch3'), node('bd-dust', 'Moth Sweeping', 'quest-moths', 1.6, 1.3, 0, 90, 150, 15, 'ch5')],
    sky: [node('sky-vhal-1', 'Vhal I', 'raid-vhal', 1, 1, 1500, 150, 500, 60, 'ch4'), node('sky-vhal-2', 'Vhal II', 'raid-vhal', 1.8, 1.4, 2000, 200, 800, 90, 'ch6'), node('sky-vhal-3', 'Vhal III', 'raid-vhal', 3, 1.9, 3000, 300, 1200, 120, 'ch8')],
  },
};
const fresh = (seed = 1): Profile => M.newProfile(C, seed);
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error((r as unknown as { reason: string }).reason); return r as Extract<T, { ok: true }>; };
const why = (r: { ok: boolean }): string => (r.ok ? 'ok' : (r as unknown as { reason: string }).reason);
const edit = (p: Profile, f: (q: Profile) => void): Profile => { const q = JSON.parse(JSON.stringify(p)) as Profile; f(q); return q; };
const ended = (p: Profile, nodeId: string, over: 'victory' | 'defeat', stats: Partial<State['parties'][0]['stats']> = {}): State => {
  const s = createBattle(ok(M.buildSetup(C, edit(p, (q) => { for (const n of [...C.road.chapters]) q.clears[n.id] = 1; }), nodeId, 3)).setup);
  s.over = over; Object.assign(s.parties[0]!.stats, stats);
  return s;
};

describe('profile', () => {
  it('PRF-1 PRF-2 a new profile is plain JSON with the starter kit placed and equipped', () => {
    const p = fresh();
    expect(p).toMatchObject({ game: 'star-road', version: 1, stardust: 3000, glass: 0, leagues: 0, draws: 0 });
    expect(Object.keys(p.pilgrims)).toEqual(['dob', 'tamsin', 'hesper', 'maelis', 'pell']);
    expect(p.parties.map((q) => q.members.length)).toEqual([5, 0, 0]);
    expect(p.parties[0]!.main).toBe('archer');
    expect(p.reliquary).toEqual([1, 2, 3, null, null, null, null, null, null, null]);
    expect(M.invariants(C, p)).toEqual([]);
  });
  it('PRF-3 unreadable, foreign, old or missing-content profiles are refused with a reason', () => {
    const text = (f: (q: any) => void): string => JSON.stringify(edit(fresh(), f as (q: Profile) => void));
    expect(why(M.readProfile(null, C))).toMatch(/no saved journey/);
    expect(why(M.readProfile('{{', C))).toMatch(/cannot be read/);
    expect(why(M.readProfile(text((q) => { q.game = 'x'; }), C))).toMatch(/another game/);
    expect(why(M.readProfile(text((q) => { q.version = 9; }), C))).toMatch(/version 9/);
    expect(why(M.readProfile(text((q) => { delete q.weapons; }), C))).toMatch(/incomplete/);
    expect(why(M.readProfile(text((q) => { q.pilgrims.ghost = q.pilgrims.dob; }), C))).toMatch(/pilgrim/);
    expect(why(M.readProfile(text((q) => { q.weapons[0].id = 'w-none'; }), C))).toMatch(/weapon/);
    expect(why(M.readProfile(text((q) => { q.constellations.push('none'); }), C))).toMatch(/constellation/);
    expect(ok(M.readProfile(JSON.stringify(fresh()), C)).profile).toEqual(fresh());
  });
});

describe('levels and uncaps', () => {
  it('LVL-1 LVL-2 experience raises levels at 100 x level each, up to the cap of 20 + 10 per uncap; the rest is dropped', () => {
    const p = fresh();
    const r = ok(M.finishBattle(C, p, 'ch1', ended(p, 'ch1', 'victory'))); // 120 xp
    expect(r.profile.pilgrims['dob']).toMatchObject({ level: 2, xp: 20 });
    expect(r.gains.levelUps).toContainEqual({ uid: 'dob', from: 1, to: 2 });
    const near = edit(p, (q) => { q.pilgrims['dob'] = { level: 19, xp: 1890, uncap: 0, stars: 0 }; q.pilgrims['pell'] = { level: 29, xp: 2890, uncap: 1, stars: 0 }; });
    const capd = ok(M.finishBattle(C, near, 'ch1', ended(near, 'ch1', 'victory'))).profile;
    expect(capd.pilgrims['dob']).toMatchObject({ level: 20, xp: 0 });
    expect(capd.pilgrims['pell']).toMatchObject({ level: 30, xp: 0 });
    expect([M.levelCap(C, 0), M.levelCap(C, 3)]).toEqual([20, 50]);
  });
  it('LVL-3 each level above 1 adds 2 percent of base HP and attack', () => {
    const p = edit(fresh(), (q) => { q.reliquary = q.reliquary.map(() => null); q.pilgrims['dob']!.level = 11; });
    expect(M.stats(C, p, 0, 'dob')).toMatchObject({ level: 11, levelMult: 1.2, atk: 1.2, hp: 1.2 });
  });
  it('UNC-1 UNC-2 a duplicate gives a star; uncap n costs n stars; stage 2 unlocks the fourth skill', () => {
    let p = edit(fresh(), (q) => { q.pilgrims['dob']!.stars = 3; });
    expect(M.stats(C, p, 0, 'dob').skills).toBe(3);
    p = ok(M.uncapPilgrim(C, p, 'dob')).profile;
    expect(p.pilgrims['dob']).toMatchObject({ uncap: 1, stars: 2 });
    expect(M.uncapCost(p, 'dob')).toBe(2);
    p = ok(M.uncapPilgrim(C, p, 'dob')).profile;
    expect(p.pilgrims['dob']).toMatchObject({ uncap: 2, stars: 0 });
    expect(M.stats(C, p, 0, 'dob').skills).toBe(4);
    expect(why(M.uncapPilgrim(C, p, 'dob'))).toMatch(/takes 3 stars; you have 0/);
    expect(why(M.uncapPilgrim(C, edit(p, (q) => { q.pilgrims['dob']!.uncap = 3; q.pilgrims['dob']!.stars = 9; }), 'dob'))).toMatch(/fully uncapped/);
    expect(why(M.uncapPilgrim(C, p, 'ishara'))).toMatch(/do not have/);
  });
});

describe('the Reliquary', () => {
  const armed = (): Profile => edit(fresh(), (q) => {
    q.weapons = [{ uid: 1, id: 'w-ember-r', level: 1, uncap: 0 }, { uid: 2, id: 'w-ember-r', level: 1, uncap: 0 }, { uid: 3, id: 'w-ember-sr', level: 5, uncap: 0 }, { uid: 4, id: 'w-ember-ssr', level: 1, uncap: 0 }, { uid: 5, id: 'w-tide-sr', level: 1, uncap: 0 }];
    q.reliquary = [1, 2, 3, 4, 5, null, null, null, null, null]; q.nextWeaponUid = 6; q.parties[0]!.main = '';
  });
  it('REL-1 ten shared slots; a weapon fills one slot at a time', () => {
    const p = armed();
    const r = ok(M.equip(C, p, 7, 1)).profile;
    expect(r.reliquary).toEqual([null, 2, 3, 4, 5, null, null, 1, null, null]);
    expect(ok(M.equip(C, r, 1, null)).profile.reliquary[1]).toBeNull();
    expect(why(M.equip(C, p, 10, 1))).toMatch(/no such slot/);
    expect(why(M.equip(C, p, 0, 99))).toMatch(/do not have/);
    expect(M.autoEquip(C, edit(p, (q) => { q.reliquary = q.reliquary.map(() => null); })).reliquary.slice(0, 5)).toEqual([4, 3, 5, 1, 2]);
  });
  it('REL-2 power is base x (1 + 5 percent per level above 1); total power adds attack and HP for everyone', () => {
    const p = armed();
    expect(M.weaponPower(C, p.weapons[2]!)).toBeCloseTo(70 * 1.2);
    const s = M.stats(C, p, 0, 'maelis'); // tide: only the tide weapon's skill applies
    expect(s.power).toBeCloseTo(40 + 40 + 84 + 110 + 70);
    expect(s.powerAtk).toBeCloseTo(1.344); expect(s.powerHp).toBeCloseTo(1.172);
    expect(s.atk).toBeCloseTo(1.344); expect(s.hp).toBeCloseTo(1.172 * 1.12);
  });
  it('REL-3 weapon skills apply to their own element; the same bracket adds, brackets multiply', () => {
    const s = M.stats(C, armed(), 0, 'dob'); // ember: two sigils 0.06, crest 0.07, relic 0.10
    expect(s.brackets).toEqual([{ bracket: 'sigil', stat: 'atk', sum: 0.12, boosted: false }, { bracket: 'crest', stat: 'atk', sum: 0.07, boosted: false }, { bracket: 'relic', stat: 'atk', sum: 0.1, boosted: false }]);
    expect(s.atk).toBeCloseTo(1.344 * 1.12 * 1.07 * 1.1);
    expect(s.hp).toBeCloseTo(1.172);
    expect(M.stats(C, armed(), 0, 'tamsin').brackets).toEqual([]); // stone: nothing of its element
  });
  it('REL-4 a main constellation of the pilgrim\'s element multiplies its sigil bracket by 1.5', () => {
    const p = edit(armed(), (q) => { q.constellations.push('forge'); q.parties[0]!.main = 'forge'; });
    const s = M.stats(C, p, 0, 'dob');
    expect(s.brackets[0]).toEqual({ bracket: 'sigil', stat: 'atk', sum: 0.18, boosted: true });
    expect(s.atk).toBeCloseTo(1.344 * 1.18 * 1.07 * 1.1);
    expect(M.stats(C, p, 1, 'dob').brackets[0]!.boosted).toBe(false); // party 2 has no main
  });
  it('REL-5 levels cost star-glass up to a cap; merging a copy raises the uncap and removes the copy', () => {
    let p = edit(armed(), (q) => { q.glass = 25; });
    p = ok(M.levelWeapon(C, p, 1)).profile; // 10
    expect([p.weapons[0]!.level, p.glass]).toEqual([2, 15]);
    expect(why(M.levelWeapon(C, p, 1))).toMatch(/takes 20 star-glass; you have 15/);
    expect(why(M.levelWeapon(C, edit(p, (q) => { q.weapons[0]!.level = 10; }), 1))).toMatch(/level cap/);
    expect(M.mergeable(p, 1).map((w) => w.uid)).toEqual([2]);
    const m = ok(M.mergeWeapon(C, p, 1, 2)).profile;
    expect(m.weapons.map((w) => w.uid)).toEqual([1, 3, 4, 5]);
    expect(m.weapons[0]).toMatchObject({ uncap: 1 }); expect(M.weaponLevelCap(C, m.weapons[0]!)).toBe(15);
    expect(m.reliquary[1]).toBeNull();
    expect(why(M.mergeWeapon(C, p, 1, 3))).toMatch(/same weapon/);
    expect(why(M.mergeWeapon(C, p, 1, 1))).toMatch(/two different/);
  });
  it('REL-6 BLD-4 the stats breakdown is what the battle setup carries, with the node\'s enemy scale', () => {
    const p = edit(armed(), (q) => { q.pilgrims['dob']!.level = 11; q.clears['ch1'] = 1; q.clears['ch2'] = 1; q.clears['ch3'] = 1; });
    const st = M.stats(C, p, 0, 'dob');
    const setup = ok(M.buildSetup(C, p, 'ch4', 9)).setup;
    expect(setup.parties[0]!.mods!['dob']).toEqual({ hp: st.hp, atk: st.atk, skills: 3 });
    expect(setup).toMatchObject({ encounterId: 'quest-pack', seed: 9, scale: { hp: 1.2, atk: 1.1 } });
    const s = createBattle(setup);
    expect(s.parties[0]!.members[0]).toMatchObject({ uid: 'dob', atk: Math.round(15000 * st.atk), maxHp: Math.round(7000 * st.hp) });
    expect(s.enemies[0]!.maxHp).toBe(Math.round(220000 * 1.2));
  });
});

describe('parties', () => {
  it('BLD-1 three parties of six, four and four; a pilgrim stands in one party; only owned things can be placed', () => {
    const p = fresh();
    expect(why(M.setParty(C, p, 1, { members: ['dob'], main: '', subs: [] }))).toMatch(/already in party 1/);
    const moved = ok(M.setParty(C, ok(M.setParty(C, p, 0, { members: ['tamsin', 'hesper', 'maelis'], main: 'archer', subs: [] })).profile, 1, { members: ['dob', 'pell'], main: 'archer', subs: [] })).profile;
    expect(moved.parties.map((q) => q.members)).toEqual([['tamsin', 'hesper', 'maelis'], ['dob', 'pell'], []]);
    expect(M.invariants(C, moved)).toEqual([]);
    expect(why(M.setParty(C, p, 0, { members: ['ishara'], main: '', subs: [] }))).toMatch(/do not have that pilgrim/);
    expect(why(M.setParty(C, p, 0, { members: ['dob', 'dob'], main: '', subs: [] }))).toMatch(/only once/);
    expect(why(M.setParty(C, p, 0, { members: [], main: 'forge', subs: [] }))).toMatch(/do not have that constellation/);
    expect(why(M.setParty(C, p, 0, { members: [], main: 'archer', subs: ['archer'] }))).toMatch(/once per party/);
    expect(why(M.setParty(C, p, 3, { members: [], main: '', subs: [] }))).toMatch(/no such party/);
    const all = edit(p, (q) => { for (const u of Object.keys(C.battle.units)) q.pilgrims[u] = { level: 1, xp: 0, uncap: 0, stars: 0 }; q.parties[0]!.members = []; });
    expect(why(M.setParty(C, all, 1, { members: ['dob', 'tamsin', 'hesper', 'maelis', 'pell'], main: '', subs: [] }))).toMatch(/at most 4/);
    expect(ok(M.setParty(C, all, 0, { members: ['dob', 'tamsin', 'hesper', 'maelis', 'pell', 'ishara'], main: '', subs: [] })).profile.parties[0]!.members.length).toBe(6);
  });
  it('BLD-2 auto-fill puts the strongest pilgrims in party 1, keeps a healer in its front line, and favours the strong element', () => {
    const all = edit(fresh(), (q) => { for (const u of Object.keys(C.battle.units)) q.pilgrims[u] = { level: 1, xp: 0, uncap: 0, stars: 0 }; });
    const f = M.autoFill(C, all);
    expect(f.parties.map((q) => q.members.length)).toEqual([6, 4, 2]);
    expect(M.invariants(C, f)).toEqual([]);
    expect(f.parties[0]!.members.slice(0, 4)).toContain('maelis');
    const vsGale = M.autoFill(C, all, 'gale'); // ember beats gale
    expect(vsGale.parties[0]!.members.indexOf('ishara')).toBe(0);
    expect(M.autoFill(C, fresh()).parties.map((q) => q.members.length)).toEqual([5, 0, 0]);
  });
  it('BLD-3 a quest takes party 1; a raid takes every party that has a pilgrim', () => {
    const all = M.autoFill(C, edit(fresh(), (q) => { for (const u of Object.keys(C.battle.units)) q.pilgrims[u] = { level: 1, xp: 0, uncap: 0, stars: 0 }; for (const n of C.road.chapters) q.clears[n.id] = 1; }));
    expect(ok(M.buildSetup(C, all, 'ch1', 1)).setup.parties.length).toBe(1);
    expect(ok(M.buildSetup(C, all, 'sky-vhal-1', 1)).setup.parties.map((q) => q.members.length)).toEqual([6, 4, 2]);
    const two = edit(all, (q) => { q.parties[2]!.members = []; });
    expect(ok(M.buildSetup(C, two, 'sky-vhal-1', 1)).setup.parties.length).toBe(2);
    expect(why(M.buildSetup(C, edit(all, (q) => { q.parties[0]!.members = []; }), 'ch1', 1))).toMatch(/party 1 needs/);
  });
});

describe('Stargazing', () => {
  const rich = (seed = 1): Profile => edit(fresh(seed), (q) => { q.stardust = 10_000_000; });
  it('GAZ-1 one draw costs 300 and ten cost 3000; a draw that cannot be paid for is refused', () => {
    const p = fresh();
    const one = ok(M.draw(C, p, 'bn-meridian', 1));
    expect([one.results.length, one.profile.stardust - (one.results[0]!.gained.includes('Stardust') ? 150 : 0), one.profile.draws]).toEqual([1, 2700, 1]);
    const ten = ok(M.draw(C, p, 'bn-meridian', 10));
    expect(ten.results.length).toBe(10);
    expect(why(M.draw(C, ten.profile, 'bn-meridian', 1))).toMatch(/takes 300 Stardust/);
    expect(why(M.draw(C, p, 'bn-none', 1))).toMatch(/no such banner/);
  });
  it('GAZ-2 GAZ-4 GAZ-5 over many draws the rarities, the featured share and the kinds match their rates', () => {
    let p = rich(42); const all: M.DrawResult[] = [];
    for (let i = 0; i < 2000; i++) { const r = ok(M.draw(C, p, 'bn-meridian', 1)); p = edit(r.profile, (q) => { q.stardust = 10_000_000; }); all.push(r.results[0]!); }
    const share = (f: (r: M.DrawResult) => boolean, of = all): number => of.filter(f).length / of.length;
    expect(share((r) => r.rarity === 'SSR')).toBeGreaterThan(0.02); expect(share((r) => r.rarity === 'SSR')).toBeLessThan(0.042);
    expect(share((r) => r.rarity === 'SR')).toBeGreaterThan(0.13); expect(share((r) => r.rarity === 'SR')).toBeLessThan(0.17);
    const ssr = all.filter((r) => r.rarity === 'SSR');
    expect(share((r) => r.featured, ssr)).toBeGreaterThan(0.33); expect(share((r) => r.featured, ssr)).toBeLessThan(0.67);
    expect(ssr.filter((r) => r.featured).every((r) => ['ishara', 'w-ember-ssr', 'forge'].includes(r.id))).toBe(true);
    expect(ssr.filter((r) => !r.featured).some((r) => ['ishara', 'w-ember-ssr', 'forge'].includes(r.id))).toBe(false);
    const rs = all.filter((r) => r.rarity === 'R');
    expect(share((r) => r.kind === 'weapon', rs)).toBeGreaterThan(0.5); expect(share((r) => r.kind === 'weapon', rs)).toBeLessThan(0.6);
    expect(share((r) => r.kind === 'pilgrim', rs)).toBeGreaterThan(0.26); expect(share((r) => r.kind === 'pilgrim', rs)).toBeLessThan(0.34);
    for (const r of all) expect(M.pool(C).find((x) => x.id === r.id)!.rarity).toBe(r.rarity);
  });
  it('GAZ-3 a ten-draw with nine R results makes the tenth SR unless it rolls SSR', () => {
    let seen = 0;
    for (let seed = 1; seed < 400 && seen < 5; seed++) {
      const r = ok(M.draw(C, rich(seed), 'bn-meridian', 10)).results;
      expect(r.some((x) => x.rarity !== 'R')).toBe(true);
      if (r.slice(0, 9).every((x) => x.rarity === 'R')) { seen++; expect(r[9]!.rarity).not.toBe('R'); if (r[9]!.rarity === 'SR') expect(r[9]!.guaranteed || r[9]!.rolls.rarity < 0.18).toBe(true); }
    }
    expect(seen).toBe(5);
  });
  it('GAZ-6 every draw adds to the banner\'s Guiding Star; at 150 one featured item of choice can be taken', () => {
    let p = rich();
    expect(why(M.claimGuidingStar(C, p, 'bn-meridian', 'ishara'))).toMatch(/needs 150 draws on this banner; you have 0/);
    for (let i = 0; i < 15; i++) p = ok(M.draw(C, p, 'bn-meridian', 10)).profile;
    expect(p.guiding).toEqual({ 'bn-meridian': 150 });
    expect(why(M.claimGuidingStar(C, p, 'bn-meridian', 'kestrel'))).toMatch(/featured/);
    expect(why(M.claimGuidingStar(C, p, 'bn-stormreader', 'kestrel'))).toMatch(/you have 0/);
    const had = p.pilgrims['ishara'];
    const r = ok(M.claimGuidingStar(C, p, 'bn-meridian', 'ishara'));
    expect(r.profile.guiding['bn-meridian']).toBe(0);
    expect(r.result).toMatchObject({ id: 'ishara', isNew: !had });
    expect(r.profile.pilgrims['ishara']!.stars).toBe(had ? had.stars + 1 : 0);
  });
  it('GAZ-7 a new pilgrim joins at level 1, a duplicate gives a star, weapons are instances, a duplicate constellation becomes Stardust', () => {
    let p = rich(7); const before = p;
    const got: M.DrawResult[] = [];
    for (let i = 0; i < 60; i++) { const r = ok(M.draw(C, p, 'bn-vespers', 10)); p = r.profile; got.push(...r.results); }
    const pilgrimDraws = (id: string): number => got.filter((r) => r.id === id).length;
    for (const [uid, o] of Object.entries(p.pilgrims)) expect(o.stars, uid).toBe(pilgrimDraws(uid) - (before.pilgrims[uid] ? 0 : 1));
    expect(p.weapons.length).toBe(before.weapons.length + got.filter((r) => r.kind === 'weapon').length);
    const dupConst = got.filter((r) => r.kind === 'constellation' && !r.isNew).length;
    expect(dupConst).toBeGreaterThan(0);
    expect(p.stardust).toBe(10_000_000 - 60 * 3000 + dupConst * 150);
    expect(new Set(p.constellations).size).toBe(p.constellations.length);
    expect(got.find((r) => r.kind === 'pilgrim' && r.isNew)!.gained).toBe('a new pilgrim');
    expect(M.invariants(C, p)).toEqual([]);
  });
  it('GAZ-8 the same profile and request always give the same results, each with its rolls', () => {
    const a = ok(M.draw(C, rich(9), 'bn-meridian', 10)), b = ok(M.draw(C, rich(9), 'bn-meridian', 10));
    expect(a.results).toEqual(b.results);
    expect(a.profile).toEqual(b.profile);
    for (const r of a.results) { expect(r.rolls.rarity).toBeGreaterThanOrEqual(0); expect(r.rolls.rarity).toBeLessThan(1); }
    expect(ok(M.draw(C, rich(10), 'bn-meridian', 10)).results).not.toEqual(a.results);
  });
});

describe('rewards, the Road and the camp', () => {
  it('ECO-1 a victory gives experience to everyone who fought, star-glass, and first-clear then repeat Stardust', () => {
    const p = fresh();
    const a = ok(M.finishBattle(C, p, 'ch1', ended(p, 'ch1', 'victory')));
    expect(a.gains).toMatchObject({ victory: true, stardust: 600, glass: 20, xp: 120, firstClear: true });
    expect(a.profile).toMatchObject({ stardust: 3600, glass: 20, leagues: 1, clears: { ch1: 1 } });
    expect(Object.values(a.profile.pilgrims).every((o) => o.level === 2)).toBe(true);
    const b = ok(M.finishBattle(C, a.profile, 'ch1', ended(a.profile, 'ch1', 'victory')));
    expect(b.gains).toMatchObject({ stardust: 40, firstClear: false });
    expect(b.profile.clears['ch1']).toBe(2);
    expect(why(M.finishBattle(C, p, 'ch1', { ...ended(p, 'ch1', 'victory'), over: '' }))).toMatch(/not over/);
  });
  it('ECO-2 ECO-3 a defeat gives a quarter of the experience and nothing else; Stardust has no other source', () => {
    const p = fresh();
    const r = ok(M.finishBattle(C, p, 'ch1', ended(p, 'ch1', 'defeat', { zeniths: 50 })));
    expect(r.gains).toMatchObject({ victory: false, stardust: 0, glass: 0, xp: 30 });
    expect(r.profile).toMatchObject({ stardust: 3000, glass: 0, leagues: 0, clears: {} });
    expect(r.profile.pilgrims['dob']).toMatchObject({ level: 1, xp: 30 });
    const fns = Object.keys(M).filter((k) => typeof (M as Record<string, unknown>)[k] === 'function');
    expect(fns.filter((k) => /buy|purchase|pay|timer|stamina/i.test(k))).toEqual([]);
  });
  it('ROAD-1 ROAD-2 ROAD-3 chapters open in order; Board and Sky nodes open by chapter and list their state', () => {
    const p = fresh();
    const open = (q: Profile): string[] => M.nodes(C, q).filter((n) => n.open).map((n) => n.id);
    expect(open(p)).toEqual(['ch1']);
    expect(why(M.buildSetup(C, p, 'ch2', 1))).toMatch(/does not reach/);
    const p2 = edit(p, (q) => { q.clears = { ch1: 3, ch2: 1 }; });
    expect(open(p2)).toEqual(['ch1', 'ch2', 'ch3', 'bd-drill']);
    const p4 = edit(p, (q) => { q.clears = { ch1: 1, ch2: 1, ch3: 1, ch4: 1 }; });
    expect(open(p4)).toEqual(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'bd-drill', 'bd-glass', 'sky-vhal-1']);
    const v = M.nodes(C, p2);
    expect(v.find((n) => n.id === 'ch1')).toMatchObject({ group: 'road', clears: 3, kind: 'quest', encounterId: 'quest-jackals' });
    expect(v.find((n) => n.id === 'sky-vhal-1')).toMatchObject({ group: 'sky', open: false, kind: 'raid' });
    expect(v.length).toBe(C.road.chapters.length + C.road.board.length + C.road.sky.length);
    for (const n of v) expect(C.battle.encounters[n.encounterId], n.id).toBeTruthy();
  });
  it('CAMP-1 every third league the camp deals three different tasks from the table', () => {
    let p = fresh();
    for (let i = 0; i < 2; i++) p = ok(M.finishBattle(C, p, 'ch1', ended(p, 'ch1', 'victory'))).profile;
    expect(p.tasks).toEqual([]);
    const r = ok(M.finishBattle(C, p, 'ch1', ended(p, 'ch1', 'victory')));
    expect(r.gains.newTasks).toBe(true);
    expect(r.profile.tasks.length).toBe(3);
    expect(new Set(r.profile.tasks.map((k) => k.kind)).size).toBe(3);
    expect(r.profile.tasks.every((k) => k.progress === 0 && !k.done)).toBe(true);
  });
  it('CAMP-2 tasks count the led party\'s Zeniths, Conjunctions and cancels, wins, raids and draws, and pay 150 once', () => {
    const tasks = C.road.tasks.map((d) => ({ ...d, progress: 0, done: false }));
    const p = edit(fresh(), (q) => { q.tasks = tasks; q.leagues = 3; for (const n of C.road.chapters) q.clears[n.id] = 1; });
    const a = ok(M.finishBattle(C, p, 'ch1', ended(p, 'ch1', 'victory', { zeniths: 6, conjunctions: 3, cancels: 1 })));
    expect(a.profile.tasks.map((k) => [k.kind, k.progress, k.done])).toEqual([['zeniths', 6, false], ['conjunctions', 3, true], ['cancels', 1, false], ['wins', 1, false], ['draws', 0, false], ['raids', 0, false]]);
    expect(a.gains.tasksDone).toEqual(['Make 3 Conjunctions']);
    expect(a.profile.stardust).toBe(p.stardust + 40 + 150);
    const b = ok(M.finishBattle(C, a.profile, 'sky-vhal-1', ended(a.profile, 'sky-vhal-1', 'victory', { zeniths: 9, conjunctions: 5 })));
    expect(b.gains.tasksDone).toEqual(['Fire 10 Zeniths', 'Win 2 battles', 'Win a raid']);
    expect(b.profile.tasks.find((k) => k.kind === 'conjunctions')).toMatchObject({ progress: 3, done: true }); // paid once
    const d = ok(M.draw(C, b.profile, 'bn-meridian', 1)).profile;
    expect(d.tasks.find((k) => k.kind === 'draws')).toMatchObject({ progress: 1, done: true });
  });
  it('MINV-1 MINV-2 MINV-3 the invariant check names a negative counter, a doubled pilgrim, an unowned weapon and passes a clean profile', () => {
    expect(M.invariants(C, fresh())).toEqual([]);
    expect(M.invariants(C, edit(fresh(), (q) => { q.stardust = -1; }))[0]).toMatch(/MINV-1/);
    expect(M.invariants(C, edit(fresh(), (q) => { q.pilgrims['dob']!.level = 21; }))[0]).toMatch(/MINV-1 dob level/);
    expect(M.invariants(C, edit(fresh(), (q) => { q.parties[1]!.members = ['dob']; }))[0]).toMatch(/MINV-2 dob is in two parties/);
    expect(M.invariants(C, edit(fresh(), (q) => { q.reliquary[5] = 1; }))[0]).toMatch(/MINV-2 a weapon is in two slots/);
    expect(M.invariants(C, edit(fresh(), (q) => { q.reliquary[5] = 77; }))[0]).toMatch(/MINV-2 weapon 77/);
    const s = advance(createBattle(ok(M.buildSetup(C, fresh(), 'ch1', 1)).setup)).state; // a real battle starts from a profile
    expect(s.parties[0]!.members.length).toBe(5);
  });
});
