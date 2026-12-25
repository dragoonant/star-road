// Battle save (spec section 22). Pure functions; storage is passed in so tests run headless.
import type { Command, Content, Setup, State } from '../engine/types';

export const SAVE_KEY = 'starroad-save';
export interface SaveEnvelope {
  game: 'star-road'; version: number; savedAt: string;
  setup: Setup; seed: number; commands: [number, number, Command][]; snapshot: State;
}
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export type ReadResult = { ok: true; save: SaveEnvelope } | { ok: false; reason: string };

export function makeSave(state: State, savedAt: string): SaveEnvelope { // SAV-1
  return {
    game: 'star-road', version: state.tuning['save.version'] ?? 1, savedAt,
    setup: state.setup, seed: state.setup.seed, commands: state.log, snapshot: state,
  };
}

export function readSave(text: string | null, content: Content, version: number): ReadResult { // SAV-3
  if (text === null || text === '') return { ok: false, reason: 'there is no saved battle' };
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { ok: false, reason: 'the save cannot be read' }; }
  const e = v as Partial<SaveEnvelope> | null;
  if (!e || typeof e !== 'object' || e.game !== 'star-road') return { ok: false, reason: 'the save is from another game' };
  if (e.version !== version) return { ok: false, reason: `the save is from version ${String(e.version)} and this is version ${version}` };
  const s = e.snapshot;
  if (!s || !e.setup || !Array.isArray(e.commands) || !Array.isArray(s.parties) || !Array.isArray(s.enemies) || typeof s.tick !== 'number') {
    return { ok: false, reason: 'the save is incomplete' };
  }
  if (!content.encounters[e.setup.encounterId]) return { ok: false, reason: `the save needs an encounter this build does not have (${e.setup.encounterId})` };
  for (const p of s.parties) for (const m of p.members) if (!content.units[m.uid]) return { ok: false, reason: `the save needs a pilgrim this build does not have (${m.uid})` };
  for (const en of s.enemies) if (!content.enemies[en.id]) return { ok: false, reason: `the save needs an enemy this build does not have (${en.id})` };
  if (s.over !== '') return { ok: false, reason: 'the saved battle is already finished' };
  return { ok: true, save: e as SaveEnvelope };
}

/** What Continue shows (SAV-2): encounter, boss HP percentage, time saved. */
export function describeSave(save: SaveEnvelope, content: Content): { encounter: string; bossHpPct: number; savedAt: string } {
  const boss = save.snapshot.enemies.reduce((a, b) => (b.maxHp > a.maxHp ? b : a), save.snapshot.enemies[0]!);
  return {
    encounter: content.encounters[save.setup.encounterId]?.name ?? save.setup.encounterId,
    bossHpPct: Math.ceil((100 * boss.hp) / boss.maxHp), savedAt: save.savedAt,
  };
}

/** SAV-2: a battle is saved when it starts and at each checkpoint event. */
export function isCheckpoint(events: { type: string; checkpoint?: unknown }[]): boolean {
  return events.some((e) => e.checkpoint === true);
}
export function writeSave(store: Store, state: State, savedAt: string): void {
  if (state.over !== '') { store.removeItem(SAVE_KEY); return; } // SAV-3: a finished battle clears its save
  store.setItem(SAVE_KEY, JSON.stringify(makeSave(state, savedAt)));
}
