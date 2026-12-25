// App shell: the camp (hub and collection screens) and the battle screen.
import { content, createBattle, tn } from '../engine/index';
import type { Command, Setup, State } from '../engine/index';
import * as M from '../meta/index';
import type { Gains, Profile } from '../meta/index';
import { BattleScreen } from './battle/screen';
import { Camp } from './camp';
import type { CampView } from './camp';
import { describeSave, readSave, SAVE_KEY, writeSave } from './save';

export const PROFILE_KEY = 'starroad-profile';
const NODE_KEY = 'starroad-node';
const C = M.metaContent;
// Fixed line-ups for battles started through the test hook, outside the Road.
const DEFAULT_PARTY = ['ishara', 'maelis', 'oren', 'kestrel', 'aurelle', 'vesk'];
const RAID_ALLIES = [['aurelle', 'vesk', 'junia', 'dob'], ['corvane', 'pell', 'hesper', 'tamsin']];

export class App {
  private battle: BattleScreen | null = null;
  private camp: Camp | null = null;
  private screen = 'camp';
  private profile: Profile;
  private profileNote = '';
  private node = '';
  private pending: { gains: Gains; node: string } | null = null;

  constructor(private root: HTMLElement) {
    const raw = this.store()?.getItem(PROFILE_KEY) ?? null;
    const r = M.readProfile(raw, C);
    if (r.ok) this.profile = r.profile;
    else { this.profile = M.newProfile(C, (Math.random() * 2 ** 31) | 0); if (raw !== null) this.profileNote = r.reason; this.commit(this.profile); } // PRF-3: refused, never repaired
    this.showCamp();
  }

  private store(): Storage | null { try { return window.localStorage; } catch { return null; } }
  private commit(p: Profile): void { this.profile = p; try { this.store()?.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* storage full or blocked: the journey continues unsaved */ } }
  private hookSetup(encounterId: string, seed: number): Setup {
    const raid = content.encounters[encounterId]?.kind === 'raid';
    return {
      encounterId, seed,
      parties: raid
        ? [{ members: DEFAULT_PARTY.slice(0, 4), main: 'forge', subs: ['cupbearer', 'archer'] }, { members: RAID_ALLIES[0]!, main: 'shieldbearer' }, { members: RAID_ALLIES[1]!, main: 'archer' }]
        : [{ members: DEFAULT_PARTY, main: 'forge', subs: ['cupbearer', 'archer', 'shieldbearer'] }],
    };
  }

  showCamp(view: CampView = 'camp'): void {
    this.battle?.dispose(); this.battle = null; this.screen = 'camp';
    this.camp = new Camp({
      profile: () => this.profile,
      commit: (p) => this.commit(p),
      startNode: (id) => this.startNode(id),
      saved: () => {
        const store = this.store(); const raw = store?.getItem(SAVE_KEY) ?? null;
        if (raw === null) return null;
        const r = readSave(raw, content, 1);
        if (!r.ok) return { ok: false, reason: r.reason, discard: () => { store?.removeItem(SAVE_KEY); store?.removeItem(NODE_KEY); } };
        const d = describeSave(r.save, content);
        return { ok: true, text: `${d.encounter} · enemy at ${d.bossHpPct}% · saved ${new Date(d.savedAt).toLocaleString()}`, resume: () => { this.node = store?.getItem(NODE_KEY) ?? ''; this.startBattle(r.save.snapshot); } };
      },
    });
    this.root.replaceChildren(this.camp.root);
    if (view !== 'camp') this.camp.show(view);
    if (this.pending) { this.camp.showGains(this.pending.gains, this.pending.node); this.pending = null; }
  }

  private startNode(nodeId: string, seed = (Math.random() * 2 ** 31) | 0): boolean {
    const r = M.buildSetup(C, this.profile, nodeId, seed);
    if (!r.ok) return false;
    this.node = nodeId;
    try { this.store()?.setItem(NODE_KEY, nodeId); } catch { /* see commit */ }
    this.startBattle(createBattle(r.setup));
    return true;
  }
  start(encounterId: string, seed = (Math.random() * 2 ** 31) | 0): void { this.node = ''; this.store()?.removeItem(NODE_KEY); this.startBattle(createBattle(this.hookSetup(encounterId, seed))); }
  private startBattle(state: State): void {
    this.battle?.dispose(); this.camp = null;
    const save = (s: State): void => { const st = this.store(); if (st) writeSave(st, s, new Date().toISOString()); };
    const over = (s: State): void => { // ECO-1: rewards are paid the moment the battle ends
      save(s);
      if (!this.node || this.pending) return;
      const r = M.finishBattle(C, this.profile, this.node, s);
      if (r.ok) { this.commit(r.profile); this.pending = { gains: r.gains, node: M.findNode(C, this.node)?.name ?? '' }; }
      this.store()?.removeItem(NODE_KEY); this.node = '';
    };
    this.battle = new BattleScreen(state, { onCheckpoint: save, onOver: over, onQuit: () => this.showCamp() });
    this.screen = 'battle';
    this.root.replaceChildren(this.battle.root);
    if (state.tick === 0) save(state); // SAV-2: saved when it starts
  }

  /** Deterministic test hook (ARCH-9). */
  hook(): Record<string, unknown> {
    return {
      advance: (sec: number): void => { const b = this.battle; if (b) b.step(Math.round((sec * 1000) / tn(b.state, 'time.tickMs'))); },
      state: (): State | null => this.battle?.state ?? null,
      command: (c: Command): void => this.battle?.command(c),
      pause: (on: boolean): void => { if (this.battle) this.battle.hookPaused = on; },
      start: (encounterId: string, seed = 1): void => { this.start(encounterId, seed); if (this.battle) this.battle.hookPaused = true; },
      startNode: (nodeId: string, seed = 1): boolean => { const ok = this.startNode(nodeId, seed); if (this.battle) this.battle.hookPaused = true; return ok; },
      end: (result: 'victory' | 'defeat'): void => this.battle?.forceEnd(result),
      title: (): void => this.showCamp(),
      camp: (view: CampView = 'camp'): void => this.showCamp(view),
      screen: (): string => this.screen,
      view: (): string => this.camp?.current() ?? '',
      focus: (): boolean => this.battle?.focusActive() ?? false,
      profile: (): Profile => this.profile,
      setProfile: (p: Profile): void => { this.commit(p); this.showCamp(this.camp?.current() ?? 'camp'); },
      newProfile: (seed = 1): void => { this.commit(M.newProfile(C, seed)); this.showCamp(); },
      profileNote: (): string => this.profileNote,
    };
  }
}
