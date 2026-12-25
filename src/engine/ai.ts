// AI party decisions (spec section 19). Deterministic: reads the state only, no randomness (AIB-2).
// The same function drives the headless bot for the controlled party in tools/sim.ts.
import { barFull, DEBUFFS, front, has, isReady, living, targetOf, tn, secT } from './battle';
import type { Behavior, Command, Content, EffectDef, Enemy, SkillDef, State } from './types';

function hasEffect(sk: { effects: EffectDef[] }, type: EffectDef['type']): boolean {
  return sk.effects.some((e) => e.type === type);
}
function isDebuffSkill(sk: SkillDef): boolean {
  return sk.effects.some((e) => e.type === 'status' && DEBUFFS.has(e.kind));
}

const DEFENSIVE = new Set(['defUp', 'taunt', 'atkDown', 'slow', 'blind', 'stun']);

export function decide(s: State, c: Content, pIdx: number, b: Behavior): Command[] {
  const out: Command[] = [];
  const p = s.parties[pIdx];
  if (!p || p.wiped || s.over) return out;
  const f = front(p);
  const foes = living(s);
  if (foes.length === 0) return out;

  // target (AIB-1)
  let want: Enemy | null = null;
  if (b.target === 'followPlayer') want = targetOf(s, s.parties[s.controlled] ?? p);
  else if (b.target === 'lowestHp') want = [...foes].sort((a, e) => a.hp - e.hp)[0] ?? null;
  else want = [...foes].sort((a, e) => e.maxHp - a.maxHp)[0] ?? null;
  if (want && want.index !== p.target) out.push({ type: 'setTarget', enemy: want.index });
  const target = want ?? foes[0]!;

  const casting = b.cancel ? foes.find((e) => e.cast && e.cast.kind !== '') : undefined;
  const cancelKind = casting?.cast?.kind ?? '';
  const eclipsed = target.mode === 'eclipsed';
  const hasModes = target.modeMax > 0;
  const saving = b.skills === 'saveForEclipsed' && hasModes && target.mode === 'ascendant'; // AIB-5: save only when Eclipsed is coming

  // Zenith stance (AIB-3, AIB-4, AIB-7)
  const held = f.filter((m) => barFull(s, m) && isReady(s, m) && !has(m.effects, 'stun'));
  const wantHold = b.zenith !== 'asap';
  for (const m of f) if (m.hold !== wantHold) out.push({ type: 'setHold', slot: m.slot, on: wantHold });
  if (wantHold && held.length > 0) {
    const oldest = Math.min(...held.map((m) => (m.heldSince < 0 ? s.tick : m.heldSince)));
    const tooLong = s.tick - oldest >= secT(s, tn(s, 'ai.holdMaxSec'));
    const enough = held.length >= Math.min(tn(s, 'ai.holdMinReady'), f.length);
    const chainLike = b.zenith === 'chain' || !hasModes;
    const go = tooLong || (chainLike ? enough : eclipsed) || cancelKind === 'zeniths' || cancelKind === 'hits' || cancelKind === 'damage';
    if (go) out.push({ type: 'releaseZenith' });
  }

  // skills
  const hurt = [...f].sort((a, m) => a.hp / a.maxHp - m.hp / m.maxHp)[0];
  const needHeal = !!hurt && hurt.hp / hurt.maxHp <= tn(s, 'ai.healBelowPct');
  for (const m of f) {
    if (has(m.effects, 'stun')) continue;
    let usedInstant = m.instantLock > 0;
    const skills = c.units[m.uid]?.skills ?? [];
    for (let i = 0; i < Math.min(skills.length, m.cds.length); i++) {
      const sk = skills[i]!;
      if ((m.cds[i] ?? 0) > 0) continue;
      if (sk.kind === 'instant' && usedInstant) continue;
      // A strike would spend the action a full Zenith bar is waiting for (ACT-1), so keep the action for the Zenith.
      if (sk.kind === 'strike' && barFull(s, m)) continue;
      // A skill is worth using when any of its effects is useful now. Utility effects (heal, revive, cleanse,
      // dispel, stall) have conditions; damage, statuses, shields and bar gifts are useful unless being saved.
      let ally: number | undefined;
      let utility = false, general = false, defensive = false;
      for (const e of sk.effects) {
        if (e.type === 'heal') { if (b.heal && needHeal) { utility = true; ally = hurt?.slot; } } // AIB-6
        else if (e.type === 'revive') utility = utility || p.members.some((q) => q.pos === 'fallen');
        else if (e.type === 'cleanse') utility = utility || f.some((q) => q.effects.some((g) => DEBUFFS.has(g.kind)));
        else if (e.type === 'dispel') utility = utility || target.effects.some((g) => !DEBUFFS.has(g.kind) && !g.permanent);
        else if (e.type === 'stall') utility = utility || (target.pips > 0 && !target.cast);
        else if (e.type === 'shield' || (e.type === 'status' && DEFENSIVE.has(e.kind))) defensive = true; // AIB-5: never saved
        else if (e.type === 'status' && e.kind === 'regen') defensive = defensive || f.some((q) => q.hp < q.maxHp);
        else if (e.type !== 'hpCost') general = true;
      }
      const forCancel = (cancelKind === 'debuffs' && isDebuffSkill(sk)) || ((cancelKind === 'hits' || cancelKind === 'damage') && hasEffect(sk, 'damage')); // AIB-7
      if (general && sk.target === 'ally' && ally === undefined) ally = [...f].sort((q, r) => r.bar - q.bar).find((q) => q !== m && !barFull(s, q))?.slot;
      const use = utility || forCancel || defensive || (general && !saving);
      if (!use) continue;
      if (sk.kind === 'strike') { if (m.queued < 0 || isReady(s, m)) { out.push({ type: 'useSkill', slot: m.slot, skill: i }); break; } }
      else { out.push({ type: 'useSkill', slot: m.slot, skill: i, ...(ally !== undefined ? { ally } : {}) }); usedInstant = true; }
    }
  }

  // constellations: heals when needed, everything else when available (and not being saved)
  if (p.invokeLock <= 0) {
    for (let i = 0; i < p.constellations.length; i++) {
      const k = p.constellations[i]!;
      const def = c.constellations[k.id];
      if (!def || k.cd > 0) continue;
      const isHeal = hasEffect(def.invoke, 'heal');
      if (isHeal ? b.heal && needHeal : !saving) { out.push({ type: 'invoke', index: i }); break; }
    }
  }
  return out;
}
