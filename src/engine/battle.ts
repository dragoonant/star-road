// The battle sim (docs/spec/10-rules.md). Pure: no DOM, no Math.random, no Date.now.
// Every rules number is read with tn(state, key) from src/data/tuning.json.
import { nextFloat, seedRng } from './rng';
import { decide } from './ai';
import type {
  AdvanceResult, Behavior, Bracket, CancelKind, Command, Content, DamageSource, Effect, EffectDef, Element, Enemy,
  EnemyDef, EnemySkillDef, GameEvent, Member, Party, Setup, SpecialDef, State, StatusKind, Target,
} from './types';

export const BEATS: Record<Element, Element> = {
  ember: 'gale', gale: 'stone', stone: 'tide', tide: 'ember', dawn: 'dusk', dusk: 'dawn',
};
export const DEBUFFS: ReadonlySet<string> = new Set(['atkDown', 'defDown', 'slow', 'burn', 'poison', 'blind', 'stun']);
const PULSES: ReadonlySet<string> = new Set(['burn', 'poison', 'regen']);
export const DEFAULT_BEHAVIOR: Behavior = { zenith: 'chain', skills: 'onCooldown', heal: true, cancel: true, target: 'followPlayer' };

export interface Ctx { s: State; ev: GameEvent[]; c: Content }

export function tn(s: State, key: string): number {
  return s.tuning[key] ?? 0;
}
export function secT(s: State, sec: number): number {
  return Math.round((sec * 1000) / tn(s, 'time.tickMs'));
}
export function flattenTuning(node: unknown, prefix = '', out: Record<string, number> = {}): Record<string, number> {
  if (typeof node === 'number') out[prefix] = node;
  else if (node !== null && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) flattenTuning(v, prefix ? `${prefix}.${k}` : k, out);
  }
  return out;
}

function emit(x: Ctx, type: string, data: Record<string, unknown> = {}): void {
  x.ev.push({ type, tick: x.s.tick, ...data });
}
function roll(x: Ctx): number {
  return nextFloat(x.s.rng);
}

// ---------- lookups ----------
export function front(p: Party): Member[] {
  return p.members.filter((m) => m.pos === 'front').sort((a, b) => a.slot - b.slot);
}
export function living(s: State): Enemy[] {
  return s.enemies.filter((e) => !e.dead);
}
export function targetOf(s: State, p: Party): Enemy | null {
  const t = s.enemies[p.target];
  if (t && !t.dead) return t;
  return living(s)[0] ?? null;
}
export function sumKind(effects: Effect[], kind: StatusKind): number {
  let n = 0;
  for (const e of effects) if (e.kind === kind) n += e.mag;
  return n;
}
export function has(effects: Effect[], kind: StatusKind): boolean {
  return effects.some((e) => e.kind === kind);
}
export function isReady(s: State, u: { gauge: number }): boolean {
  return u.gauge >= tn(s, 'atb.gaugeMax');
}
export function barFull(s: State, m: Member): boolean {
  return m.bar >= tn(s, 'zenith.barMax');
}

// ---------- BUF: modifiers ----------
export function atkMod(s: State, effects: Effect[]): number {
  const sums: Partial<Record<Bracket, number>> = {};
  for (const e of effects) if (e.kind === 'atkUp') sums[e.bracket] = (sums[e.bracket] ?? 0) + e.mag;
  let mod = 1;
  for (const v of Object.values(sums)) mod *= 1 + Math.min(v, tn(s, 'buff.cap.atkUp'));
  return mod * (1 - Math.min(sumKind(effects, 'atkDown'), tn(s, 'debuff.cap.atkDown')));
}
export function defMod(s: State, effects: Effect[]): number {
  const sums: Partial<Record<Bracket, number>> = {};
  for (const e of effects) if (e.kind === 'defUp') sums[e.bracket] = (sums[e.bracket] ?? 0) + e.mag;
  let up = 0;
  for (const v of Object.values(sums)) up += Math.min(v, tn(s, 'buff.cap.defUp'));
  return 1 + up - Math.min(sumKind(effects, 'defDown'), tn(s, 'debuff.cap.defDown'));
}
export function fillMod(s: State, effects: Effect[]): number {
  return 1 + Math.min(sumKind(effects, 'haste'), tn(s, 'buff.cap.haste')) - Math.min(sumKind(effects, 'slow'), tn(s, 'debuff.cap.slow'));
}
export function elementMod(s: State, a: Element, d: Element): number {
  if (BEATS[a] === d) return tn(s, 'element.strongMult');
  if (BEATS[d] === a) return tn(s, 'element.weakMult');
  return 1;
}
export function softCap(s: State, raw: number, cap: number): number {
  return raw > cap ? cap + (raw - cap) * tn(s, 'cap.excessRate') : raw;
}

function addEffect(x: Ctx, unit: { effects: Effect[] }, kind: StatusKind, mag: number, ticks: number, id?: string, bracket: Bracket = 'normal', permanent = false): void {
  const eid = id ?? `${kind}:${bracket}`;
  const old = unit.effects.find((e) => e.id === eid);
  if (old) {
    // BUF-2: the stronger magnitude stays, the longer duration stays.
    old.mag = Math.max(old.mag, mag);
    old.ticks = Math.max(old.ticks, ticks);
    old.permanent = old.permanent || permanent;
    return;
  }
  unit.effects.push({ id: eid, kind, mag, ticks, bracket, permanent, pulse: PULSES.has(kind) ? secT(x.s, tn(x.s, 'status.dotIntervalSec')) : 0 });
}

// ---------- DMG ----------
interface HitInput { atk: number; aEffects: Effect[]; aElement: Element; def: number; dEffects: Effect[]; dElement: Element; mult: number; cap: number; atkExtra?: number }
function computeHit(x: Ctx, h: HitInput): { final: number; breakdown: Record<string, number | boolean> } {
  const s = x.s;
  const am = atkMod(s, h.aEffects) * (h.atkExtra ?? 1);
  const dm = defMod(s, h.dEffects);
  const em = elementMod(s, h.aElement, h.dElement);
  const critChance = tn(s, 'crit.baseRate') + sumKind(h.aEffects, 'critUp');
  const critRoll = roll(x);
  const crit = critRoll < critChance;
  const lo = tn(s, 'dmg.varianceMin'), hi = tn(s, 'dmg.varianceMax');
  const variance = lo + (hi - lo) * roll(x);
  const raw = h.atk * h.mult * am * em * (crit ? tn(s, 'crit.mult') : 1) * variance;
  let final = raw / Math.max(h.def * dm, tn(s, 'dmg.minDef'));
  if (h.cap > 0) final = softCap(s, final, h.cap);
  return { final, breakdown: { atk: h.atk, mult: h.mult, atkMod: am, defMod: dm, elementMod: em, critChance, critRoll, crit, variance, raw, cap: h.cap } };
}

function progress(x: Ctx, e: Enemy, kind: CancelKind, amount: number, pIdx: number): void {
  const cast = e.cast;
  if (!cast || cast.kind !== kind) return;
  cast.progress += amount;
  if (cast.progress >= cast.need) {
    // OMN-4
    e.cast = null;
    e.pips = 0;
    e.stagger = secT(x.s, tn(x.s, 'omen.cancelStaggerSec'));
    const p = x.s.parties[pIdx];
    if (p) p.stats.cancels += 1;
    emit(x, 'specialCancelled', { enemy: e.index, special: cast.special, party: pIdx });
  }
}

function setMode(x: Ctx, e: Enemy, mode: Enemy['mode']): void {
  e.mode = mode;
  if (mode === 'ascendant') e.modeGauge = e.modeMax;
  if (mode === 'eclipsed') {
    e.modeGauge = 0;
    e.modeTicks = secT(x.s, tn(x.s, 'mode.eclipsed.durationSec'));
    e.cast = null; // MOD-5: cancelled without stagger
  }
  if (mode === 'normal') e.modeGauge = 0;
  emit(x, 'modeChanged', { enemy: e.index, mode });
}

/** Applies already-computed damage to an enemy: target modifiers, mode gauge, cast progress, triggers, death. */
function damageEnemy(x: Ctx, pIdx: number, e: Enemy, amount: number, src: DamageSource, breakdown: Record<string, unknown> = {}): number {
  const s = x.s;
  if (e.dead || s.over) return 0;
  const taken = e.mode === 'eclipsed' ? tn(s, 'mode.eclipsed.damageTakenMult') : 1;
  const dmg = Math.max(tn(s, 'dmg.min'), Math.floor(amount * taken + 1e-6));
  e.hp = Math.max(0, e.hp - dmg);
  const p = s.parties[pIdx];
  if (p) {
    p.stats.damage += dmg;
    e.damageByParty[pIdx] = (e.damageByParty[pIdx] ?? 0) + dmg;
    if (src === 'attack' || src === 'skill' || src === 'zenith') p.stats.hits += 1;
  }
  emit(x, 'damage', { side: 'enemy', enemy: e.index, party: pIdx, amount: dmg, src, hp: e.hp, ...breakdown });
  if (e.hp <= 0) {
    e.dead = true;
    e.cast = null;
    emit(x, 'enemyDied', { enemy: e.index, checkpoint: true });
    for (const q of s.parties) {
      const t = targetOf(s, q);
      if (t) q.target = t.index; // TGT-1
    }
    return dmg;
  }
  // MOD-2, MOD-4, MOD-6
  if (e.modeMax > 0 && src !== 'dot') {
    if (e.mode === 'normal') {
      e.modeGauge = Math.min(e.modeMax, e.modeGauge + dmg);
      if (e.modeGauge >= e.modeMax) setMode(x, e, 'ascendant');
    } else if (e.mode === 'ascendant') {
      const drain = src === 'zenith' || src === 'conjunction' ? tn(s, 'mode.zenithDrainMult') : 1;
      e.modeGauge = Math.max(0, e.modeGauge - dmg * drain);
      if (e.modeGauge <= 0) setMode(x, e, 'eclipsed');
    }
  }
  if (src !== 'dot') progress(x, e, 'damage', dmg, pIdx);
  if (src === 'attack' || src === 'skill' || src === 'zenith') progress(x, e, 'hits', 1, pIdx);
  fireTriggers(x, e);
  return dmg;
}

function makeEnemy(s: State, d: EnemyDef, id: string, gauge: number): Enemy {
  const k = s.setup.scale ?? { hp: 1, atk: 1 }; // ENM-5
  const hp = Math.max(1, Math.round(d.hp * k.hp));
  return {
    index: s.enemies.length, id, name: d.name, element: d.element, hp, maxHp: hp, atk: Math.max(0, Math.round(d.atk * k.atk)), def: d.def, spd: d.spd,
    gauge, pips: 0, maxPips: d.pips, mode: 'normal', modeGauge: 0, modeMax: Math.round(d.modeGauge * k.hp), modeTicks: 0,
    cast: null, stagger: 0, effects: [], resist: { ...(d.resist ?? {}) }, phase: 0, specialIndex: 0, actions: 0, fired: [],
    damageByParty: s.parties.map(() => 0), dead: false,
  };
}

function fireTriggers(x: Ctx, e: Enemy): void {
  const def = x.c.enemies[e.id];
  const trig = def?.triggers ?? [];
  const order = trig.map((t, i) => ({ t, i })).sort((a, b) => b.t.hpPct - a.t.hpPct); // ENM-3: highest first
  for (const { t, i } of order) {
    if (e.dead || e.fired.includes(i) || e.hp > e.maxHp * t.hpPct) continue;
    e.fired.push(i);
    if (t.cleanse) e.effects = e.effects.filter((f) => f.permanent || !DEBUFFS.has(f.kind));
    if (t.phase !== undefined) { e.phase = t.phase; e.specialIndex = 0; }
    if (t.element) e.element = t.element;
    if (t.atkMult) e.atk = Math.round(e.atk * t.atkMult);
    emit(x, 'trigger', { enemy: e.index, hpPct: t.hpPct, phase: e.phase, checkpoint: true });
    if (t.mode && e.modeMax > 0) setMode(x, e, t.mode);
    if (t.special && def) startCast(x, e, def, t.special, true);
    for (const id of t.summon ?? []) { // ENM-4
      const d = x.c.enemies[id]; if (!d) continue;
      const n = makeEnemy(x.s, d, id, 0);
      x.s.enemies.push(n);
      emit(x, 'summoned', { enemy: n.index, id, name: d.name, by: e.index });
    }
  }
}

function memberHit(x: Ctx, p: Party, m: Member, e: Enemy, mult: number, src: DamageSource, o: { element?: Element; cap?: number; canMiss: boolean; gainsBar: boolean }): number {
  const s = x.s;
  if (e.dead) return 0;
  if (o.canMiss && has(m.effects, 'blind')) {
    const r = roll(x);
    const miss = r < tn(s, 'status.blind.missChance');
    emit(x, 'missRoll', { party: p.index, slot: m.slot, chance: tn(s, 'status.blind.missChance'), roll: r, miss });
    if (miss) return 0; // STS-2
  }
  const capKey = src === 'attack' ? 'cap.attack' : src === 'zenith' ? 'cap.zenith' : 'cap.skill';
  const hit = computeHit(x, { atk: m.atk, aEffects: m.effects, aElement: o.element ?? m.element, def: e.def, dEffects: e.effects, dElement: e.element, mult, cap: o.cap ?? tn(s, capKey) });
  const dealt = damageEnemy(x, p.index, e, hit.final, src, { slot: m.slot, ...hit.breakdown });
  if (o.gainsBar && m.pos === 'front') m.bar = Math.min(tn(s, 'zenith.barMax'), m.bar + tn(s, 'zenith.gainPerHit'));
  return dealt;
}

function knockOut(x: Ctx, p: Party, m: Member): void {
  const s = x.s;
  const slot = m.slot;
  m.hp = 0; m.pos = 'fallen'; m.queued = -1; m.gauge = 0; m.heldSince = -1;
  m.effects = m.effects.filter((e) => e.permanent); // KO-1
  emit(x, 'knockedOut', { party: p.index, slot, uid: m.uid });
  if (p.members.some((q) => q.pos === 'back')) p.swap[slot] = secT(s, tn(s, 'ko.swapDelaySec')) + 1; // +1: this tick's own countdown step still runs
  if (!p.members.some((q) => q.pos !== 'fallen')) {
    p.wiped = true;
    if (p.window) closeWindow(x, p); // KO-3
    emit(x, 'partyWiped', { party: p.index });
    if (p.index === s.controlled && s.parties.some((q) => !q.wiped)) s.takeover = secT(s, tn(s, 'raid.takeoverDelaySec')) + 1;
  }
}

function hurtMember(x: Ctx, p: Party, m: Member, amount: number, src: string, breakdown: Record<string, unknown> = {}): void {
  const s = x.s;
  if (m.pos !== 'front') return;
  let dmg = Math.max(tn(s, 'dmg.min'), Math.floor(amount + 1e-6));
  let absorbed = 0;
  for (const e of m.effects) {
    if (e.kind !== 'shield' || dmg <= 0) continue;
    const a = Math.min(e.mag, dmg);
    e.mag -= a; dmg -= a; absorbed += a; // DMG-8
  }
  m.effects = m.effects.filter((e) => e.kind !== 'shield' || e.mag > 0);
  m.hp = Math.max(0, m.hp - dmg);
  emit(x, 'damage', { side: 'party', party: p.index, slot: m.slot, amount: dmg, absorbed, src, hp: m.hp, ...breakdown });
  if (src !== 'dot') m.bar = Math.min(tn(s, 'zenith.barMax'), m.bar + tn(s, 'zenith.gainOnDamaged'));
  if (m.hp <= 0) knockOut(x, p, m);
}

function heal(x: Ctx, p: Party, m: Member, amount: number): void {
  if (m.pos === 'fallen') return;
  const before = m.hp;
  m.hp = Math.min(m.maxHp, m.hp + Math.floor(amount));
  emit(x, 'heal', { party: p.index, slot: m.slot, uid: m.uid, amount: m.hp - before, hp: m.hp });
}

function statusOnEnemy(x: Ctx, pIdx: number, e: Enemy, d: Extract<EffectDef, { type: 'status' }>): void {
  const s = x.s;
  if (e.dead) return;
  const ticks = secT(s, d.durationSec);
  if (!DEBUFFS.has(d.kind)) { addEffect(x, e, d.kind, d.mag, ticks, d.id, d.bracket, d.permanent); return; }
  if (d.kind === 'stun' && x.c.enemies[e.id]?.stunImmune) { emit(x, 'statusRoll', { enemy: e.index, kind: d.kind, landed: false, immune: true }); return; }
  const resist = e.resist[d.kind] ?? 0;
  const chance = d.accuracy === undefined ? 1 : Math.max(tn(s, 'debuff.minLandChance'), d.accuracy * (1 - resist));
  const r = roll(x);
  const landed = r < chance;
  emit(x, 'statusRoll', { enemy: e.index, party: pIdx, kind: d.kind, accuracy: d.accuracy ?? 1, resist, chance, roll: r, landed }); // BUF-6
  if (!landed) return;
  addEffect(x, e, d.kind, d.mag, ticks, d.id, d.bracket, d.permanent);
  e.resist[d.kind] = Math.min(1, resist + tn(s, 'debuff.resistGrowthPerLand')); // BUF-7
  const p = s.parties[pIdx];
  if (p) p.stats.debuffs += 1;
  progress(x, e, 'debuffs', 1, pIdx);
}

function removeOne(unit: { effects: Effect[] }, debuffs: boolean): boolean {
  let best = -1;
  unit.effects.forEach((e, i) => {
    if (e.permanent || DEBUFFS.has(e.kind) !== debuffs) return;
    if (best < 0 || e.ticks < unit.effects[best]!.ticks) best = i;
  });
  if (best < 0) return false;
  unit.effects.splice(best, 1); // BUF-8
  return true;
}

// ---------- SKL: effect resolution for party-side sources ----------
function alliesFor(p: Party, m: Member | null, to: Target, ally: number | undefined): Member[] {
  const f = front(p);
  if (to === 'party') return f;
  if (to === 'ally') { const a = f.find((q) => q.slot === ally); return a ? [a] : m ? [m] : []; }
  return m && m.pos === 'front' ? [m] : [];
}

function applyEffects(x: Ctx, p: Party, m: Member | null, src: { atk: number; effects: Effect[]; element: Element }, defs: EffectDef[], dflt: Target, o: { ally?: number; strike: boolean; dmgSrc: DamageSource }): void {
  const s = x.s;
  for (const d of defs) {
    const to: Target = ('to' in d && d.to) || dflt;
    const foes = (): Enemy[] => (to === 'allEnemies' ? living(s) : (() => { const t = targetOf(s, p); return t ? [t] : []; })());
    switch (d.type) {
      case 'damage':
        for (const e of foes()) {
          let mult = d.mult;
          if (d.bonusVsStatus && has(e.effects, d.bonusVsStatus.kind)) mult *= d.bonusVsStatus.mult;
          for (let i = 0; i < (d.hits ?? 1); i++) {
            if (m) memberHit(x, p, m, e, mult, o.dmgSrc, { element: d.element, cap: d.cap, canMiss: o.strike, gainsBar: o.strike });
            else {
              const hit = computeHit(x, { atk: src.atk, aEffects: src.effects, aElement: d.element ?? src.element, def: e.def, dEffects: e.effects, dElement: e.element, mult, cap: d.cap ?? tn(s, 'cap.skill') });
              damageEnemy(x, p.index, e, hit.final, 'skill', hit.breakdown);
            }
          }
        }
        break;
      case 'status':
        if (to === 'enemy' || to === 'allEnemies') for (const e of foes()) statusOnEnemy(x, p.index, e, d);
        else for (const a of alliesFor(p, m, to, o.ally)) addEffect(x, a, d.kind, d.mag, secT(s, d.durationSec), d.id, d.bracket, d.permanent);
        break;
      case 'heal':
        for (const a of alliesFor(p, m, to, o.ally)) heal(x, p, a, (d.pct ?? 0) * a.maxHp + (d.flat ?? 0));
        break;
      case 'shield':
        for (const a of alliesFor(p, m, to, o.ally)) addEffect(x, a, 'shield', Math.floor((d.pct ?? 0) * a.maxHp + (d.flat ?? 0)), secT(s, d.durationSec));
        break;
      case 'barGain':
        for (const a of alliesFor(p, m, to, o.ally)) a.bar = Math.min(tn(s, 'zenith.barMax'), a.bar + d.amount);
        break;
      case 'gaugeGain':
        for (const a of alliesFor(p, m, to, o.ally)) a.gauge = Math.min(tn(s, 'atb.gaugeMax'), a.gauge + d.amount);
        break;
      case 'dispel': { const t = targetOf(s, p); if (t && removeOne(t, false)) emit(x, 'dispelled', { enemy: t.index }); break; }
      case 'cleanse':
        for (const a of alliesFor(p, m, to, o.ally)) if (removeOne(a, true)) emit(x, 'cleansed', { party: p.index, slot: a.slot });
        break;
      case 'stall': {
        const t = targetOf(s, p);
        if (t && !t.cast) { t.pips = Math.max(0, t.pips - d.pips); emit(x, 'stalled', { enemy: t.index, pips: t.pips }); } // OMN-6
        break;
      }
      case 'revive': {
        const fallen = p.members.find((q) => q.pos === 'fallen');
        if (!fallen) break;
        const used = new Set(front(p).map((q) => q.slot));
        let slot = -1;
        for (let i = 0; i < tn(s, 'party.frontline'); i++) if (!used.has(i)) { slot = i; break; }
        fallen.hp = Math.max(1, Math.floor(fallen.maxHp * d.pct));
        if (slot >= 0) { fallen.pos = 'front'; fallen.slot = slot; p.swap[slot] = 0; }
        else { fallen.pos = 'back'; fallen.slot = p.members.filter((q) => q.pos === 'back').length; }
        p.wiped = false;
        emit(x, 'revived', { party: p.index, uid: fallen.uid, pos: fallen.pos, slot: fallen.slot }); // KO-4
        break;
      }
      case 'hpCost':
        if (m) { m.hp = Math.max(1, m.hp - Math.floor(m.maxHp * d.pct)); emit(x, 'hpCost', { party: p.index, slot: m.slot, hp: m.hp }); }
        break;
    }
  }
}

function resolveSkill(x: Ctx, p: Party, m: Member, idx: number, ally?: number): void {
  const def = x.c.units[m.uid]?.skills[idx];
  if (!def) return;
  emit(x, 'skillUsed', { party: p.index, slot: m.slot, uid: m.uid, skill: def.id, name: def.name, kind: def.kind });
  m.cds[idx] = secT(x.s, def.cooldownSec); // SKL-4
  if (def.kind === 'instant') m.instantLock = secT(x.s, tn(x.s, 'skill.instantLockSec'));
  else { m.gauge = 0; m.queued = -1; }
  applyEffects(x, p, m, m, def.effects, def.target, { ally, strike: def.kind === 'strike', dmgSrc: 'skill' });
}

// ---------- ZEN / CNJ ----------
function closeWindow(x: Ctx, p: Party): void {
  const s = x.s;
  const w = p.window;
  p.window = null;
  if (!w || w.links.length < 2) { if (w) emit(x, 'windowClosed', { party: p.index, links: w.links.length }); return; } // CNJ-3
  const share = tn(s, `conj.burstShare.links${Math.min(w.links.length, tn(s, 'conj.maxLinks'))}`);
  const sum = w.links.reduce((n, l) => n + l.damage, 0);
  const counts: Partial<Record<Element, number>> = {};
  let element = w.links[0]!.element, best = 0;
  for (const l of w.links) counts[l.element] = (counts[l.element] ?? 0) + 1;
  for (const l of w.links) if ((counts[l.element] ?? 0) > best) { best = counts[l.element] ?? 0; element = l.element; } // ties: earliest link
  const amount = softCap(s, sum * share, tn(s, 'cap.conjunction'));
  p.stats.conjunctions += 1;
  emit(x, 'conjunction', { party: p.index, links: w.links.length, element, share, sum });
  let t: Enemy | undefined = s.enemies[w.target];
  if (!t || t.dead) t = targetOf(s, p) ?? undefined;
  if (t) damageEnemy(x, p.index, t, amount, 'conjunction', { links: w.links.length, element }); // CNJ-4
}

function fireZenith(x: Ctx, p: Party, m: Member): void {
  const s = x.s;
  const t = targetOf(s, p);
  const z = x.c.units[m.uid]?.zenith;
  if (!t || !z) return;
  m.bar = 0; m.gauge = 0; m.heldSince = -1; m.queued = -1;
  emit(x, 'zenith', { party: p.index, slot: m.slot, uid: m.uid, name: z.name });
  p.stats.zeniths += 1;
  const dealt = memberHit(x, p, m, t, z.mult ?? tn(s, 'zenith.defaultMult'), 'zenith', { canMiss: false, gainsBar: false }); // ZEN-6
  for (const a of front(p)) if (a !== m) a.bar = Math.min(tn(s, 'zenith.barMax'), a.bar + tn(s, 'zenith.gainOnAllyZenith'));
  if (z.effects) applyEffects(x, p, m, m, z.effects, 'enemy', { strike: false, dmgSrc: 'zenith' });
  for (const e of living(s)) if (e === t) progress(x, e, 'zeniths', 1, p.index);
  if (!p.window) {
    p.window = { ticksLeft: secT(s, tn(s, 'conj.windowSec')), links: [], target: t.index }; // CNJ-1
    emit(x, 'windowOpened', { party: p.index });
  }
  if (!p.window.links.some((l) => l.uid === m.uid)) p.window.links.push({ uid: m.uid, damage: dealt, element: m.element }); // CNJ-2
  if (p.window.links.length >= tn(s, 'conj.maxLinks')) closeWindow(x, p);
}

function basicAttack(x: Ctx, p: Party, m: Member): void {
  const s = x.s;
  const t = targetOf(s, p);
  if (!t) return;
  const cap = tn(s, 'attack.multiRateCap');
  const triple = Math.min(cap, tn(s, 'attack.tripleRate') + sumKind(m.effects, 'tripleUp'));
  const dbl = Math.min(cap, tn(s, 'attack.doubleRate') + sumKind(m.effects, 'doubleUp'));
  const r1 = roll(x), r2 = roll(x);
  const hits = r1 < triple ? 3 : r2 < dbl ? 2 : 1; // ACT-2
  emit(x, 'attack', { party: p.index, slot: m.slot, uid: m.uid, hits, triple, tripleRoll: r1, double: dbl, doubleRoll: r2 });
  m.gauge = 0;
  for (let i = 0; i < hits; i++) memberHit(x, p, m, t, tn(s, 'attack.mult'), 'attack', { canMiss: true, gainsBar: true });
}

// ---------- ENM / OMN ----------
function pickWeighted<T>(x: Ctx, items: T[], weight: (t: T) => number, what: string): T | null {
  if (items.length === 0) return null;
  const ws = items.map(weight);
  const total = ws.reduce((a, b) => a + b, 0);
  const r = roll(x) * total;
  let acc = 0, pick = items.length - 1;
  for (let i = 0; i < items.length; i++) { acc += ws[i]!; if (r < acc) { pick = i; break; } }
  emit(x, 'targetRoll', { what, weights: ws, roll: r, pick });
  return items[pick] ?? null;
}
function pickParty(x: Ctx, e: Enemy): Party | null {
  const s = x.s;
  const total = e.damageByParty.reduce((a, b) => a + b, 0);
  return pickWeighted(x, s.parties.filter((p) => !p.wiped && front(p).length > 0),
    (p) => tn(s, 'hostility.partyBase') + tn(s, 'hostility.partyDamageShareWeight') * (total > 0 ? (e.damageByParty[p.index] ?? 0) / total : 0), 'party'); // TGT-3
}
function pickMember(x: Ctx, p: Party): Member | null {
  const s = x.s;
  return pickWeighted(x, front(p), (m) => tn(s, 'hostility.memberBase') * (has(m.effects, 'taunt') ? tn(s, 'status.taunt.hostilityMult') : 1), 'member');
}

function enemyUse(x: Ctx, e: Enemy, sk: EnemySkillDef, isSpecial: boolean): void {
  const s = x.s;
  emit(x, isSpecial ? 'specialResolved' : 'enemyAction', { enemy: e.index, skill: sk.id, name: sk.name, scope: sk.scope });
  let victims: { p: Party; m: Member }[] = [];
  if (sk.scope === 'single') { const p = pickParty(x, e); const m = p ? pickMember(x, p) : null; if (p && m) victims = [{ p, m }]; }
  else if (sk.scope === 'party') { const p = pickParty(x, e); if (p) victims = front(p).map((m) => ({ p, m })); }
  else if (sk.scope === 'raid') victims = s.parties.filter((p) => !p.wiped).flatMap((p) => front(p).map((m) => ({ p, m }))); // TGT-4
  const atkExtra = e.mode === 'ascendant' ? tn(s, 'mode.ascendant.atkMult') : 1; // MOD-3
  for (const d of sk.effects) {
    if (d.type === 'damage') {
      for (const { p, m } of victims) {
        for (let i = 0; i < (d.hits ?? 1); i++) {
          if (m.pos !== 'front') break;
          if (!isSpecial && has(e.effects, 'blind')) {
            const r = roll(x);
            const miss = r < tn(s, 'status.blind.missChance');
            emit(x, 'missRoll', { enemy: e.index, chance: tn(s, 'status.blind.missChance'), roll: r, miss });
            if (miss) continue;
          }
          const hit = computeHit(x, { atk: e.atk, aEffects: e.effects, aElement: d.element ?? e.element, def: m.def, dEffects: m.effects, dElement: m.element, mult: d.mult, cap: 0, atkExtra }); // DMG-7
          hurtMember(x, p, m, hit.final, 'enemy', { enemy: e.index, ...hit.breakdown });
        }
      }
    } else if (d.type === 'status') {
      if (d.to === 'self' || sk.scope === 'self') addEffect(x, e, d.kind, d.mag, secT(s, d.durationSec), d.id, d.bracket, d.permanent);
      else for (const { m } of victims) {
        if (m.pos !== 'front') continue;
        const chance = d.accuracy ?? 1;
        const r = roll(x);
        emit(x, 'statusRoll', { slot: m.slot, kind: d.kind, chance, roll: r, landed: r < chance });
        if (r < chance) addEffect(x, m, d.kind, d.mag, secT(s, d.durationSec), d.id, d.bracket);
      }
    } else if (d.type === 'heal') {
      e.hp = Math.min(e.maxHp, e.hp + Math.floor((d.pct ?? 0) * e.maxHp + (d.flat ?? 0)));
    }
  }
}

function startCast(x: Ctx, e: Enemy, def: EnemyDef, id: string, forced: boolean): void {
  const sp = def.specials.find((q) => q.id === id);
  if (!sp || e.mode === 'eclipsed') return;
  const total = secT(x.s, sp.castSec ?? tn(x.s, 'omen.castSec'));
  e.cast = { special: id, ticksLeft: total, total, kind: sp.cancel?.kind ?? '', need: sp.cancel?.amount ?? 0, progress: 0, forced };
  emit(x, 'castStarted', { enemy: e.index, special: id, name: sp.name, scope: sp.scope, castTicks: total, cancel: sp.cancel ?? null, forced }); // OMN-2
}

function enemyAct(x: Ctx, e: Enemy): void {
  const s = x.s;
  const def = x.c.enemies[e.id];
  if (!def) return;
  const phase = def.phases[e.phase] ?? def.phases[0];
  if (!phase) return;
  if (e.pips >= e.maxPips && e.maxPips > 0 && phase.specials.length > 0) {
    startCast(x, e, def, phase.specials[e.specialIndex % phase.specials.length]!, false);
    e.specialIndex += 1;
    return;
  }
  let use = 'attack';
  for (const entry of phase.script) {
    const w = entry.when;
    if (w?.everyN && (e.actions + 1) % w.everyN !== 0) continue;
    if (w?.hpBelow !== undefined && e.hp > e.maxHp * w.hpBelow) continue;
    if (w?.noBuff && has(e.effects, w.noBuff)) continue;
    use = entry.use; // ENM-1: first match wins
    break;
  }
  const sk = def.skills.find((q) => q.id === use) ?? { id: 'attack', name: 'Attack', scope: 'single' as const, effects: [{ type: 'damage' as const, mult: 1 }] };
  enemyUse(x, e, sk, false);
  e.actions += 1;
  e.gauge = 0;
  e.pips = Math.min(e.maxPips, e.pips + (e.mode === 'ascendant' ? tn(s, 'mode.ascendant.pipsPerAction') : tn(s, 'omen.pipsPerAction'))); // OMN-1
}

// ---------- commands ----------
function slotMember(p: Party, slot: number): Member | null {
  return p.members.find((m) => m.pos === 'front' && m.slot === slot) ?? null;
}

/** Returns '' when the command is legal for that party now, otherwise the reason. */
export function checkCommand(s: State, c: Content, pIdx: number, cmd: Command): string {
  if (s.over) return 'the battle is over';
  const p = s.parties[pIdx];
  if (!p) return 'no such party';
  if (cmd.type === 'setBehavior') return s.parties[cmd.party] ? '' : 'no such party';
  if (p.wiped) return 'that party is wiped';
  switch (cmd.type) {
    case 'useSkill': {
      const m = slotMember(p, cmd.slot);
      if (!m) return 'no front member in that slot';
      const def = cmd.skill < m.cds.length ? c.units[m.uid]?.skills[cmd.skill] : undefined; // SKL-6
      if (!def) return 'no such skill';
      if ((m.cds[cmd.skill] ?? 0) > 0) return 'that skill is on cooldown';
      if (def.kind === 'instant') {
        if (has(m.effects, 'stun')) return 'stunned';
        if (m.instantLock > 0) return 'too soon after the last instant skill';
      }
      if (def.target === 'ally' && cmd.ally !== undefined && !slotMember(p, cmd.ally)) return 'no ally in that slot';
      return '';
    }
    case 'fireZenith': {
      const m = slotMember(p, cmd.slot);
      if (!m) return 'no front member in that slot';
      if (!barFull(s, m)) return 'the Zenith bar is not full';
      if (!isReady(s, m)) return 'not ready to act';
      if (has(m.effects, 'stun')) return 'stunned';
      return living(s).length > 0 ? '' : 'no target';
    }
    case 'releaseZenith':
      return front(p).some((m) => barFull(s, m) && isReady(s, m) && !has(m.effects, 'stun')) ? '' : 'no member is ready with a full bar';
    case 'setHold':
      return cmd.slot === undefined || slotMember(p, cmd.slot) ? '' : 'no front member in that slot';
    case 'setAutoAttack':
    case 'cancelQueue': {
      const m = slotMember(p, cmd.slot);
      if (!m) return 'no front member in that slot';
      return cmd.type === 'cancelQueue' && m.queued < 0 ? 'nothing is queued' : '';
    }
    case 'invoke': {
      const k = p.constellations[cmd.index];
      if (!k || !k.id) return 'no constellation in that slot';
      if (k.cd > 0) return 'that constellation is not ready';
      if (p.invokeLock > 0) return 'the party invoked too recently';
      return '';
    }
    case 'setTarget': {
      const e = s.enemies[cmd.enemy];
      return e && !e.dead ? '' : 'no living enemy with that index';
    }
  }  return '';
}

export function applyCommand(x: Ctx, pIdx: number, cmd: Command): void {
  const s = x.s;
  const p = s.parties[pIdx]!;
  switch (cmd.type) {
    case 'useSkill': {
      const m = slotMember(p, cmd.slot)!;
      const def = x.c.units[m.uid]!.skills[cmd.skill]!;
      if (def.kind === 'instant') resolveSkill(x, p, m, cmd.skill, cmd.ally); // SKL-2
      else if (isReady(s, m) && !has(m.effects, 'stun') && living(s).length > 0) resolveSkill(x, p, m, cmd.skill, cmd.ally);
      else { m.queued = cmd.skill; emit(x, 'skillQueued', { party: pIdx, slot: m.slot, skill: def.id }); } // SKL-3
      break;
    }
    case 'fireZenith': fireZenith(x, p, slotMember(p, cmd.slot)!); break;
    case 'releaseZenith':
      for (const m of front(p)) if (m.pos === 'front' && barFull(s, m) && isReady(s, m) && !has(m.effects, 'stun') && living(s).length > 0) fireZenith(x, p, m); // ZEN-5
      break;
    case 'setHold':
      for (const m of front(p)) if (cmd.slot === undefined || cmd.slot === m.slot) { m.hold = cmd.on; if (!cmd.on) m.heldSince = -1; }
      break;
    case 'setAutoAttack': slotMember(p, cmd.slot)!.autoAttack = cmd.on; break;
    case 'cancelQueue': slotMember(p, cmd.slot)!.queued = -1; break;
    case 'invoke': {
      const k = p.constellations[cmd.index]!;
      const def = x.c.constellations[k.id];
      if (!def) break;
      k.cd = secT(s, def.invoke.cooldownSec);
      p.invokeLock = secT(s, tn(s, 'summon.partyLockSec'));
      emit(x, 'invoked', { party: pIdx, index: cmd.index, id: def.id, name: def.name });
      const f = front(p);
      const atk = f.length ? Math.round(f.reduce((n, m) => n + m.atk, 0) / f.length) : 0;
      applyEffects(x, p, null, { atk, effects: [], element: def.element }, def.invoke.effects, def.invoke.target === 'party' ? 'party' : 'allEnemies', { strike: false, dmgSrc: 'skill' }); // CST-3
      break;
    }
    case 'setTarget': p.target = cmd.enemy; break;
    case 'setBehavior': { const q = s.parties[cmd.party]!; q.behavior = { ...q.behavior, ...cmd.behavior }; break; }
  }
}

// ---------- create ----------
function makeBehavior(b?: Partial<Behavior>): Behavior {
  return { ...DEFAULT_BEHAVIOR, ...(b ?? {}) };
}

export function createBattle(setup: Setup, c: Content, baseTuning: Record<string, number>): State {
  const tuning = { ...baseTuning, ...(setup.tuning ?? {}) };
  const enc = c.encounters[setup.encounterId];
  const s: State = {
    tick: 0, rng: seedRng(setup.seed), tuning, setup: JSON.parse(JSON.stringify(setup)) as Setup,
    kind: enc?.kind ?? 'quest', limitTicks: 0, parties: [], enemies: [], controlled: 0, takeover: 0, over: '', overReason: '', log: [],
  };
  s.limitTicks = secT(s, tn(s, s.kind === 'raid' ? 'limit.raidSec' : 'limit.questSec'));
  const x: Ctx = { s, ev: [], c };
  const gmin = tn(s, 'atb.startGaugeMin'), gmax = tn(s, 'atb.startGaugeMax');
  const startGauge = (): number => Math.floor(gmin + (gmax - gmin) * nextFloat(s.rng)); // ATB-1
  const seen = new Set<string>();
  const nFront = tn(s, 'party.frontline'), nBack = tn(s, 'party.backline');
  setup.parties.slice(0, tn(s, 'raid.maxParties')).forEach((ps, index) => {
    const members: Member[] = [];
    for (const uid of ps.members) {
      const d = c.units[uid];
      if (!d || seen.has(uid) || members.length >= nFront + nBack) continue; // RAID-1, INV-6
      seen.add(uid);
      const i = members.length;
      const mod = ps.mods?.[uid] ?? {}; // UNIT-4
      const hp = Math.max(1, Math.round(d.hp * (mod.hp ?? 1))), atk = Math.max(1, Math.round(d.atk * (mod.atk ?? 1)));
      const nSkills = Math.max(0, Math.min(d.skills.length, mod.skills ?? tn(s, 'skill.baseSlots'))); // SKL-6
      members.push({
        uid, name: d.name, element: d.element, pos: i < nFront ? 'front' : 'back', slot: i < nFront ? i : i - nFront,
        hp, maxHp: hp, atk, def: d.def, spd: d.spd, gauge: i < nFront ? startGauge() : 0, bar: 0,
        hold: false, heldSince: -1, autoAttack: true, queued: -1, cds: d.skills.slice(0, nSkills).map(() => 0), instantLock: 0, effects: [],
      });
    }
    const lock = secT(s, tn(s, 'summon.initialLockSec'));
    const subs = (ps.subs ?? []).filter((id) => c.constellations[id]).slice(0, tn(s, 'summon.subSlots'));
    const main = ps.main && c.constellations[ps.main] ? ps.main : '';
    const party: Party = {
      index, members, target: 0, constellations: [{ id: main, cd: 0 }, ...subs.map((id) => ({ id, cd: lock }))],
      invokeLock: 0, swap: Array.from({ length: nFront }, () => 0), behavior: makeBehavior(ps.behavior), aiTimer: 0,
      window: null, wiped: members.length === 0, stats: { damage: 0, hits: 0, debuffs: 0, zeniths: 0, conjunctions: 0, cancels: 0 },
    };
    const aura = main ? c.constellations[main]?.aura : undefined;
    if (aura && aura.type === 'status') for (const m of members) addEffect(x, m, aura.kind, aura.mag, 0, aura.id ?? `aura:${main}`, aura.bracket ?? 'elemental', true); // CST-2
    s.parties.push(party);
  });
  (enc?.enemies ?? []).forEach((id) => {
    const d = c.enemies[id];
    if (!d) return;
    s.enemies.push(makeEnemy(s, d, id, startGauge()));
  });
  return s;
}

// ---------- advance ----------
function tickEffects(x: Ctx): void {
  const s = x.s;
  const interval = secT(s, tn(s, 'status.dotIntervalSec'));
  const pulseDue = (e: Effect): boolean => {
    if (!PULSES.has(e.kind)) return false;
    e.pulse -= 1;
    if (e.pulse > 0) return false;
    e.pulse = interval;
    return true;
  };
  for (const en of s.enemies) {
    if (en.dead) continue;
    for (const e of [...en.effects]) {
      if (pulseDue(e)) {
        if (e.kind === 'burn') damageEnemy(x, -1, en, Math.min(en.maxHp * tn(s, 'status.burn.pctMaxHpPerPulse'), tn(s, 'status.burn.capPerPulse')), 'dot', { kind: 'burn' });
        else if (e.kind === 'poison') damageEnemy(x, -1, en, Math.min(en.maxHp * tn(s, 'status.poison.pctMaxHpPerPulse'), tn(s, 'status.poison.capPerPulse')), 'dot', { kind: 'poison' });
        else if (e.kind === 'regen') en.hp = Math.min(en.maxHp, en.hp + Math.floor(en.maxHp * e.mag));
      }
      if (!e.permanent) e.ticks -= 1;
    }
    en.effects = en.effects.filter((e) => e.permanent || e.ticks > 0);
  }
  for (const p of s.parties) {
    for (const m of p.members) {
      if (m.pos === 'fallen') continue;
      for (const e of [...m.effects]) {
        if (m.pos === 'front' && pulseDue(e)) {
          if (e.kind === 'burn') hurtMember(x, p, m, m.maxHp * tn(s, 'status.burn.pctMaxHpPerPulse'), 'dot', { kind: 'burn' });
          else if (e.kind === 'poison') hurtMember(x, p, m, m.maxHp * tn(s, 'status.poison.pctMaxHpPerPulse'), 'dot', { kind: 'poison' });
          else if (e.kind === 'regen') heal(x, p, m, m.maxHp * e.mag);
        }
        if (!e.permanent) e.ticks -= 1;
      }
      m.effects = m.effects.filter((e) => e.permanent || e.ticks > 0);
    }
  }
}

function endCheck(x: Ctx): void {
  const s = x.s;
  if (s.over) return;
  if (s.enemies.every((e) => e.dead)) { s.over = 'victory'; s.overReason = 'every enemy is down'; } // END-1
  else if (s.parties.every((p) => p.wiped)) { s.over = 'defeat'; s.overReason = 'every party is wiped'; } // END-2
  else if (s.tick >= s.limitTicks) { s.over = 'defeat'; s.overReason = 'the time limit was reached'; } // END-3
  if (s.over) emit(x, 'battleOver', { result: s.over, reason: s.overReason });
}

export function advance(state: State, commands: Command[], c: Content): AdvanceResult {
  const ev: GameEvent[] = [];
  if (state.over) {
    for (const cmd of commands) ev.push({ type: 'commandRejected', tick: state.tick, command: cmd, reason: 'the battle is over' });
    return { state, events: ev }; // END-4
  }
  const { tuning, log, ...rest } = state;
  const s = { ...(structuredClone(rest) as Omit<State, 'tuning' | 'log'>), tuning, log } as State;
  const x: Ctx = { s, ev, c };
  const ticksPerSec = 1000 / tn(s, 'time.tickMs');
  const gmax = tn(s, 'atb.gaugeMax');

  // (1) commands
  for (const cmd of commands) {
    let reason = '';
    try {
      reason = cmd.type !== 'setBehavior' && s.parties[s.controlled]?.wiped ? 'the controlled party is wiped' : checkCommand(s, c, s.controlled, cmd);
    } catch { reason = 'malformed command'; }
    if (reason) { emit(x, 'commandRejected', { command: cmd, reason }); continue; }
    s.log = [...s.log, [s.tick, s.controlled, cmd]]; // ARCH-8
    applyCommand(x, s.controlled, cmd);
  }
  // (2) timed effects
  tickEffects(x);
  // (3) cooldowns and locks
  for (const p of s.parties) {
    if (p.invokeLock > 0) p.invokeLock -= 1;
    for (const k of p.constellations) if (k.cd > 0) k.cd -= 1;
    for (const m of p.members) {
      if (m.instantLock > 0) m.instantLock -= 1;
      for (let i = 0; i < m.cds.length; i++) if (m.cds[i]! > 0) m.cds[i]! -= 1;
    }
  }
  for (const e of s.enemies) {
    if (e.dead) continue;
    if (e.stagger > 0) e.stagger -= 1;
    if (e.mode === 'eclipsed') { e.modeTicks -= 1; if (e.modeTicks <= 0) setMode(x, e, 'normal'); }
  }
  // (4) gauges
  for (const p of s.parties) for (const m of front(p)) {
    if (has(m.effects, 'stun')) continue;
    m.gauge = Math.min(gmax, m.gauge + (tn(s, 'atb.baseFillPerSec') * (m.spd / tn(s, 'atb.spdReference')) * fillMod(s, m.effects)) / ticksPerSec); // ATB-2
  }
  for (const e of s.enemies) {
    if (e.dead || e.stagger > 0 || e.cast || e.mode === 'eclipsed' || has(e.effects, 'stun')) continue;
    const asc = e.mode === 'ascendant' ? tn(s, 'mode.ascendant.fillMult') : 1;
    e.gauge = Math.min(gmax, e.gauge + (tn(s, 'atb.baseFillPerSec') * (e.spd / tn(s, 'atb.spdReference')) * fillMod(s, e.effects) * asc) / ticksPerSec);
  }
  // (5) casts
  for (const e of s.enemies) {
    if (e.dead || !e.cast || s.over) continue;
    e.cast.ticksLeft -= 1;
    if (e.cast.ticksLeft > 0) continue;
    const cast = e.cast;
    const sp: SpecialDef | undefined = c.enemies[e.id]?.specials.find((q) => q.id === cast.special);
    e.cast = null;
    if (sp) enemyUse(x, e, sp, true);
    if (!cast.forced) { e.pips = 0; e.gauge = 0; } // OMN-5
  }
  // (6) enemies act
  for (const e of s.enemies) {
    if (e.dead || e.cast || e.stagger > 0 || e.mode === 'eclipsed' || has(e.effects, 'stun') || e.gauge < gmax) continue;
    if (s.parties.every((p) => p.wiped)) break;
    enemyAct(x, e);
  }
  // (7) AI parties
  for (const p of s.parties) {
    if (p.index === s.controlled || p.wiped) continue;
    p.aiTimer -= 1;
    if (p.aiTimer > 0) continue;
    p.aiTimer = secT(s, tn(s, 'ai.decisionIntervalSec')); // AIB-2
    for (const cmd of decide(s, c, p.index, p.behavior)) if (!checkCommand(s, c, p.index, cmd)) applyCommand(x, p.index, cmd);
  }
  // (8) party members act
  for (const p of s.parties) {
    if (p.wiped) continue;
    for (const m of front(p)) {
      if (m.pos !== 'front' || m.gauge < gmax || has(m.effects, 'stun') || living(s).length === 0) continue;
      const full = barFull(s, m);
      if (full && !m.hold) fireZenith(x, p, m); // ACT-1a
      else if (m.queued >= 0 && (m.cds[m.queued] ?? 0) === 0) resolveSkill(x, p, m, m.queued); // ACT-1b
      else if (full && m.hold) { if (m.heldSince < 0) m.heldSince = s.tick; } // ACT-1c, ZEN-4
      else if (m.autoAttack) basicAttack(x, p, m); // ACT-1d
    }
  }
  // (9) Conjunction windows
  for (const p of s.parties) {
    if (!p.window) continue;
    p.window.ticksLeft -= 1;
    if (p.window.ticksLeft <= 0) closeWindow(x, p);
  }
  // (10) swaps and takeover
  for (const p of s.parties) {
    for (let slot = 0; slot < p.swap.length; slot++) {
      if (p.swap[slot]! <= 0) continue;
      p.swap[slot]! -= 1;
      if (p.swap[slot]! > 0) continue;
      const next = p.members.filter((m) => m.pos === 'back').sort((a, b) => a.slot - b.slot)[0];
      if (!next || slotMember(p, slot)) continue;
      next.pos = 'front'; next.slot = slot; next.gauge = 0; // KO-2
      emit(x, 'swappedIn', { party: p.index, slot, uid: next.uid });
    }
  }
  if (s.takeover > 0) {
    s.takeover -= 1;
    if (s.takeover <= 0) {
      const next = s.parties.find((p) => !p.wiped);
      if (next) { s.controlled = next.index; emit(x, 'controlPassed', { party: next.index }); } // RAID-3
    }
  }
  // (11) end
  s.tick += 1;
  endCheck(x);
  return { state: s, events: ev };
}

export function legalCommands(s: State, c: Content, pIdx: number): Command[] {
  const out: Command[] = [];
  const p = s.parties[pIdx];
  if (!p || s.over || p.wiped) return out;
  const add = (cmd: Command): void => { if (!checkCommand(s, c, pIdx, cmd)) out.push(cmd); };
  for (const m of front(p)) {
    (c.units[m.uid]?.skills ?? []).forEach((_, i) => add({ type: 'useSkill', slot: m.slot, skill: i }));
    add({ type: 'fireZenith', slot: m.slot });
    add({ type: 'setHold', slot: m.slot, on: !m.hold });
    add({ type: 'setAutoAttack', slot: m.slot, on: !m.autoAttack });
    add({ type: 'cancelQueue', slot: m.slot });
  }
  add({ type: 'releaseZenith' });
  p.constellations.forEach((_, i) => add({ type: 'invoke', index: i }));
  for (const e of living(s)) add({ type: 'setTarget', enemy: e.index });
  return out;
}
