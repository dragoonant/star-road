// query.*: every number an interface shows (ARCH-4). The client never does rules maths.
import { atkMod, barFull, DEBUFFS, defMod, elementMod, fillMod, front, has, isReady, softCap, targetOf, tn } from './battle';
import type { Content, Enemy, Member, State } from './types';

function secs(s: State, ticks: number): number {
  return (ticks * tn(s, 'time.tickMs')) / 1000;
}
function fillPerSec(s: State, u: { spd: number; effects: Member['effects'] }, extra = 1): number {
  return tn(s, 'atb.baseFillPerSec') * (u.spd / tn(s, 'atb.spdReference')) * fillMod(s, u.effects) * extra;
}

export const query = {
  /** Expected damage of one hit at the given multiplier against the party's target: no variance, no critical. */
  hitPreview(s: State, pIdx: number, slot: number, mult: number, src: 'attack' | 'skill' | 'zenith' = 'attack') {
    const p = s.parties[pIdx];
    const m = p ? front(p).find((q) => q.slot === slot) : undefined;
    const t = p ? targetOf(s, p) : null;
    if (!p || !m || !t) return null;
    const am = atkMod(s, m.effects), dm = defMod(s, t.effects), em = elementMod(s, m.element, t.element);
    const raw = (m.atk * mult * am * em) / Math.max(t.def * dm, tn(s, 'dmg.minDef'));
    const capped = softCap(s, raw, tn(s, src === 'attack' ? 'cap.attack' : src === 'zenith' ? 'cap.zenith' : 'cap.skill'));
    const taken = t.mode === 'eclipsed' ? tn(s, 'mode.eclipsed.damageTakenMult') : 1;
    return { damage: Math.max(tn(s, 'dmg.min'), Math.floor(capped * taken)), atk: m.atk, mult, atkMod: am, defMod: dm, elementMod: em, targetMod: taken, critChance: tn(s, 'crit.baseRate') };
  },
  zenithPreview(s: State, c: Content, pIdx: number, slot: number) {
    const m = s.parties[pIdx] ? front(s.parties[pIdx]!).find((q) => q.slot === slot) : undefined;
    if (!m) return null;
    return query.hitPreview(s, pIdx, slot, c.units[m.uid]?.zenith.mult ?? tn(s, 'zenith.defaultMult'), 'zenith');
  },
  /** Seconds until the unit is next ready at its current fill rate; 0 when ready, null when it is not filling. */
  secondsToReady(s: State, u: Member | Enemy): number | null {
    if (isReady(s, u)) return 0;
    if (has(u.effects, 'stun')) return null;
    let extra = 1;
    if ('mode' in u) {
      if (u.stagger > 0 || u.cast || u.mode === 'eclipsed') return null;
      if (u.mode === 'ascendant') extra = tn(s, 'mode.ascendant.fillMult');
    }
    const rate = fillPerSec(s, u, extra);
    return rate > 0 ? (tn(s, 'atb.gaugeMax') - u.gauge) / rate : null;
  },
  cooldownSec(s: State, m: Member, skill: number): number {
    return secs(s, m.cds[skill] ?? 0);
  },
  /** Chance that a debuff with this accuracy lands on the enemy now (BUF-6). */
  landChance(s: State, e: Enemy, kind: string, accuracy: number | undefined): number {
    if (!DEBUFFS.has(kind)) return 1;
    return accuracy === undefined ? 1 : Math.max(tn(s, 'debuff.minLandChance'), accuracy * (1 - (e.resist[kind] ?? 0)));
  },
  cast(s: State, c: Content, e: Enemy) {
    if (!e.cast) return null;
    const sp = c.enemies[e.id]?.specials.find((q) => q.id === e.cast!.special);
    return { name: sp?.name ?? e.cast.special, scope: sp?.scope ?? 'single', secondsLeft: secs(s, e.cast.ticksLeft), fraction: 1 - e.cast.ticksLeft / Math.max(1, e.cast.total), cancelKind: e.cast.kind, need: e.cast.need, progress: Math.min(e.cast.progress, e.cast.need) };
  },
  mode(s: State, e: Enemy) {
    return { mode: e.mode, fraction: e.modeMax > 0 ? e.modeGauge / e.modeMax : 0, secondsLeft: e.mode === 'eclipsed' ? secs(s, e.modeTicks) : 0 };
  },
  heldCount(s: State, pIdx: number): number {
    const p = s.parties[pIdx];
    return p ? front(p).filter((m) => m.hold && barFull(s, m) && isReady(s, m)).length : 0;
  },
  window(s: State, pIdx: number) {
    const w = s.parties[pIdx]?.window;
    return w ? { links: w.links.length, secondsLeft: secs(s, w.ticksLeft) } : null;
  },
  timeLeftSec(s: State): number {
    return secs(s, Math.max(0, s.limitTicks - s.tick));
  },
  elapsedSec(s: State): number {
    return secs(s, s.tick);
  },
};
