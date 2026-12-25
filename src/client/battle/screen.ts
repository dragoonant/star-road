// The battle screen (spec section 21): DOM zones around a canvas scene. Every number shown comes from
// the state or query.* (ARCH-4). The DOM is built once per battle and updated in place each frame.
import { advance, content, front, legalCommands, query, tn } from '../../engine/index';
import type { Behavior, Command, Enemy, GameEvent, Member, State } from '../../engine/index';
import { el, setText, setW, toggle } from '../dom';
import { EFFECTS } from './effects';
import { artUrl, ELEMENT_COLOR, Scene } from './scene';
import { isMuted, play, setMuted, unlockAudio } from './sfx';

export interface BattleHost {
  onCheckpoint(state: State): void;
  onOver(state: State): void;
  onQuit(state: State): void;
}
const STATUS_SHORT: Record<string, string> = {
  atkUp: 'ATK+', defUp: 'DEF+', atkDown: 'ATK-', defDown: 'DEF-', haste: 'HST', slow: 'SLW', critUp: 'CRT', doubleUp: 'DBL', tripleUp: 'TRP',
  burn: 'BRN', poison: 'PSN', blind: 'BLD', regen: 'RGN', shield: 'SHD', taunt: 'TNT', stun: 'STN',
};
/** Presentation table: the backdrop of each encounter (anything else: the road, or the sky for raids). */
const BACKDROP: Record<string, string> = { 'quest-tortoise': 'bg/ford', 'quest-ford2': 'bg/ford' };
export const KEY_MAP: [string, string][] = [
  ['1 2 3 4', 'Select a pilgrim'], ['Q W E R', 'Its skills'], ['Z', 'Fire its Zenith now'], ['Space', 'Release held Zeniths'],
  ['H', 'Hold all / hold none'], ['Tab', 'Next target'], ['C', 'Constellations'], ['F', 'Focus on / off'], ['Esc or P', 'Pause'],
];
export const PAD_MAP: [string, string][] = [
  ['LB / RB', 'Select a pilgrim'], ['A X Y', 'Its first three skills'], ['B', 'Close the tray'], ['RT', 'Release held Zeniths'],
  ['LT', 'Hold all / hold none'], ['D-pad left / right', 'Next target'], ['Start', 'Pause'],
];

interface EnemyRefs { root: HTMLButtonElement; hp: HTMLElement; hpText: HTMLElement; pips: HTMLElement; mode: HTMLElement; modeFill: HTMLElement; modeText: HTMLElement; cast: HTMLElement }
interface CardRefs { root: HTMLElement; name: HTMLElement; face: HTMLElement; hp: HTMLElement; hpText: HTMLElement; atb: HTMLElement; zen: HTMLButtonElement; zenFill: HTMLElement; zenText: HTMLElement; fx: HTMLElement; uid: string }

export class BattleScreen {
  readonly root = el('div', 'battle');
  private scene: Scene;
  private sceneZone = el('div', 'z-scene', '', { 'data-zone': 'scene' });
  private canvas = el('canvas');
  private enemyZone = el('div', 'z-enemy', '', { 'data-zone': 'enemy' });
  private raidZone = el('div', 'z-raid', '', { 'data-zone': 'raid' });
  private partyZone = el('div', 'z-party', '', { 'data-zone': 'party' });
  private trayZone = el('div', 'z-tray', '', { 'data-zone': 'tray' });
  private cmdZone = el('div', 'z-cmd', '', { 'data-zone': 'cmd' });
  private overlay = el('div', 'overlay');
  private clock = el('div', 'clock');
  private enemies: EnemyRefs[] = [];
  private cards: CardRefs[] = [];
  private plates: { root: HTMLButtonElement; hp: HTMLElement; text: HTMLElement }[] = [];
  private skillBtns: { root: HTMLButtonElement; name: HTMLElement; sub: HTMLElement }[] = [];
  private trayHint = el('div', 'tray-hint', 'Tap a pilgrim to open their skills. Time slows while you choose.');
  private trayClose = el('button', 'btn small', 'Close', { 'data-act': 'close' });
  private release = el('button', 'btn release', '', { 'data-act': 'release' });
  private holdAll = el('button', 'btn', '', { 'data-act': 'holdAll' });
  private constBtn = el('button', 'btn', 'Constellations', { 'data-act': 'constellations' });
  private pauseBtn = el('button', 'btn small', 'Pause', { 'data-act': 'pause', 'aria-label': 'Pause' });
  private windowNote = el('div', 'window-note');
  private pending: Command[] = [];
  private acc = 0; private last = 0; private raf = 0;
  private selected = -1; private sheet: 'none' | 'constellations' | 'behavior' = 'none'; private sheetParty = 0;
  paused = false; hookPaused = false; focusOn = true;
  private padPrev: boolean[] = [];
  private disposed = false;

  constructor(public state: State, private host: BattleHost) {
    this.sceneZone.append(this.canvas);
    this.root.append(this.enemyZone, this.sceneZone, this.raidZone, this.partyZone, this.trayZone, this.cmdZone, this.overlay);
    this.scene = new Scene(this.canvas);
    this.scene.backdrop = BACKDROP[this.state.setup.encounterId] ?? (this.state.kind === 'raid' ? 'bg/sky' : 'bg/road');
    this.build();
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.canvas.addEventListener('click', (e) => this.onSceneClick(e));
    this.onKey = this.onKey.bind(this);
    window.addEventListener('keydown', this.onKey);
    this.last = performance.now();
    const frame = (now: number): void => {
      if (this.disposed) return;
      const dt = Math.min(0.25, (now - this.last) / 1000); this.last = now;
      this.pollPad();
      if (!this.paused && !this.hookPaused && !this.state.over) {
        this.acc += dt * 1000 * (this.focusActive() ? tn(this.state, 'time.focusSlowFactor') : 1); // TIME-2
        const tick = tn(this.state, 'time.tickMs');
        const n = Math.floor(this.acc / tick);
        if (n > 0) { this.acc -= n * tick; this.step(n); }
      }
      this.render(dt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }
  dispose(): void { this.disposed = true; cancelAnimationFrame(this.raf); window.removeEventListener('keydown', this.onKey); this.root.remove(); }

  focusActive(): boolean { return this.focusOn && (this.selected >= 0 || this.sheet !== 'none') && tn(this.state, 'time.focusSlowFactor') < 1; }
  command(c: Command): void { this.pending.push(c); }

  /** Advance the sim by n ticks, feeding effects and sounds (also the test hook's path, ARCH-9). */
  step(n: number): void {
    const all: GameEvent[] = [];
    let checkpoint = false;
    for (let i = 0; i < n && !this.state.over; i++) {
      const r = advance(this.state, this.pending);
      this.pending = [];
      this.state = r.state;
      for (const e of r.events) { all.push(e); if (e['checkpoint'] === true) checkpoint = true; }
    }
    this.scene.handle(this.state, all);
    const sounds = new Set<string>();
    for (const e of all) {
      const mine = e['party'] === undefined || e['party'] === this.state.controlled;
      const sound = EFFECTS[e.type]?.sound ?? 'none';
      if (sound !== 'none' && (mine || e.type === 'conjunction' || e.type === 'zenith')) sounds.add(sound);
    }
    sounds.forEach(play);
    const p = this.state.parties[this.state.controlled]!;
    if (this.selected >= 0 && !front(p).some((m) => m.slot === this.selected)) this.selected = -1;
    if (checkpoint && !this.state.over) this.host.onCheckpoint(this.state);
    if (this.state.over) { this.selected = -1; this.sheet = 'none'; this.host.onOver(this.state); this.showResult(); }
  }

  // ---------- build ----------
  private build(): void {
    const s = this.state;
    this.enemyZone.append(this.clock);
    this.buildRest();
    for (const e of s.enemies) this.addEnemyPlate(e);
  }
  private addEnemyPlate(e: Enemy): void {
    {
      const root = el('button', 'enemy-plate', '', { 'data-enemy': String(e.index) });
      const head = el('div', 'row');
      const dot = el('span', 'dot'); dot.style.background = ELEMENT_COLOR[e.element];
      head.append(dot, el('span', 'ename', e.name));
      const pips = el('span', 'pips');
      head.append(pips);
      const bar = el('div', 'bar hp'); const hp = el('i'); bar.append(hp); const hpText = el('span', 'bartext'); bar.append(hpText);
      const mode = el('div', 'bar mode'); const modeFill = el('i'); const modeText = el('span', 'bartext'); mode.append(modeFill, modeText);
      if (!e.modeMax) mode.hidden = true;
      const cast = el('div', 'cast');
      root.append(head, bar, mode, cast);
      this.enemyZone.append(root);
      this.enemies.push({ root, hp, hpText, pips, mode, modeFill, modeText, cast });
    }
  }
  private buildRest(): void {
    const s = this.state;
    for (let slot = 0; slot < tn(s, 'party.frontline'); slot++) {
      const root = el('div', 'card', '', { 'data-slot': String(slot), role: 'button', tabindex: '0' });
      const name = el('div', 'cname'); const face = el('div', 'face');
      const hpBar = el('div', 'bar hp'); const hp = el('i'); const hpText = el('span', 'bartext'); hpBar.append(hp, hpText);
      const atbBar = el('div', 'bar atb'); const atb = el('i'); atbBar.append(atb);
      const zen = el('button', 'zen', '', { 'data-hold': String(slot), 'aria-label': 'Toggle hold' });
      const zenFill = el('i'); const zenText = el('span', 'bartext'); zen.append(zenFill, zenText);
      const fx = el('div', 'fx');
      root.append(face, name, hpBar, atbBar, zen, fx);
      this.partyZone.append(root);
      this.cards.push({ root, name, face, hp, hpText, atb, zen, zenFill, zenText, fx, uid: '' });
    }
    for (let i = 0; i < 4; i++) {
      const root = el('button', 'btn skill', '', { 'data-skill': String(i) });
      const name = el('b'); const sub = el('span'); root.append(name, sub);
      this.skillBtns.push({ root, name, sub });
    }
    this.trayZone.append(this.trayHint, ...this.skillBtns.map((b) => b.root), this.trayClose);
    this.cmdZone.append(this.release, this.holdAll, this.constBtn, this.pauseBtn, this.windowNote);
    s.parties.forEach((q) => {
      const root = el('button', 'plate', '', { 'data-plate': String(q.index) });
      const bar = el('div', 'bar hp'); const hp = el('i'); bar.append(hp);
      const text = el('span', 'ptext');
      root.append(text, bar);
      this.raidZone.append(root);
      this.plates.push({ root, hp, text });
    });
    if (s.parties.length < 2) this.raidZone.hidden = true;
  }

  // ---------- per-frame update ----------
  private render(dt: number): void {
    const s = this.state;
    const p = s.parties[s.controlled]!;
    const legal = new Set(legalCommands(s, s.controlled).map((c) => JSON.stringify(c)));
    const can = (c: Command): boolean => legal.has(JSON.stringify(c));
    while (this.enemies.length < s.enemies.length) this.addEnemyPlate(s.enemies[this.enemies.length]!); // ENM-4: summoned enemies
    setText(this.clock, `${Math.ceil(query.timeLeftSec(s))}s`);
    s.enemies.forEach((e, i) => {
      const r = this.enemies[i]!;
      toggle(r.root, 'dead', e.dead); toggle(r.root, 'target', p.target === e.index && !e.dead);
      setW(r.hp, e.hp / e.maxHp); setText(r.hpText, `${Math.ceil((100 * e.hp) / e.maxHp)}%`);
      setText(r.pips, '●'.repeat(e.pips) + '○'.repeat(Math.max(0, e.maxPips - e.pips)));
      if (e.modeMax) {
        const m = query.mode(s, e);
        setW(r.modeFill, m.mode === 'eclipsed' ? m.secondsLeft / tn(s, 'mode.eclipsed.durationSec') : m.fraction);
        setText(r.modeText, m.mode === 'normal' ? 'Normal' : m.mode === 'ascendant' ? 'Ascendant' : `Eclipsed ${Math.ceil(m.secondsLeft)}s`);
        r.mode.dataset['mode'] = m.mode;
      }
      const cast = e.dead ? null : query.cast(s, content, e);
      toggle(r.cast, 'on', !!cast);
      setText(r.cast, cast ? `${cast.name} ${cast.secondsLeft.toFixed(1)}s${cast.cancelKind ? ` · ${cast.progress}/${cast.need} ${cast.cancelKind} to cancel` : ''}` : e.dead ? 'Down' : '');
    });
    const members = front(p);
    this.cards.forEach((r, slot) => {
      const m = members.find((x) => x.slot === slot);
      toggle(r.root, 'empty', !m); toggle(r.root, 'selected', slot === this.selected);
      if (!m) { setText(r.name, '—'); setW(r.hp, 0); setText(r.hpText, ''); setW(r.atb, 0); setW(r.zenFill, 0); setText(r.zenText, ''); setText(r.fx, ''); return; }
      if (r.uid !== m.uid) { r.uid = m.uid; r.root.style.setProperty('--el', ELEMENT_COLOR[m.element]); r.face.style.backgroundImage = `url(${artUrl('sprites/' + m.uid)})`; }
      setText(r.name, m.name.split(' ')[0]!);
      setW(r.hp, m.hp / m.maxHp); setText(r.hpText, String(m.hp)); toggle(r.root, 'low', m.hp / m.maxHp <= 0.3);
      setW(r.atb, m.gauge / tn(s, 'atb.gaugeMax'));
      const full = m.bar >= tn(s, 'zenith.barMax');
      setW(r.zenFill, m.bar / tn(s, 'zenith.barMax')); setText(r.zenText, m.hold ? (full ? 'HELD' : `${m.bar}% hold`) : `${m.bar}%`);
      toggle(r.zen, 'hold', m.hold); toggle(r.zen, 'full', full);
      setText(r.fx, m.effects.filter((e) => !e.permanent).slice(0, 4).map((e) => STATUS_SHORT[e.kind] ?? e.kind).join(' '));
    });
    // tray
    const sel = members.find((m) => m.slot === this.selected);
    const showSkills = this.sheet === 'none' && !!sel;
    this.trayHint.hidden = showSkills || this.sheet !== 'none';
    this.trayClose.hidden = !showSkills && this.sheet !== 'constellations';
    this.skillBtns.forEach((b, i) => {
      b.root.hidden = !showSkills;
      if (!showSkills || !sel) return;
      const d = content.units[sel.uid]!.skills[i];
      if (!d || i >= sel.cds.length) { b.root.hidden = true; return; } // SKL-6: locked skills are not shown
      const cd = query.cooldownSec(s, sel, i);
      setText(b.name, d.name);
      setText(b.sub, sel.queued === i ? 'queued' : cd > 0 ? `${Math.ceil(cd)}s` : d.kind === 'strike' ? 'strike' : 'ready');
      b.root.disabled = !can({ type: 'useSkill', slot: sel.slot, skill: i });
      toggle(b.root, 'strike', d.kind === 'strike'); toggle(b.root, 'queued', sel.queued === i);
    });
    this.renderSheet(can);
    // command bar
    const held = query.heldCount(s, s.controlled);
    setText(this.release, held > 0 ? `Release ${held}` : 'Release');
    this.release.disabled = !can({ type: 'releaseZenith' });
    toggle(this.release, 'ready', held > 0);
    const allHold = members.length > 0 && members.every((m) => m.hold);
    setText(this.holdAll, allHold ? 'Hold none' : 'Hold all');
    this.constBtn.hidden = !p.constellations.some((k) => k.id);
    const win = query.window(s, s.controlled);
    setText(this.windowNote, win ? `Conjunction: ${win.links} link${win.links === 1 ? '' : 's'}, ${win.secondsLeft.toFixed(1)}s` : '');
    toggle(this.windowNote, 'on', !!win);
    // raid plates (HUD-6)
    this.plates.forEach((pl, i) => {
      const q = s.parties[i]!;
      const fm = front(q); const hp = fm.reduce((a, m) => a + m.hp, 0), max = fm.reduce((a, m) => a + m.maxHp, 0);
      setW(pl.hp, max ? hp / max : 0);
      setText(pl.text, `${i === s.controlled ? 'You' : `Party ${i + 1}`} · ${q.wiped ? 'fallen' : `${query.heldCount(s, i)} held · ${i === s.controlled ? 'led' : q.behavior.zenith}`}`);
      toggle(pl.root, 'you', i === s.controlled); toggle(pl.root, 'wiped', q.wiped);
    });
    this.scene.resize();
    this.scene.draw(s, dt, this.focusActive(), this.selected);
  }

  private sheetEl: HTMLElement | null = null; private sheetKey = '';
  private renderSheet(can: (c: Command) => boolean): void {
    const s = this.state, p = s.parties[s.controlled]!;
    const key = this.sheet === 'none' ? '' : this.sheet === 'constellations' ? 'c' : `b${this.sheetParty}:${JSON.stringify(s.parties[this.sheetParty]?.behavior)}`;
    if (key !== this.sheetKey) {
      const wasBehavior = this.sheetKey.startsWith('b');
      this.sheetKey = key; this.sheetEl?.remove(); this.sheetEl = null;
      if (wasBehavior && !this.paused && !s.over) { this.overlay.replaceChildren(); toggle(this.overlay, 'on', false); }
      if (this.sheet === 'constellations') {
        const box = el('div', 'sheet');
        p.constellations.forEach((k, i) => { if (k.id) box.append(el('button', 'btn const', '', { 'data-invoke': String(i) })); });
        this.sheetEl = box; this.trayZone.prepend(box);
      } else if (this.sheet === 'behavior') {
        const q = s.parties[this.sheetParty]!; const b = q.behavior;
        const box = el('div', 'panel sheet behavior');
        box.append(el('h2', '', `Party ${this.sheetParty + 1} orders`));
        const opt = (label: string, patch: Partial<Behavior>, on: boolean): void => { const x = el('button', `btn small${on ? ' on' : ''}`, label, { 'data-behavior': JSON.stringify(patch) }); box.append(x); };
        opt('Zenith: chain', { zenith: 'chain' }, b.zenith === 'chain'); opt('Zenith: at once', { zenith: 'asap' }, b.zenith === 'asap'); opt('Zenith: on Eclipsed', { zenith: 'onEclipsed' }, b.zenith === 'onEclipsed');
        opt('Skills: freely', { skills: 'onCooldown' }, b.skills === 'onCooldown'); opt('Skills: save', { skills: 'saveForEclipsed' }, b.skills === 'saveForEclipsed');
        opt(b.heal ? 'Heals: on' : 'Heals: off', { heal: !b.heal }, b.heal); opt(b.cancel ? 'Cancels: on' : 'Cancels: off', { cancel: !b.cancel }, b.cancel);
        opt('Target: yours', { target: 'followPlayer' }, b.target === 'followPlayer'); opt('Target: weakest', { target: 'lowestHp' }, b.target === 'lowestHp');
        box.append(el('button', 'btn release ready', 'Done', { 'data-act': 'close' }));
        this.sheetEl = box; this.overlay.replaceChildren(box); toggle(this.overlay, 'on', true);
      }
    }
    if (this.sheet === 'constellations' && this.sheetEl) {
      const sec = tn(s, 'time.tickMs') / 1000;
      this.sheetEl.querySelectorAll<HTMLButtonElement>('[data-invoke]').forEach((b) => {
        const i = Number(b.dataset['invoke']); const k = p.constellations[i]!;
        const wait = Math.max(k.cd, i > 0 || true ? p.invokeLock : 0) * sec;
        setText(b, `${content.constellations[k.id]?.name ?? k.id}${wait > 0 ? ` ${Math.ceil(wait)}s` : ''}`);
        b.disabled = !can({ type: 'invoke', index: i });
      });
    }
  }

  // ---------- input ----------
  private member(slot: number): Member | undefined { return front(this.state.parties[this.state.controlled]!).find((m) => m.slot === slot); }
  select(slot: number): void { if (this.member(slot)) { this.selected = this.selected === slot && this.sheet === 'none' ? -1 : slot; this.sheet = 'none'; play('tick'); } }
  private closeTray(): void { this.selected = -1; this.sheet = 'none'; }
  private toggleHoldAll(): void { const m = front(this.state.parties[this.state.controlled]!); this.command({ type: 'setHold', on: !(m.length > 0 && m.every((x) => x.hold)) }); }
  private nextTarget(dir = 1): void {
    const s = this.state, alive = s.enemies.filter((e) => !e.dead).map((e) => e.index); if (alive.length < 2) return;
    const cur = alive.indexOf(s.parties[s.controlled]!.target);
    this.command({ type: 'setTarget', enemy: alive[(cur + dir + alive.length) % alive.length]! });
  }
  /** Test hook only: ends the battle now, as the sim would report it. */
  forceEnd(result: 'victory' | 'defeat'): void { if (this.state.over) return; this.state = { ...this.state, over: result, overReason: result === 'victory' ? 'Every enemy has fallen' : 'Every party has fallen' }; this.selected = -1; this.sheet = 'none'; this.host.onOver(this.state); this.showResult(); }
  private useSkill(i: number): void { if (this.selected >= 0) this.command({ type: 'useSkill', slot: this.selected, skill: i }); }
  setPaused(on: boolean): void { if (this.state.over) return; this.sheet = 'none'; this.sheetKey = ''; this.sheetEl?.remove(); this.sheetEl = null; this.paused = on; if (on) this.showPause(); else this.overlay.replaceChildren(); toggle(this.overlay, 'on', on); }

  private onClick(ev: MouseEvent): void {
    unlockAudio();
    const t = ev.target as HTMLElement;
    const hold = t.closest<HTMLElement>('[data-hold]');
    if (hold) { const m = this.member(Number(hold.dataset['hold'])); if (m) this.command({ type: 'setHold', slot: m.slot, on: !m.hold }); return; }
    const card = t.closest<HTMLElement>('[data-slot]'); if (card) { this.select(Number(card.dataset['slot'])); return; }
    const skill = t.closest<HTMLElement>('[data-skill]'); if (skill) { this.useSkill(Number(skill.dataset['skill'])); return; }
    const enemy = t.closest<HTMLElement>('[data-enemy]'); if (enemy) { this.command({ type: 'setTarget', enemy: Number(enemy.dataset['enemy']) }); return; }
    const inv = t.closest<HTMLElement>('[data-invoke]'); if (inv) { this.command({ type: 'invoke', index: Number(inv.dataset['invoke']) }); return; }
    const beh = t.closest<HTMLElement>('[data-behavior]'); if (beh) { this.command({ type: 'setBehavior', party: this.sheetParty, behavior: JSON.parse(beh.dataset['behavior']!) as Partial<Behavior> }); return; }
    const plate = t.closest<HTMLElement>('[data-plate]');
    if (plate) { const i = Number(plate.dataset['plate']); if (i !== this.state.controlled && !this.state.parties[i]!.wiped) { this.sheetParty = i; this.sheet = this.sheet === 'behavior' ? 'none' : 'behavior'; this.selected = -1; } return; }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset['act'];
    if (act === 'release') this.command({ type: 'releaseZenith' });
    else if (act === 'holdAll') this.toggleHoldAll();
    else if (act === 'constellations') { this.sheet = this.sheet === 'constellations' ? 'none' : 'constellations'; this.selected = -1; }
    else if (act === 'close') this.closeTray();
    else if (act === 'pause') this.setPaused(true);
    else if (act === 'resume') this.setPaused(false);
    else if (act === 'mute') { setMuted(!isMuted()); this.showPause(); }
    else if (act === 'focus') { this.focusOn = !this.focusOn; this.showPause(); }
    else if (act === 'quit') this.host.onQuit(this.state);
  }
  private onSceneClick(ev: MouseEvent): void {
    unlockAudio();
    const r = this.canvas.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    const hit = this.state.enemies.filter((e) => !e.dead).find((e) => { const q = this.scene.enemyRects[e.index]; return !!q && x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h; });
    if (hit) this.command({ type: 'setTarget', enemy: hit.index });
  }
  private onKey(ev: KeyboardEvent): void {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || this.state.over) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    unlockAudio();
    if (k === 'Escape' || k === 'p') { this.setPaused(!this.paused); ev.preventDefault(); return; }
    if (this.paused) return;
    if (k >= '1' && k <= '4') this.select(Number(k) - 1);
    else if (k === 'q' || k === 'w' || k === 'e' || k === 'r') this.useSkill('qwer'.indexOf(k));
    else if (k === 'z') { if (this.selected >= 0) this.command({ type: 'fireZenith', slot: this.selected }); }
    else if (k === ' ') this.command({ type: 'releaseZenith' });
    else if (k === 'h') this.toggleHoldAll();
    else if (k === 'Tab') this.nextTarget(ev.shiftKey ? -1 : 1);
    else if (k === 'c') { this.sheet = this.sheet === 'constellations' ? 'none' : 'constellations'; this.selected = -1; }
    else if (k === 'f') this.focusOn = !this.focusOn;
    else return;
    ev.preventDefault();
  }
  private pollPad(): void {
    const pad = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((g) => g) : null;
    if (!pad) return;
    const now = pad.buttons.map((b) => b.pressed);
    const hit = (i: number): boolean => !!now[i] && !this.padPrev[i];
    if (hit(9)) this.setPaused(!this.paused);
    if (!this.paused && !this.state.over) {
      const slots = front(this.state.parties[this.state.controlled]!).map((m) => m.slot);
      const move = (d: number): void => { if (slots.length) { const i = slots.indexOf(this.selected); this.selected = slots[(i + d + slots.length) % slots.length]!; this.sheet = 'none'; } };
      if (hit(4)) move(-1); if (hit(5)) move(1);
      if (hit(0)) this.useSkill(0); if (hit(2)) this.useSkill(1); if (hit(3)) this.useSkill(2);
      if (hit(1)) this.closeTray();
      if (hit(7)) this.command({ type: 'releaseZenith' }); if (hit(6)) this.toggleHoldAll();
      if (hit(14)) this.nextTarget(-1); if (hit(15)) this.nextTarget(1);
    }
    this.padPrev = now;
  }

  // ---------- overlays ----------
  private showPause(): void {
    const box = el('div', 'panel');
    box.append(el('h2', '', 'Paused'));
    const table = (title: string, rows: [string, string][]): HTMLElement => { const t = el('div', 'keys'); t.append(el('h3', '', title)); rows.forEach(([k, v]) => { const r = el('div', 'keyrow'); r.append(el('kbd', '', k), el('span', '', v)); t.append(r); }); return t; };
    const maps = el('div', 'maps'); maps.append(table('Keyboard', KEY_MAP), table('Gamepad', PAD_MAP));
    const row = el('div', 'panel-actions');
    row.append(el('button', 'btn release ready', 'Resume', { 'data-act': 'resume' }), el('button', 'btn', isMuted() ? 'Sound: off' : 'Sound: on', { 'data-act': 'mute' }), el('button', 'btn', this.focusOn ? 'Focus: on' : 'Focus: off', { 'data-act': 'focus' }), el('button', 'btn', 'Leave battle', { 'data-act': 'quit' }));
    box.append(maps, row);
    this.overlay.replaceChildren(box);
  }
  private showResult(): void {
    const s = this.state, p = s.parties[s.controlled]!;
    const box = el('div', 'panel result');
    box.append(el('h2', s.over === 'victory' ? 'win' : 'loss', s.over === 'victory' ? 'The road is clear' : 'The lamps go out'));
    box.append(el('p', '', `${s.overReason}. ${query.elapsedSec(s).toFixed(0)} seconds.`));
    const stats = el('div', 'keys');
    ([['Damage', p.stats.damage], ['Zeniths', p.stats.zeniths], ['Conjunctions', p.stats.conjunctions], ['Specials cancelled', p.stats.cancels]] as [string, number][]).forEach(([k, v]) => { const r = el('div', 'keyrow'); r.append(el('span', '', k), el('b', '', String(v))); stats.append(r); });
    const row = el('div', 'panel-actions'); row.append(el('button', 'btn release ready', 'Continue', { 'data-act': 'quit' }));
    box.append(stats, row);
    this.overlay.replaceChildren(box); toggle(this.overlay, 'on', true);
  }
}
