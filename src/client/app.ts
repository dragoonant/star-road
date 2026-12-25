// App shell: title screen and battle screen. The camp, builder and Stargazing arrive with M4 and M5.
import { content, createBattle, tn } from '../engine/index';
import type { Command, Setup, State } from '../engine/index';
import { BattleScreen } from './battle/screen';
import { el } from './dom';
import { describeSave, readSave, SAVE_KEY, writeSave } from './save';

const DEFAULT_PARTY = ['ishara', 'maelis', 'oren', 'kestrel', 'aurelle', 'vesk'];
const RAID_ALLIES = [['aurelle', 'vesk', 'junia', 'dob'], ['corvane', 'pell', 'hesper', 'tamsin']];

export class App {
  private battle: BattleScreen | null = null;
  private screen = 'title';
  constructor(private root: HTMLElement) { this.showTitle(); }

  private store(): Storage | null { try { return window.localStorage; } catch { return null; } }
  private setupFor(encounterId: string, seed: number): Setup {
    const raid = content.encounters[encounterId]?.kind === 'raid';
    return {
      encounterId, seed,
      parties: raid
        ? [{ members: DEFAULT_PARTY.slice(0, 4), main: 'forge', subs: ['cupbearer', 'archer'] }, { members: RAID_ALLIES[0]!, main: 'shieldbearer' }, { members: RAID_ALLIES[1]!, main: 'archer' }]
        : [{ members: DEFAULT_PARTY, main: 'forge', subs: ['cupbearer', 'archer', 'shieldbearer'] }],
    };
  }

  showTitle(): void {
    this.battle?.dispose(); this.battle = null; this.screen = 'title';
    const page = el('main', 'title');
    page.append(el('h1', '', 'Star-Road'), el('p', 'tag', 'Pilgrims on the road between fallen constellations'));
    const store = this.store();
    const raw = store?.getItem(SAVE_KEY) ?? null;
    if (raw !== null) {
      const r = readSave(raw, content, 1);
      const box = el('section', 'continue');
      if (r.ok) {
        const d = describeSave(r.save, content);
        const b = el('button', 'btn release ready', 'Continue', { 'data-continue': '1' });
        box.append(b, el('p', '', `${d.encounter} · enemy at ${d.bossHpPct}% · saved ${new Date(d.savedAt).toLocaleString()}`));
        b.addEventListener('click', () => this.startBattle(r.save.snapshot));
      } else {
        const b = el('button', 'btn', 'Discard the save', { 'data-discard': '1' });
        box.append(el('p', 'warn', `The saved battle cannot be continued: ${r.reason}.`), b);
        b.addEventListener('click', () => { store?.removeItem(SAVE_KEY); this.showTitle(); });
      }
      page.append(box);
    }
    const list = el('section', 'quests');
    list.append(el('h2', '', 'The Road'));
    for (const e of Object.values(content.encounters)) {
      const b = el('button', 'btn quest', '', { 'data-enc': e.id });
      b.append(el('b', '', e.name), el('span', '', e.kind === 'raid' ? 'Raid · three parties' : e.id === 'practice' ? 'Practice' : 'Quest'));
      b.addEventListener('click', () => this.start(e.id));
      list.append(b);
    }
    page.append(list);
    this.root.replaceChildren(page);
  }

  start(encounterId: string, seed = (Math.random() * 2 ** 31) | 0): void {
    this.startBattle(createBattle(this.setupFor(encounterId, seed)));
  }
  private startBattle(state: State): void {
    this.battle?.dispose();
    const save = (s: State): void => { const st = this.store(); if (st) writeSave(st, s, new Date().toISOString()); };
    this.battle = new BattleScreen(state, { onCheckpoint: save, onOver: save, onQuit: () => this.showTitle() });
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
      title: (): void => this.showTitle(),
      screen: (): string => this.screen,
      focus: (): boolean => this.battle?.focusActive() ?? false,
    };
  }
}
