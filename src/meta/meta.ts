// The collection rules (spec 20-collection). Pure: profile in, new profile out. Randomness only from profile.rng.
import { nextFloat, seedRng } from '../engine/rng';
import type { Content, Element, MemberMods, Setup, State } from '../engine/types';
import type {
  Bracket, DrawResult, Gains, ItemKind, NodeDef, NodeView, PartyPlan, Profile, Rarity, Res, RoadData, StatBreakdown, Task, WeaponDef, WeaponInstance,
} from './types';

export interface MetaContent { battle: Content; weapons: Record<string, WeaponDef>; road: RoadData; tuning: Record<string, number> }
const BEATS: Record<Element, Element> = { ember: 'gale', gale: 'stone', stone: 'tide', tide: 'ember', dawn: 'dusk', dusk: 'dawn' };
const BRACKETS: Bracket[] = ['sigil', 'crest', 'relic'];
const copy = (p: Profile): Profile => JSON.parse(JSON.stringify(p)) as Profile;
const t = (c: MetaContent, key: string): number => { const v = c.tuning[key]; if (v === undefined) throw new Error(`missing tuning key ${key}`); return v; };
const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

// ---------- profile (PRF) ----------
export function newProfile(c: MetaContent, seed: number): Profile {
  const k = c.road.starter;
  const p: Profile = {
    game: 'star-road', version: t(c, 'prf.version'), rng: seedRng(seed),
    stardust: t(c, 'eco.startStardust'), glass: 0, leagues: 0, draws: 0,
    pilgrims: Object.fromEntries(k.pilgrims.map((id) => [id, { level: 1, xp: 0, uncap: 0, stars: 0 }])),
    weapons: k.weapons.map((id, i) => ({ uid: i + 1, id, level: 1, uncap: 0 })), nextWeaponUid: k.weapons.length + 1,
    constellations: [...k.constellations],
    parties: Array.from({ length: t(c, 'col.partySlots') }, () => ({ members: [], main: '', subs: [] })),
    reliquary: Array.from({ length: t(c, 'rel.slots') }, () => null),
    guiding: {}, clears: {}, tasks: [],
  };
  p.parties[0] = { members: k.pilgrims.slice(0, partyCap(c, 0)), main: k.constellations[0] ?? '', subs: [] }; // PRF-2
  k.weapons.forEach((_, i) => { p.reliquary[i] = i + 1; });
  return p;
}
export function readProfile(text: string | null, c: MetaContent): Res { // PRF-3
  if (!text) return fail('there is no saved journey');
  let v: unknown;
  try { v = JSON.parse(text); } catch { return fail('the saved journey cannot be read'); }
  const p = v as Partial<Profile> | null;
  if (!p || typeof p !== 'object' || p.game !== 'star-road') return fail('the save is from another game');
  if (p.version !== t(c, 'prf.version')) return fail(`the saved journey is from version ${String(p.version)} and this is version ${t(c, 'prf.version')}`);
  if (!p.pilgrims || !Array.isArray(p.weapons) || !Array.isArray(p.parties) || !Array.isArray(p.reliquary) || !Array.isArray(p.constellations) || !Array.isArray(p.rng) || !Array.isArray(p.tasks)) return fail('the saved journey is incomplete');
  for (const id of Object.keys(p.pilgrims)) if (!c.battle.units[id]) return fail(`the saved journey names a pilgrim this build does not have (${id})`);
  for (const w of p.weapons) if (!c.weapons[w.id]) return fail(`the saved journey names a weapon this build does not have (${w.id})`);
  for (const id of p.constellations) if (!c.battle.constellations[id]) return fail(`the saved journey names a constellation this build does not have (${id})`);
  return { ok: true, profile: p as Profile };
}

// ---------- levels and uncaps (LVL, UNC) ----------
export function levelCap(c: MetaContent, uncap: number): number { return t(c, 'col.levelBase') + t(c, 'col.levelPerUncap') * uncap; }
export function xpToNext(c: MetaContent, level: number): number { return t(c, 'col.xpBase') * level; }
function addXp(c: MetaContent, p: Profile, uid: string, xp: number): { from: number; to: number } {
  const o = p.pilgrims[uid]!; const from = o.level; const cap = levelCap(c, o.uncap);
  o.xp += xp;
  while (o.level < cap && o.xp >= xpToNext(c, o.level)) { o.xp -= xpToNext(c, o.level); o.level += 1; } // LVL-1
  if (o.level >= cap) o.xp = 0;
  return { from, to: o.level };
}
export function uncapPilgrim(c: MetaContent, profile: Profile, uid: string): Res { // UNC-1
  const o = profile.pilgrims[uid];
  if (!o) return fail('you do not have that pilgrim');
  if (o.uncap >= t(c, 'col.maxUncap')) return fail('that pilgrim is fully uncapped');
  const cost = o.uncap + 1;
  if (o.stars < cost) return fail(`that takes ${cost} star${cost === 1 ? '' : 's'}; you have ${o.stars}`);
  const p = copy(profile); const q = p.pilgrims[uid]!;
  q.stars -= cost; q.uncap += 1;
  return { ok: true, profile: p };
}
export function uncapCost(profile: Profile, uid: string): number { return (profile.pilgrims[uid]?.uncap ?? 0) + 1; }

// ---------- the Reliquary (REL) ----------
export function weaponPower(c: MetaContent, w: WeaponInstance): number { // REL-2
  return (c.weapons[w.id]?.power ?? 0) * (1 + t(c, 'rel.powerPerLevel') * (w.level - 1));
}
export function weaponLevelCap(c: MetaContent, w: WeaponInstance): number { return t(c, 'rel.weaponLevelCap') + t(c, 'rel.weaponLevelPerUncap') * w.uncap; }
export function weaponLevelCost(c: MetaContent, w: WeaponInstance): number { return t(c, 'rel.glassPerLevel') * w.level; }
const equipped = (p: Profile): WeaponInstance[] => p.reliquary.map((uid) => p.weapons.find((w) => w.uid === uid)).filter((w): w is WeaponInstance => !!w);

export function equip(c: MetaContent, profile: Profile, slot: number, uid: number | null): Res { // REL-1
  if (slot < 0 || slot >= t(c, 'rel.slots')) return fail('there is no such slot');
  if (uid !== null && !profile.weapons.some((w) => w.uid === uid)) return fail('you do not have that weapon');
  const p = copy(profile);
  if (uid !== null) p.reliquary = p.reliquary.map((x) => (x === uid ? null : x));
  p.reliquary[slot] = uid;
  return { ok: true, profile: p };
}
export function autoEquip(c: MetaContent, profile: Profile): Profile {
  const p = copy(profile);
  const best = [...p.weapons].sort((a, b) => weaponPower(c, b) - weaponPower(c, a) || a.uid - b.uid).slice(0, t(c, 'rel.slots'));
  p.reliquary = Array.from({ length: t(c, 'rel.slots') }, (_, i) => best[i]?.uid ?? null);
  return p;
}
export function levelWeapon(c: MetaContent, profile: Profile, uid: number): Res { // REL-5
  const w = profile.weapons.find((x) => x.uid === uid);
  if (!w) return fail('you do not have that weapon');
  if (w.level >= weaponLevelCap(c, w)) return fail('that weapon is at its level cap');
  const cost = weaponLevelCost(c, w);
  if (profile.glass < cost) return fail(`that takes ${cost} star-glass; you have ${profile.glass}`);
  const p = copy(profile);
  p.glass -= cost; p.weapons.find((x) => x.uid === uid)!.level += 1;
  return { ok: true, profile: p };
}
export function mergeWeapon(c: MetaContent, profile: Profile, uid: number, fodderUid: number): Res { // REL-5
  const w = profile.weapons.find((x) => x.uid === uid), f = profile.weapons.find((x) => x.uid === fodderUid);
  if (!w || !f || uid === fodderUid) return fail('pick two different weapons you own');
  if (w.id !== f.id) return fail('only a copy of the same weapon can be merged');
  if (w.uncap >= t(c, 'rel.weaponMaxUncap')) return fail('that weapon is fully uncapped');
  const p = copy(profile);
  p.weapons.find((x) => x.uid === uid)!.uncap += 1;
  p.weapons = p.weapons.filter((x) => x.uid !== fodderUid);
  p.reliquary = p.reliquary.map((x) => (x === fodderUid ? null : x));
  return { ok: true, profile: p };
}
/** Copies of a weapon that could be merged into it. */
export function mergeable(profile: Profile, uid: number): WeaponInstance[] {
  const w = profile.weapons.find((x) => x.uid === uid);
  return w ? profile.weapons.filter((x) => x.id === w.id && x.uid !== uid) : [];
}

export function stats(c: MetaContent, profile: Profile, party: number, uid: string): StatBreakdown { // REL-6
  const o = profile.pilgrims[uid] ?? { level: 1, xp: 0, uncap: 0, stars: 0 };
  const def = c.battle.units[uid];
  const levelMult = 1 + t(c, 'col.statPerLevel') * (o.level - 1); // LVL-3
  const eq = equipped(profile);
  const power = eq.reduce((a, w) => a + weaponPower(c, w), 0);
  const powerAtk = 1 + power * t(c, 'rel.atkPerPower'), powerHp = 1 + power * t(c, 'rel.hpPerPower'); // REL-2
  const main = c.battle.constellations[profile.parties[party]?.main ?? ''];
  const brackets: StatBreakdown['brackets'] = [];
  let atk = levelMult * powerAtk, hp = levelMult * powerHp;
  for (const stat of ['atk', 'hp'] as const) for (const bracket of BRACKETS) {
    let sum = 0;
    for (const w of eq) { const d = c.weapons[w.id]; if (d && def && d.element === def.element && d.skill.bracket === bracket && d.skill.stat === stat) sum += d.skill.mag; } // REL-3
    if (sum === 0) continue;
    const boosted = bracket === 'sigil' && !!main && !!def && main.element === def.element; // REL-4
    if (boosted) sum *= t(c, 'rel.auraSigilMult');
    brackets.push({ bracket, stat, sum, boosted });
    if (stat === 'atk') atk *= 1 + sum; else hp *= 1 + sum;
  }
  const base = t(c, 'skill.baseSlots');
  const skills = Math.min(def?.skills.length ?? base, o.uncap >= t(c, 'col.skill4Uncap') ? base + 1 : base); // UNC-2
  return { hp, atk, skills, level: o.level, levelMult, power, powerAtk, powerHp, brackets };
}

// ---------- parties (BLD) ----------
export function partyCap(c: MetaContent, index: number): number { return index === 0 ? t(c, 'party.frontline') + t(c, 'party.backline') : t(c, 'col.sidePartySize'); }
export function setParty(c: MetaContent, profile: Profile, index: number, plan: PartyPlan): Res { // BLD-1
  if (index < 0 || index >= t(c, 'col.partySlots')) return fail('there is no such party');
  if (plan.members.length > partyCap(c, index)) return fail(`party ${index + 1} holds at most ${partyCap(c, index)} pilgrims`);
  if (new Set(plan.members).size !== plan.members.length) return fail('a pilgrim can stand in a party only once');
  for (const uid of plan.members) {
    if (!profile.pilgrims[uid]) return fail('you do not have that pilgrim');
    const other = profile.parties.findIndex((q, i) => i !== index && q.members.includes(uid));
    if (other >= 0) return fail(`${c.battle.units[uid]?.name ?? uid} is already in party ${other + 1}`);
  }
  const consts = [plan.main, ...plan.subs].filter((x) => x !== '');
  if (new Set(consts).size !== consts.length) return fail('a constellation can be called once per party');
  if (plan.subs.length > t(c, 'summon.subSlots')) return fail(`a party calls at most ${t(c, 'summon.subSlots')} supporting constellations`);
  for (const id of consts) if (!profile.constellations.includes(id)) return fail('you do not have that constellation');
  const p = copy(profile);
  p.parties[index] = { members: [...plan.members], main: plan.main, subs: [...plan.subs] };
  return { ok: true, profile: p };
}
export function autoFill(c: MetaContent, profile: Profile, vs?: Element): Profile { // BLD-2
  const p = copy(profile);
  const score = (uid: string): number => {
    const d = c.battle.units[uid]!; const s = stats(c, profile, 0, uid);
    return d.atk * s.atk * Math.sqrt(d.hp * s.hp) * (vs && BEATS[d.element] === vs ? 1.5 : vs && BEATS[vs] === d.element ? 0.75 : 1);
  };
  const order = Object.keys(p.pilgrims).sort((a, b) => score(b) - score(a) || (a < b ? -1 : 1));
  const healers = order.filter((u) => c.battle.units[u]!.role === 'healer');
  let at = 0;
  p.parties.forEach((q, i) => { q.members = order.slice(at, at + partyCap(c, i)); at += partyCap(c, i); });
  // keep one healer in the led party's front line when one is owned
  const lead = p.parties[0]!; const nFront = t(c, 'party.frontline');
  const h = healers[0];
  if (h && !lead.members.slice(0, nFront).includes(h)) {
    const from = p.parties.find((q) => q.members.includes(h))!; const j = from.members.indexOf(h);
    const swap = lead.members[Math.min(nFront, lead.members.length) - 1];
    if (swap !== undefined) { from.members[j] = swap; lead.members[Math.min(nFront, lead.members.length) - 1] = h; }
  }
  const rank = (id: string): number => ({ R: 1, SR: 2, SSR: 3 })[c.battle.constellations[id]?.rarity ?? 'R'];
  const own = [...p.constellations].sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1));
  p.parties.forEach((q, i) => {
    if (q.members.length === 0) { q.main = ''; q.subs = []; return; }
    q.main = own[i] ?? ''; q.subs = i === 0 ? own.filter((x) => x !== q.main).slice(p.parties.length - 1, p.parties.length - 1 + t(c, 'summon.subSlots')) : [];
  });
  return p;
}
export function findNode(c: MetaContent, nodeId: string): NodeDef | undefined {
  return [...c.road.chapters, ...c.road.board, ...c.road.sky].find((n) => n.id === nodeId);
}
export function buildSetup(c: MetaContent, profile: Profile, nodeId: string, seed: number): { ok: true; setup: Setup } | { ok: false; reason: string } { // BLD-3, BLD-4
  const node = nodes(c, profile).find((n) => n.id === nodeId);
  if (!node) return fail('there is no such place on the road');
  if (!node.open) return fail('the road does not reach that far yet');
  const use = node.kind === 'raid' ? profile.parties.map((q, i) => ({ q, i })).filter((x) => x.q.members.length > 0) : [{ q: profile.parties[0]!, i: 0 }];
  if (!use.some((x) => x.i === 0) || profile.parties[0]!.members.length === 0) return fail('party 1 needs at least one pilgrim');
  return {
    ok: true,
    setup: {
      encounterId: node.encounterId, seed, scale: { ...node.scale },
      parties: use.map(({ q, i }) => ({
        members: [...q.members], main: q.main || null, subs: [...q.subs],
        mods: Object.fromEntries(q.members.map((uid): [string, MemberMods] => { const s = stats(c, profile, i, uid); return [uid, { hp: s.hp, atk: s.atk, skills: s.skills }]; })),
      })),
    },
  };
}

// ---------- the Road, the Board, the Sky (ROAD) ----------
export function nodes(c: MetaContent, profile: Profile): NodeView[] { // ROAD-3
  const cleared = (id: string): boolean => (profile.clears[id] ?? 0) > 0;
  const view = (n: NodeDef, group: NodeView['group'], open: boolean): NodeView => ({ ...n, group, open, clears: profile.clears[n.id] ?? 0, kind: c.battle.encounters[n.encounterId]?.kind ?? 'quest' });
  return [
    ...c.road.chapters.map((n, i) => view(n, 'road', i === 0 || cleared(c.road.chapters[i - 1]!.id))), // ROAD-1
    ...c.road.board.map((n) => view(n, 'board', !n.unlock || cleared(n.unlock))), // ROAD-2
    ...c.road.sky.map((n) => view(n, 'sky', !n.unlock || cleared(n.unlock))),
  ];
}

// ---------- rewards and the camp (ECO, CAMP) ----------
function bumpTasks(c: MetaContent, p: Profile, kind: Task['kind'], n: number, done: string[]): void { // CAMP-2
  for (const k of p.tasks) {
    if (k.kind !== kind || k.done || n <= 0) continue;
    k.progress = Math.min(k.goal, k.progress + n);
    if (k.progress >= k.goal) { k.done = true; p.stardust += t(c, 'camp.taskDust'); done.push(k.text); }
  }
}
function dealTasks(c: MetaContent, p: Profile): void { // CAMP-1
  const pool = [...c.road.tasks]; const out: Task[] = [];
  for (let i = 0; i < t(c, 'camp.taskCount') && pool.length > 0; i++) {
    const d = pool.splice(Math.floor(nextFloat(p.rng) * pool.length), 1)[0]!;
    out.push({ kind: d.kind, goal: d.goal, text: d.text, progress: 0, done: false });
  }
  p.tasks = out;
}
export function finishBattle(c: MetaContent, profile: Profile, nodeId: string, state: State): Res<{ gains: Gains }> {
  const node = findNode(c, nodeId);
  if (!node) return fail('there is no such place on the road');
  if (state.over === '') return fail('the battle is not over');
  const p = copy(profile);
  const victory = state.over === 'victory';
  const first = victory && !(p.clears[nodeId] ?? 0);
  const gains: Gains = { victory, stardust: 0, glass: 0, xp: Math.round(node.xp * (victory ? 1 : t(c, 'eco.defeatXpShare'))), firstClear: first, levelUps: [], tasksDone: [], newTasks: false };
  for (const party of state.parties) for (const m of party.members) { // ECO-1, ECO-2
    if (!p.pilgrims[m.uid]) continue;
    const r = addXp(c, p, m.uid, gains.xp);
    if (r.to > r.from) gains.levelUps.push({ uid: m.uid, ...r });
  }
  if (victory) {
    gains.stardust = first && node.first > 0 ? node.first : node.stardust; gains.glass = node.glass;
    p.stardust += gains.stardust; p.glass += gains.glass;
    p.clears[nodeId] = (p.clears[nodeId] ?? 0) + 1;
    const led = state.parties[0]?.stats;
    if (led) { bumpTasks(c, p, 'zeniths', led.zeniths, gains.tasksDone); bumpTasks(c, p, 'conjunctions', led.conjunctions, gains.tasksDone); bumpTasks(c, p, 'cancels', led.cancels, gains.tasksDone); }
    bumpTasks(c, p, 'wins', 1, gains.tasksDone);
    if (state.kind === 'raid') bumpTasks(c, p, 'raids', 1, gains.tasksDone);
    p.leagues += 1;
    if (p.leagues % t(c, 'camp.taskEveryLeagues') === 0) { dealTasks(c, p); gains.newTasks = true; }
  }
  return { ok: true, profile: p, gains };
}

// ---------- Stargazing (GAZ) ----------
interface PoolItem { id: string; kind: ItemKind; rarity: Rarity; name: string }
export function pool(c: MetaContent): PoolItem[] {
  return [
    ...Object.values(c.battle.units).map((u): PoolItem => ({ id: u.id, kind: 'pilgrim', rarity: u.rarity, name: u.name })),
    ...Object.values(c.weapons).map((w): PoolItem => ({ id: w.id, kind: 'weapon', rarity: w.rarity, name: w.name })),
    ...Object.values(c.battle.constellations).map((k): PoolItem => ({ id: k.id, kind: 'constellation', rarity: (k.rarity ?? 'R') as Rarity, name: k.name })),
  ];
}
function grant(c: MetaContent, p: Profile, it: PoolItem): { isNew: boolean; gained: string } { // GAZ-7
  if (it.kind === 'pilgrim') {
    const o = p.pilgrims[it.id];
    if (o) { o.stars += 1; return { isNew: false, gained: 'a star' }; }
    p.pilgrims[it.id] = { level: 1, xp: 0, uncap: 0, stars: 0 };
    return { isNew: true, gained: 'a new pilgrim' };
  }
  if (it.kind === 'weapon') {
    const isNew = !p.weapons.some((w) => w.id === it.id);
    p.weapons.push({ uid: p.nextWeaponUid, id: it.id, level: 1, uncap: 0 }); p.nextWeaponUid += 1;
    return { isNew, gained: isNew ? 'a new weapon' : 'another copy' };
  }
  if (p.constellations.includes(it.id)) { p.stardust += t(c, 'gaz.dupConstellationDust'); return { isNew: false, gained: `${t(c, 'gaz.dupConstellationDust')} Stardust` }; }
  p.constellations.push(it.id);
  return { isNew: true, gained: 'a new constellation' };
}
export function draw(c: MetaContent, profile: Profile, bannerId: string, count: 1 | 10): Res<{ results: DrawResult[] }> {
  const banner = c.road.banners.find((b) => b.id === bannerId);
  if (!banner) return fail('there is no such banner');
  const cost = count === 10 ? t(c, 'gaz.costTen') : t(c, 'gaz.costOne'); // GAZ-1
  if (profile.stardust < cost) return fail(`that takes ${cost} Stardust; you have ${profile.stardust}`);
  const p = copy(profile);
  p.stardust -= cost;
  const all = pool(c); const results: DrawResult[] = [];
  const weights: Record<ItemKind, number> = { pilgrim: t(c, 'gaz.typeWeight.pilgrim'), weapon: t(c, 'gaz.typeWeight.weapon'), constellation: t(c, 'gaz.typeWeight.constellation') };
  for (let i = 0; i < count; i++) {
    const r1 = nextFloat(p.rng); // GAZ-2
    let rarity: Rarity = r1 < t(c, 'gaz.rate.ssr') ? 'SSR' : r1 < t(c, 'gaz.rate.ssr') + t(c, 'gaz.rate.sr') ? 'SR' : 'R';
    let guaranteed = false;
    if (count === 10 && i === 9 && rarity === 'R' && results.every((x) => x.rarity === 'R')) { rarity = 'SR'; guaranteed = true; } // GAZ-3
    const rolls: DrawResult['rolls'] = { rarity: r1, item: 0 };
    let item: PoolItem | undefined; let featured = false;
    const feat = all.filter((x) => banner.featured.includes(x.id) && x.rarity === rarity);
    if (rarity === 'SSR' && feat.length > 0) { // GAZ-4
      rolls.featured = nextFloat(p.rng);
      if (rolls.featured < t(c, 'gaz.featuredShare')) { rolls.item = nextFloat(p.rng); item = feat[Math.floor(rolls.item * feat.length)]; featured = true; }
    }
    if (!item) { // GAZ-5
      const rest = all.filter((x) => x.rarity === rarity && !(rarity === 'SSR' && banner.featured.includes(x.id)));
      const kinds = (['pilgrim', 'weapon', 'constellation'] as ItemKind[]).filter((k) => rest.some((x) => x.kind === k));
      const total = kinds.reduce((a, k) => a + weights[k], 0);
      rolls.kind = nextFloat(p.rng);
      let acc = 0; let kind = kinds[kinds.length - 1]!;
      for (const k of kinds) { acc += weights[k] / total; if (rolls.kind < acc) { kind = k; break; } }
      const of = rest.filter((x) => x.kind === kind);
      rolls.item = nextFloat(p.rng);
      item = of[Math.floor(rolls.item * of.length)]!;
    }
    const g = grant(c, p, item!);
    results.push({ id: item!.id, kind: item!.kind, rarity, name: item!.name, isNew: g.isNew, featured, guaranteed, gained: g.gained, rolls });
  }
  p.draws += count;
  p.guiding[bannerId] = (p.guiding[bannerId] ?? 0) + count; // GAZ-6
  const done: string[] = [];
  bumpTasks(c, p, 'draws', 1, done);
  return { ok: true, profile: p, results };
}
export function claimGuidingStar(c: MetaContent, profile: Profile, bannerId: string, itemId: string): Res<{ result: DrawResult }> { // GAZ-6
  const banner = c.road.banners.find((b) => b.id === bannerId);
  if (!banner) return fail('there is no such banner');
  const need = t(c, 'gaz.guidingStar'); const have = profile.guiding[bannerId] ?? 0;
  if (have < need) return fail(`the Guiding Star needs ${need} draws on this banner; you have ${have}`);
  const item = pool(c).find((x) => x.id === itemId);
  if (!item || !banner.featured.includes(itemId)) return fail('the Guiding Star only reaches this banner\'s featured items');
  const p = copy(profile);
  p.guiding[bannerId] = have - need;
  const g = grant(c, p, item);
  return { ok: true, profile: p, result: { id: item.id, kind: item.kind, rarity: item.rarity, name: item.name, isNew: g.isNew, featured: true, guaranteed: true, gained: g.gained, rolls: { rarity: 0, item: 0 } } };
}

// ---------- invariants (MINV) ----------
export function invariants(c: MetaContent, p: Profile): string[] {
  const bad: string[] = [];
  if (p.stardust < 0 || p.glass < 0 || p.leagues < 0 || p.draws < 0) bad.push('MINV-1 a counter is negative');
  for (const [uid, o] of Object.entries(p.pilgrims)) {
    if (o.stars < 0 || o.xp < 0) bad.push(`MINV-1 ${uid} has negative stars or xp`);
    if (o.uncap < 0 || o.uncap > t(c, 'col.maxUncap')) bad.push(`MINV-1 ${uid} uncap out of range`);
    if (o.level < 1 || o.level > levelCap(c, o.uncap)) bad.push(`MINV-1 ${uid} level out of range`);
  }
  for (const w of p.weapons) if (w.level < 1 || w.level > weaponLevelCap(c, w) || w.uncap < 0 || w.uncap > t(c, 'rel.weaponMaxUncap')) bad.push(`MINV-1 weapon ${w.uid} out of range`);
  const seen = new Set<string>();
  p.parties.forEach((q, i) => {
    if (q.members.length > partyCap(c, i)) bad.push(`MINV-2 party ${i + 1} is over its size`);
    for (const uid of q.members) { if (seen.has(uid)) bad.push(`MINV-2 ${uid} is in two parties`); seen.add(uid); if (!p.pilgrims[uid]) bad.push(`MINV-2 ${uid} is placed but not owned`); }
    for (const id of [q.main, ...q.subs]) if (id && !p.constellations.includes(id)) bad.push(`MINV-2 constellation ${id} is placed but not owned`);
  });
  const slots = p.reliquary.filter((x): x is number => x !== null);
  if (new Set(slots).size !== slots.length) bad.push('MINV-2 a weapon is in two slots');
  for (const uid of slots) if (!p.weapons.some((w) => w.uid === uid)) bad.push(`MINV-2 weapon ${uid} is equipped but not owned`);
  if (JSON.stringify(JSON.parse(JSON.stringify(p))) !== JSON.stringify(p)) bad.push('MINV-3 the profile does not survive a round trip');
  return bad;
}

// ---------- what the screens show (ARCH-4: the interface computes nothing) ----------
export interface GazeInfo { costOne: number; costTen: number; canOne: boolean; canTen: boolean; ratePct: { ssr: number; sr: number; r: number }; counter: number; need: number; canClaim: boolean; featured: { id: string; kind: ItemKind; rarity: Rarity; name: string; owned: boolean }[] }
export function gazeInfo(c: MetaContent, p: Profile, bannerId: string): GazeInfo {
  const banner = c.road.banners.find((b) => b.id === bannerId);
  const all = pool(c);
  const owned = (id: string, kind: ItemKind): boolean => (kind === 'pilgrim' ? !!p.pilgrims[id] : kind === 'weapon' ? p.weapons.some((w) => w.id === id) : p.constellations.includes(id));
  const ssr = t(c, 'gaz.rate.ssr'), sr = t(c, 'gaz.rate.sr');
  const counter = p.guiding[bannerId] ?? 0, need = t(c, 'gaz.guidingStar');
  return {
    costOne: t(c, 'gaz.costOne'), costTen: t(c, 'gaz.costTen'), canOne: p.stardust >= t(c, 'gaz.costOne'), canTen: p.stardust >= t(c, 'gaz.costTen'),
    ratePct: { ssr: Math.round(ssr * 100), sr: Math.round(sr * 100), r: Math.round((1 - ssr - sr) * 100) }, counter, need, canClaim: counter >= need,
    featured: (banner?.featured ?? []).map((id) => all.find((x) => x.id === id)).filter((x): x is PoolItem => !!x).map((x) => ({ ...x, owned: owned(x.id, x.kind) })),
  };
}
export interface PilgrimSheet { uid: string; name: string; element: Element; role: string; rarity: Rarity; level: number; cap: number; xp: number; next: number; uncap: number; maxUncap: number; stars: number; uncapCost: number; canUncap: boolean; hp: number; atk: number; party: number; skills: { name: string; locked: boolean; unlockAt: number }[]; zenith: string }
export function pilgrimSheet(c: MetaContent, p: Profile, uid: string): PilgrimSheet {
  const d = c.battle.units[uid]!; const o = p.pilgrims[uid] ?? { level: 1, xp: 0, uncap: 0, stars: 0 };
  const party = p.parties.findIndex((q) => q.members.includes(uid));
  const s = stats(c, p, Math.max(0, party), uid);
  const cap = levelCap(c, o.uncap), cost = o.uncap + 1, max = t(c, 'col.maxUncap');
  return {
    uid, name: d.name, element: d.element, role: d.role, rarity: d.rarity, level: o.level, cap, xp: o.xp, next: o.level >= cap ? 0 : xpToNext(c, o.level),
    uncap: o.uncap, maxUncap: max, stars: o.stars, uncapCost: cost, canUncap: o.uncap < max && o.stars >= cost,
    hp: Math.round(d.hp * s.hp), atk: Math.round(d.atk * s.atk), party,
    skills: d.skills.map((k, i) => ({ name: k.name, locked: i >= s.skills, unlockAt: t(c, 'col.skill4Uncap') })), zenith: d.zenith.name,
  };
}
export interface WeaponSheet { uid: number; id: string; name: string; element: Element; rarity: Rarity; level: number; cap: number; uncap: number; power: number; cost: number; canLevel: boolean; copies: number; canMerge: boolean; slot: number; skill: string }
export function weaponSheet(c: MetaContent, p: Profile, uid: number): WeaponSheet | null {
  const w = p.weapons.find((x) => x.uid === uid); if (!w) return null;
  const d = c.weapons[w.id]!; const cap = weaponLevelCap(c, w), cost = weaponLevelCost(c, w), copies = mergeable(p, uid).length;
  return {
    uid, id: w.id, name: d.name, element: d.element, rarity: d.rarity, level: w.level, cap, uncap: w.uncap, power: Math.round(weaponPower(c, w)), cost,
    canLevel: w.level < cap && p.glass >= cost, copies, canMerge: copies > 0 && w.uncap < t(c, 'rel.weaponMaxUncap'), slot: p.reliquary.indexOf(uid),
    skill: `${d.skill.bracket} · ${d.element} ${d.skill.stat === 'atk' ? 'attack' : 'HP'} +${Math.round(d.skill.mag * 100)}%`,
  };
}
export function totalPower(c: MetaContent, p: Profile): number { return Math.round(equipped(p).reduce((a, w) => a + weaponPower(c, w), 0)); }
