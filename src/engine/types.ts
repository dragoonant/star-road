// Plain-JSON types for the battle sim (spec section 0). No classes, Maps, Sets or functions in State.

export type Element = 'ember' | 'tide' | 'stone' | 'gale' | 'dawn' | 'dusk';
export type StatusKind =
  | 'atkUp' | 'defUp' | 'atkDown' | 'defDown' | 'haste' | 'slow' | 'critUp' | 'doubleUp' | 'tripleUp'
  | 'burn' | 'poison' | 'blind' | 'regen' | 'shield' | 'taunt' | 'stun';
export type Bracket = 'normal' | 'elemental' | 'unique';
export type Target = 'enemy' | 'allEnemies' | 'self' | 'ally' | 'party';
export type DamageSource = 'attack' | 'skill' | 'zenith' | 'conjunction' | 'dot' | 'enemy';

// ---------- content (static data, never stored in State) ----------
export type EffectDef =
  | { type: 'damage'; mult: number; hits?: number; element?: Element; cap?: number; bonusVsStatus?: { kind: StatusKind; mult: number }; to?: Target }
  | { type: 'status'; kind: StatusKind; id?: string; mag: number; durationSec: number; accuracy?: number; bracket?: Bracket; permanent?: boolean; to?: Target }
  | { type: 'heal'; pct?: number; flat?: number; to?: Target }
  | { type: 'shield'; pct?: number; flat?: number; durationSec: number; to?: Target }
  | { type: 'barGain'; amount: number; to?: Target }
  | { type: 'gaugeGain'; amount: number; to?: Target }
  | { type: 'dispel' }
  | { type: 'cleanse'; to?: Target }
  | { type: 'stall'; pips: number }
  | { type: 'revive'; pct: number }
  | { type: 'hpCost'; pct: number };

export interface SkillDef { id: string; name: string; kind: 'strike' | 'instant'; cooldownSec: number; target: Target; effects: EffectDef[] }
export interface ZenithDef { name: string; mult?: number; effects?: EffectDef[] }
export interface UnitDef {
  id: string; name: string; element: Element; rarity: 'R' | 'SR' | 'SSR'; role: string;
  hp: number; atk: number; def: number; spd: number; skills: SkillDef[]; zenith: ZenithDef;
}

export type EnemyScope = 'single' | 'party' | 'raid' | 'self';
export interface EnemySkillDef { id: string; name: string; scope: EnemyScope; effects: EffectDef[] }
export type CancelKind = 'hits' | 'damage' | 'debuffs' | 'zeniths';
export interface SpecialDef extends EnemySkillDef { castSec?: number; cancel?: { kind: CancelKind; amount: number } }
export interface ScriptEntry { when?: { everyN?: number; hpBelow?: number; noBuff?: StatusKind }; use: string }
export interface PhaseDef { script: ScriptEntry[]; specials: string[] }
export interface TriggerDef {
  hpPct: number; phase?: number; special?: string; summon?: string[]; cleanse?: boolean; mode?: 'ascendant'; element?: Element; atkMult?: number;
}
export interface EnemyDef {
  id: string; name: string; element: Element; hp: number; atk: number; def: number; spd: number;
  pips: number; modeGauge: number; resist?: Partial<Record<StatusKind, number>>; stunImmune?: boolean;
  skills: EnemySkillDef[]; specials: SpecialDef[]; phases: PhaseDef[]; triggers?: TriggerDef[];
}
export interface ConstellationDef {
  id: string; name: string; element: Element; rarity?: 'R' | 'SR' | 'SSR'; aura?: EffectDef;
  invoke: { cooldownSec: number; target: 'party' | 'allEnemies'; effects: EffectDef[] };
}
export interface EncounterDef { id: string; name: string; kind: 'quest' | 'raid'; enemies: string[] }
export interface Content {
  units: Record<string, UnitDef>;
  enemies: Record<string, EnemyDef>;
  constellations: Record<string, ConstellationDef>;
  encounters: Record<string, EncounterDef>;
}

// ---------- state ----------
export interface Effect {
  id: string; kind: StatusKind; mag: number; ticks: number; bracket: Bracket; permanent: boolean; pulse: number;
}
export interface Member {
  uid: string; name: string; element: Element;
  pos: 'front' | 'back' | 'fallen'; slot: number;
  hp: number; maxHp: number; atk: number; def: number; spd: number;
  gauge: number; bar: number; hold: boolean; heldSince: number; autoAttack: boolean;
  queued: number; // skill index, -1 = none
  cds: number[]; instantLock: number; effects: Effect[];
}
export interface Behavior {
  zenith: 'asap' | 'chain' | 'onEclipsed';
  skills: 'onCooldown' | 'saveForEclipsed';
  heal: boolean; cancel: boolean;
  target: 'followPlayer' | 'lowestHp' | 'boss';
}
export interface Link { uid: string; damage: number; element: Element }
export interface PartyStats { damage: number; hits: number; debuffs: number; zeniths: number; conjunctions: number; cancels: number }
export interface Party {
  index: number; members: Member[]; target: number;
  constellations: { id: string; cd: number }[]; // index 0 is the main ('' id = none)
  invokeLock: number; swap: number[]; // per front slot, ticks until a back member steps in (0 = none pending)
  behavior: Behavior; aiTimer: number;
  window: { ticksLeft: number; links: Link[]; target: number } | null;
  wiped: boolean; stats: PartyStats;
}
export interface Cast { special: string; ticksLeft: number; total: number; kind: CancelKind | ''; need: number; progress: number; forced: boolean }
export interface Enemy {
  index: number; id: string; name: string; element: Element;
  hp: number; maxHp: number; atk: number; def: number; spd: number;
  gauge: number; pips: number; maxPips: number;
  mode: 'normal' | 'ascendant' | 'eclipsed'; modeGauge: number; modeMax: number; modeTicks: number;
  cast: Cast | null; stagger: number; effects: Effect[]; resist: Record<string, number>;
  phase: number; specialIndex: number; actions: number; fired: number[]; damageByParty: number[]; dead: boolean;
}
/** Growth from outside the battle (UNIT-4): stat multipliers and how many skills are unlocked. */
export interface MemberMods { hp?: number; atk?: number; skills?: number }
export interface PartySetup { members: string[]; main?: string | null; subs?: string[]; behavior?: Partial<Behavior>; mods?: Record<string, MemberMods> }
export interface Setup { encounterId: string; parties: PartySetup[]; seed: number; tuning?: Record<string, number>; scale?: { hp: number; atk: number } }

export type Command =
  | { type: 'useSkill'; slot: number; skill: number; ally?: number }
  | { type: 'fireZenith'; slot: number }
  | { type: 'releaseZenith' }
  | { type: 'setHold'; slot?: number; on: boolean }
  | { type: 'setAutoAttack'; slot: number; on: boolean }
  | { type: 'invoke'; index: number }
  | { type: 'setTarget'; enemy: number }
  | { type: 'setBehavior'; party: number; behavior: Partial<Behavior> }
  | { type: 'cancelQueue'; slot: number };

export interface State {
  tick: number; rng: number[]; tuning: Record<string, number>; setup: Setup;
  kind: 'quest' | 'raid'; limitTicks: number;
  parties: Party[]; enemies: Enemy[];
  controlled: number; takeover: number;
  over: '' | 'victory' | 'defeat'; overReason: string;
  log: [number, number, Command][];
}

export interface GameEvent { type: string; tick: number; [k: string]: unknown }
export interface AdvanceResult { state: State; events: GameEvent[] }
