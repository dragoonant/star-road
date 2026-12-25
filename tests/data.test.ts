import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkKeys } from '../tools/spec-keys';

describe('spec and data agree', () => {
  const r = checkKeys();
  it('ARCH-2 every tuning key cited by the spec exists in tuning.json', () => {
    expect(r.missingFromData).toEqual([]);
  });
  it('ARCH-4 every tuning key is cited by a spec rule and is a finite number', () => {
    expect(r.neverCited).toEqual([]);
    expect(r.nonNumeric).toEqual([]);
  });
  it('ARCH-5 tuning.json is plain JSON that round-trips', () => {
    const raw = JSON.parse(readFileSync('src/data/tuning.json', 'utf8'));
    expect(JSON.parse(JSON.stringify(raw))).toEqual(raw);
  });
  it('TIME-1 the tick divides one second into a whole number of ticks', () => {
    const raw = JSON.parse(readFileSync('src/data/tuning.json', 'utf8'));
    expect(Number.isInteger(1000 / raw.time.tickMs)).toBe(true);
  });
});

import { existsSync } from 'node:fs';
import { content as artContent } from '../src/engine/index';
it('HUD-2 every pilgrim and every enemy has its own battle sprite, and every backdrop exists', () => {
  const missing = [...Object.keys(artContent.units), ...Object.keys(artContent.enemies)].filter((id) => !existsSync('public/art/sprites/' + id + '.webp'));
  expect(missing).toEqual([]);
  for (const b of ['road', 'ford', 'sky']) expect(existsSync('public/art/bg/' + b + '.webp'), b).toBe(true);
});

import animAtlas from '../src/data/anim.json';
import { existsSync as animExists } from 'node:fs';
import unitsForAnim from '../src/data/units.json';
import enemiesForAnim from '../src/data/enemies.json';

it('HUD-2 every pilgrim and every enemy except the practice post has an animation atlas with idle, run, attack, cast, hit and fall', () => {
  const ids = [...unitsForAnim.map((u) => u.id), ...enemiesForAnim.map((e) => e.id).filter((id) => id !== 'post')];
  for (const id of ids) {
    const a = (animAtlas as Record<string, { anims: Record<string, { n: number }> }>)[id];
    expect(a, id).toBeTruthy();
    for (const n of ['idle', 'run', 'attack', 'cast', 'hit', 'fall']) expect(a!.anims[n]!.n, id + ' ' + n).toBeGreaterThanOrEqual(6);
    expect(animExists('public/art/anim/' + id + '.webp'), id).toBe(true);
  }
});

it('UIX-4 every pilgrim has a portrait and every weapon and constellation has an icon', () => {
  const ids = (f: string): string[] => (JSON.parse(readFileSync('src/data/' + f, 'utf8')) as { id: string }[]).map((x) => x.id);
  for (const id of ids('units.json')) expect(animExists('public/art/portraits/' + id + '.webp'), id).toBe(true);
  for (const id of ids('weapons.json')) expect(animExists('public/art/items/' + id + '.webp'), id).toBe(true);
  for (const id of ids('constellations.json')) expect(animExists('public/art/items/' + id + '.webp'), id).toBe(true);
});
