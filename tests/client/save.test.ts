import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { advance, content, createBattle } from '../../src/engine/index';
import { describeSave, isCheckpoint, makeSave, readSave, SAVE_KEY, writeSave } from '../../src/client/save';
import { EFFECTS } from '../../src/client/battle/effects';
import { SOUND_NAMES } from '../../src/client/battle/sfx';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }; };
const fresh = () => createBattle({ encounterId: 'quest-jackals', seed: 5, parties: [{ members: ['ishara', 'maelis', 'oren', 'kestrel'], main: 'forge' }] });
const play = (n: number) => { let s = fresh(); const ev = []; for (let i = 0; i < n && !s.over; i++) { const r = advance(s, i === 3 ? [{ type: 'setTarget', enemy: 1 }] : []); s = r.state; ev.push(...r.events); } return { s, ev }; };

describe('save', () => {
  it('SAV-1 the envelope carries game, version, time, setup, seed, commands and a snapshot that reopens', () => {
    const { s } = play(200);
    const store = mem();
    writeSave(store, s, '2026-12-24T10:00:00Z');
    const env = JSON.parse(store.m.get(SAVE_KEY)!);
    expect(Object.keys(env).sort()).toEqual(['commands', 'game', 'savedAt', 'seed', 'setup', 'snapshot', 'version']);
    expect(env).toMatchObject({ game: 'star-road', version: 1, seed: 5, savedAt: '2026-12-24T10:00:00Z' });
    expect(env.commands.length).toBe(1);
    const back = readSave(store.m.get(SAVE_KEY)!, content, 1);
    expect(back.ok).toBe(true);
    if (back.ok) expect(advance(back.save.snapshot).state).toEqual(advance(s).state); // it continues identically
  });
  it('SAV-2 checkpoints are enemy triggers and enemy deaths; Continue names the encounter, boss HP and time', () => {
    const { ev } = play(6000);
    expect(isCheckpoint(ev.filter((e) => e.type === 'enemyDied'))).toBe(true);
    expect(isCheckpoint(ev.filter((e) => e.type === 'damage'))).toBe(false);
    const s = createBattle({ encounterId: 'raid-vhal', seed: 1, parties: [{ members: ['ishara'] }] });
    s.enemies[0]!.hp = Math.floor(s.enemies[0]!.maxHp * 0.42);
    expect(describeSave(makeSave(s, 'T'), content)).toEqual({ encounter: 'Vhal, the Unstrung Lyre', bossHpPct: 42, savedAt: 'T' });
  });
  it('SAV-3 unreadable, foreign, old or missing-content saves are refused with a reason; a finished battle clears its save', () => {
    const good = makeSave(play(50).s, 'T');
    const bad = (change: (e: Record<string, any>) => void): string => { const e = JSON.parse(JSON.stringify(good)); change(e); const r = readSave(JSON.stringify(e), content, 1); return r.ok ? 'ok' : r.reason; };
    expect(readSave(null, content, 1)).toEqual({ ok: false, reason: 'there is no saved battle' });
    expect(readSave('{nope', content, 1)).toMatchObject({ ok: false, reason: 'the save cannot be read' });
    expect(bad((e) => { e.game = 'other'; })).toMatch(/another game/);
    expect(bad((e) => { e.version = 0; })).toMatch(/version 0/);
    expect(bad((e) => { delete e.snapshot.parties; })).toMatch(/incomplete/);
    expect(bad((e) => { e.setup.encounterId = 'gone'; })).toMatch(/encounter/);
    expect(bad((e) => { e.snapshot.parties[0].members[0].uid = 'ghost'; })).toMatch(/pilgrim/);
    expect(bad((e) => { e.snapshot.enemies[0].id = 'ghost'; })).toMatch(/enemy/);
    expect(bad(() => {})).toBe('ok');
    const store = mem();
    writeSave(store, play(50).s, 'T');
    expect(store.m.has(SAVE_KEY)).toBe(true);
    const done = play(100000).s;
    expect(done.over).not.toBe('');
    writeSave(store, done, 'T');
    expect(store.m.has(SAVE_KEY)).toBe(false);
  });
  it('INV-3 every event type the sim emits has an effect entry and a sound entry', () => {
    const src = readFileSync('src/engine/battle.ts', 'utf8');
    const types = new Set([...src.matchAll(/emit\(x, (?:isSpecial \? )?'(\w+)'(?: : '(\w+)')?/g)].flatMap((m) => [m[1]!, m[2]].filter(Boolean) as string[]));
    expect(types.size).toBeGreaterThan(25);
    expect([...types].filter((t) => !EFFECTS[t])).toEqual([]);
    for (const e of Object.values(EFFECTS)) expect(e.sound === 'none' || SOUND_NAMES.includes(e.sound), e.sound).toBe(true);
  });
});
