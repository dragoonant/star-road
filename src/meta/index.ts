// Public surface of the collection rules, bound to the game's own data.
import weaponsJson from '../data/weapons.json';
import roadJson from '../data/road.json';
import { baseTuning, content } from '../engine/index';
import type { MetaContent } from './meta';
import type { RoadData, WeaponDef } from './types';

export * from './types';
export * from './meta';
export const metaContent: MetaContent = {
  battle: content,
  weapons: Object.fromEntries((weaponsJson as WeaponDef[]).map((w) => [w.id, w])),
  road: roadJson as RoadData,
  tuning: baseTuning,
};
export type { MetaContent } from './meta';
