// Plain-JSON types for everything outside a battle (spec 20-collection). No classes, Maps, Sets or functions in Profile.
import type { Element, MemberMods, Setup } from '../engine/types';

export type Rarity = 'R' | 'SR' | 'SSR';
export type Bracket = 'sigil' | 'crest' | 'relic';
export interface WeaponDef { id: string; name: string; element: Element; rarity: Rarity; power: number; skill: { bracket: Bracket; stat: 'atk' | 'hp'; mag: number } }
export interface NodeDef { id: string; name: string; encounterId: string; scale: { hp: number; atk: number }; first: number; stardust: number; xp: number; glass: number; unlock?: string }
export interface BannerDef { id: string; name: string; featured: string[] }
export interface TaskDef { kind: TaskKind; goal: number; text: string }
export type TaskKind = 'zeniths' | 'conjunctions' | 'cancels' | 'wins' | 'draws' | 'raids';
export interface RoadData {
  chapters: NodeDef[]; board: NodeDef[]; sky: NodeDef[]; banners: BannerDef[]; tasks: TaskDef[];
  starter: { pilgrims: string[]; weapons: string[]; constellations: string[] };
}

export interface OwnedPilgrim { level: number; xp: number; uncap: number; stars: number }
export interface WeaponInstance { uid: number; id: string; level: number; uncap: number }
export interface PartyPlan { members: string[]; main: string; subs: string[] }
export interface Task { kind: TaskKind; goal: number; text: string; progress: number; done: boolean }
export interface Profile {
  game: 'star-road'; version: number; rng: number[];
  stardust: number; glass: number; leagues: number; draws: number;
  pilgrims: Record<string, OwnedPilgrim>;
  weapons: WeaponInstance[]; nextWeaponUid: number;
  constellations: string[];
  parties: PartyPlan[];
  reliquary: (number | null)[];
  guiding: Record<string, number>;
  clears: Record<string, number>;
  tasks: Task[];
}

export type ItemKind = 'pilgrim' | 'weapon' | 'constellation';
export interface DrawResult {
  id: string; kind: ItemKind; rarity: Rarity; name: string; isNew: boolean; featured: boolean; guaranteed: boolean;
  gained: string; rolls: { rarity: number; featured?: number; kind?: number; item: number };
}
export interface StatBreakdown {
  hp: number; atk: number; skills: number;
  level: number; levelMult: number; power: number; powerAtk: number; powerHp: number;
  brackets: { bracket: Bracket; stat: 'atk' | 'hp'; sum: number; boosted: boolean }[];
}
export interface NodeView extends NodeDef { group: 'road' | 'board' | 'sky'; open: boolean; clears: number; kind: 'quest' | 'raid' }
export interface Gains {
  victory: boolean; stardust: number; glass: number; xp: number; firstClear: boolean;
  levelUps: { uid: string; from: number; to: number }[]; tasksDone: string[]; newTasks: boolean;
}
export type Res<T = object> = ({ ok: true; profile: Profile } & T) | { ok: false; reason: string };
export type { Element, MemberMods, Setup };
