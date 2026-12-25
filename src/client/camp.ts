// The camp and its screens (spec 20-collection, section 10). Every number shown comes from src/meta (ARCH-4).
import { content } from '../engine/index';
import * as M from '../meta/index';
import type { DrawResult, Gains, NodeView, Profile } from '../meta/index';
import { artUrl, ELEMENT_COLOR } from './battle/scene';
import { el } from './dom';

export type CampView = 'camp' | 'road' | 'board' | 'sky' | 'gaze' | 'party' | 'reliquary' | 'pilgrims';
export interface CampHost {
  profile(): Profile;
  commit(p: Profile): void;
  startNode(nodeId: string): void;
  /** A saved battle that can be continued, or why it cannot. */
  saved(): { ok: true; text: string; resume(): void } | { ok: false; reason: string; discard(): void } | null;
}
const C = M.metaContent;
const TITLES: Record<CampView, string> = { camp: 'The Camp', road: 'The Road', board: 'The Board', sky: 'The Sky', gaze: 'Stargazing', party: 'Parties', reliquary: 'The Reliquary', pilgrims: 'Pilgrims' };
const short = (name: string): string => { const w = name.split(' '); return (w[0] === 'Old' || w[0] === 'Sister' ? w[1] : w[0]) ?? name; };
const num = (n: number): string => n.toLocaleString('en-US');
const thumb = (id: string, cls = 'thumb'): HTMLElement => { const t = el('span', cls); t.style.backgroundImage = `url(${artUrl('sprites/' + id)})`; return t; };
const portrait = (id: string, cls = 'portrait'): HTMLElement => { const t = el('span', cls); t.style.backgroundImage = `url(${artUrl('portraits/' + id)})`; return t; };
const icon = (id: string, element: string, cls = 'icon'): HTMLElement => { const t = el('span', cls); t.style.setProperty('--el', ELEMENT_COLOR[element as keyof typeof ELEMENT_COLOR] ?? '#fff'); t.style.backgroundImage = `url(${artUrl('items/' + id)})`; return t; };
export const gem = (element: string, shape = 'gem'): HTMLElement => { const g = el('span', shape); g.style.setProperty('--el', ELEMENT_COLOR[element as keyof typeof ELEMENT_COLOR] ?? '#fff'); return g; };

export class Camp {
  readonly root = el('main', 'camp');
  private view: CampView = 'camp';
  private note = '';
  private party = 0;
  private slot = 0;
  private pilgrim = '';
  private banner = C.road.banners[0]!.id;
  private results: DrawResult[] | null = null;
  private gains: { gains: Gains; node: string } | null = null;

  constructor(private host: CampHost) { this.root.addEventListener('click', (e) => this.onClick(e)); this.render(); }
  show(view: CampView): void { this.view = view; this.note = ''; this.results = null; this.render(); }
  current(): CampView { return this.view; }
  showGains(gains: Gains, node: string): void { this.gains = { gains, node }; this.view = 'camp'; this.render(); }

  private apply(r: M.Res<object>): boolean {
    if (!r.ok) { this.note = r.reason.charAt(0).toUpperCase() + r.reason.slice(1) + '.'; return false; }
    this.note = ''; this.host.commit(r.profile); return true;
  }
  private onClick(ev: MouseEvent): void {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (!b || (b as HTMLButtonElement).disabled) return;
    const [act, arg = ''] = (b.dataset['do'] ?? '').split(':');
    const p = this.host.profile();
    if (act === 'go') { this.show(arg as CampView); return; }
    if (act === 'close') { this.results = null; this.gains = null; }
    else if (act === 'node') { this.host.startNode(arg); return; }
    else if (act === 'banner') this.banner = arg;
    else if (act === 'draw') { const r = M.draw(C, p, this.banner, arg === '10' ? 10 : 1); if (this.apply(r) && r.ok) this.results = r.results; }
    else if (act === 'claim') { const r = M.claimGuidingStar(C, p, this.banner, arg); if (this.apply(r) && r.ok) this.results = [r.result]; }
    else if (act === 'ptab') this.party = Number(arg);
    else if (act === 'member') {
      const q = p.parties[this.party]!;
      const members = q.members.includes(arg) ? q.members.filter((u) => u !== arg) : [...q.members, arg];
      this.apply(M.setParty(C, p, this.party, { ...q, members }));
    } else if (act === 'const') {
      const q = p.parties[this.party]!; const list = [q.main, ...q.subs].filter((x) => x !== '');
      const next = list.includes(arg) ? list.filter((x) => x !== arg) : [...list, arg];
      this.apply(M.setParty(C, p, this.party, { ...q, main: next[0] ?? '', subs: next.slice(1) }));
    } else if (act === 'autofill') { this.host.commit(M.autoFill(C, p)); this.note = 'Parties filled with your strongest pilgrims.'; }
    else if (act === 'slot') this.slot = Number(arg);
    else if (act === 'equip') this.apply(M.equip(C, p, this.slot, Number(arg)));
    else if (act === 'unequip') this.apply(M.equip(C, p, this.slot, null));
    else if (act === 'wlevel') this.apply(M.levelWeapon(C, p, Number(arg)));
    else if (act === 'wmerge') { const f = M.mergeable(p, Number(arg))[0]; if (f) this.apply(M.mergeWeapon(C, p, Number(arg), f.uid)); }
    else if (act === 'autoequip') { this.host.commit(M.autoEquip(C, p)); this.note = 'Your strongest weapons are equipped.'; }
    else if (act === 'pilgrim') this.pilgrim = this.pilgrim === arg ? '' : arg;
    else if (act === 'uncap') this.apply(M.uncapPilgrim(C, p, arg));
    else if (act === 'resume') { const s = this.host.saved(); if (s?.ok) s.resume(); return; }
    else if (act === 'discard') { const s = this.host.saved(); if (s && !s.ok) s.discard(); }
    this.render();
  }

  render(): void {
    const p = this.host.profile();
    const head = el('header', 'camp-head');
    if (this.view !== 'camp') head.append(el('button', 'btn back', 'Camp', { 'data-do': 'go:camp', 'aria-label': 'Back to the camp' }));
    head.append(el('h1', '', TITLES[this.view]));
    const purse = el('div', 'purse');
    const coin = (cls: string, label: string, v: number): HTMLElement => { const c = el('span', `coin ${cls}`, '', { title: label, 'data-coin': cls }); c.append(el('i'), el('b', '', num(v))); return c; };
    purse.append(coin('dust', 'Stardust', p.stardust), coin('glass', 'Star-glass', p.glass), coin('league', 'Leagues walked', p.leagues));
    head.append(purse);
    const body = el('div', 'camp-body', '', { 'data-view': this.view });
    if (this.note) body.append(el('p', 'note', this.note));
    ({ camp: () => this.hub(body, p), road: () => this.nodes(body, p, 'road'), board: () => this.nodes(body, p, 'board'), sky: () => this.nodes(body, p, 'sky'), gaze: () => this.gaze(body, p), party: () => this.parties(body, p), reliquary: () => this.reliquary(body, p), pilgrims: () => this.pilgrims(body, p) })[this.view]();
    const kids: HTMLElement[] = [head, body];
    if (this.results) kids.push(this.resultsPanel(this.results));
    else if (this.gains) kids.push(this.gainsPanel(this.gains.gains, this.gains.node));
    this.root.replaceChildren(...kids);
  }

  // ---------- the hub (UIX-1) ----------
  private hub(body: HTMLElement, p: Profile): void {
    const hero = el('section', 'hero'); hero.style.backgroundImage = `linear-gradient(180deg, rgba(8,10,30,0) 40%, rgba(8,10,30,0.85) 100%), url(${artUrl('bg/road')})`;
    const line = el('div', 'hero-line'); p.parties[0]!.members.slice(0, 6).forEach((u) => line.append(thumb(u, 'hero-sprite')));
    hero.append(line, el('p', 'tag', 'Pilgrims on the road between fallen constellations'));
    body.append(hero);
    const saved = this.host.saved();
    if (saved) {
      const box = el('section', 'continue');
      if (saved.ok) box.append(el('button', 'btn release ready', 'Continue the battle', { 'data-do': 'resume', 'data-continue': '1' }), el('p', '', saved.text));
      else box.append(el('p', 'warn', `The saved battle cannot be continued: ${saved.reason}.`), el('button', 'btn', 'Discard the save', { 'data-do': 'discard', 'data-discard': '1' }));
      body.append(box);
    }
    const all = M.nodes(C, p);
    const count = (g: NodeView['group']): NodeView[] => all.filter((n) => n.group === g);
    const road = count('road'), cleared = road.filter((n) => n.clears > 0).length;
    const open = (g: NodeView['group']): string => { const n = count(g).filter((x) => x.open).length; return n ? `${n} open` : `Opens further down the road`; };
    const tiles = el('nav', 'tiles');
    const tile = (view: CampView, sub: string, glyph: string): void => { const t = el('button', `btn tile t-${view}`, '', { 'data-do': `go:${view}` }); t.append(el('span', 'glyph', glyph), el('b', '', TITLES[view]), el('span', 'sub', sub)); tiles.append(t); };
    tile('road', cleared >= road.length ? 'Every chapter walked' : `Chapter ${cleared + 1} of ${road.length}`, '✦');
    tile('board', open('board'), '❖'); tile('sky', open('sky'), '☄');
    tile('gaze', `${num(M.gazeInfo(C, p, this.banner).costOne)} Stardust a draw`, '✧');
    tile('party', `${p.parties.filter((q) => q.members.length > 0).length} of ${p.parties.length} formed`, '⚑');
    tile('reliquary', `Power ${num(M.totalPower(C, p))}`, '⚔');
    tile('pilgrims', `${Object.keys(p.pilgrims).length} of ${Object.keys(content.units).length} met`, '☉');
    body.append(tiles);
    const tasks = el('section', 'box tasks'); tasks.append(el('h2', '', 'Camp tasks'));
    if (p.tasks.length === 0) tasks.append(el('p', 'dim', 'The camp sets its first tasks after three leagues on the road.'));
    for (const k of p.tasks) { const row = el('div', `task${k.done ? ' done' : ''}`); row.append(el('span', '', k.text), el('b', '', k.done ? 'Done' : `${k.progress} / ${k.goal}`)); tasks.append(row); }
    body.append(tasks);
  }

  // ---------- the Road, the Board, the Sky ----------
  private nodes(body: HTMLElement, p: Profile, group: NodeView['group']): void {
    const intro = { road: 'Each chapter opens the next. First clears pay the most Stardust.', board: 'Repeatable work for experience, star-glass and Stardust.', sky: 'Raids. Every party you have formed fights; you lead party 1.' }[group];
    body.append(el('p', 'dim', intro));
    const list = el('section', 'nodes');
    M.nodes(C, p).filter((n) => n.group === group).forEach((n, i) => {
      const b = el('button', `btn node${n.open ? '' : ' locked'}${n.clears ? ' cleared' : ''}`, '', { 'data-do': `node:${n.id}`, 'data-node': n.id });
      if (!n.open) b.disabled = true;
      const enemies = el('span', 'foes'); (content.encounters[n.encounterId]?.enemies ?? []).slice(0, 3).forEach((id) => enemies.append(thumb(id, 'foe')));
      const text = el('span', 'ntext');
      const pay = n.clears === 0 && n.first > 0 ? `${num(n.first)} Stardust first clear` : `${num(n.stardust)} Stardust`;
      text.append(el('b', '', group === 'road' ? `${i + 1}. ${n.name}` : n.name),
        el('span', 'sub', n.open ? `${pay} · ${num(n.xp)} xp · ${num(n.glass)} star-glass` : `Opens after chapter ${C.road.chapters.findIndex((c) => c.id === n.unlock) + 1 || i}`));
      b.append(enemies, text, el('span', 'tagr', !n.open ? 'Locked' : n.clears ? `Cleared ×${n.clears}` : n.kind === 'raid' ? 'Raid' : 'New'));
      list.append(b);
    });
    body.append(list);
  }

  // ---------- Stargazing (UIX-4) ----------
  private gaze(body: HTMLElement, p: Profile): void {
    const info = M.gazeInfo(C, p, this.banner);
    const tabs = el('div', 'tabs');
    for (const b of C.road.banners) tabs.append(el('button', `btn tab${b.id === this.banner ? ' on' : ''}`, b.name, { 'data-do': `banner:${b.id}` }));
    const box = el('section', 'box banner'); box.style.backgroundImage = `linear-gradient(180deg, rgba(20,25,66,0.55), rgba(10,12,36,0.95)), url(${artUrl('bg/sky')})`;
    box.append(el('h2', '', C.road.banners.find((b) => b.id === this.banner)!.name));
    const feat = el('div', 'featured');
    for (const f of info.featured) {
      const card = el('div', `item r-${f.rarity}`);
      card.append(f.kind === 'pilgrim' ? portrait(f.id, 'portrait big') : icon(f.id, this.elementOf(f.id), 'icon big'), el('b', '', f.name), el('span', 'sub', `${f.rarity} ${f.kind}${f.owned ? ' · owned' : ''}`));
      feat.append(card);
    }
    box.append(feat, el('p', 'dim', `SSR ${info.ratePct.ssr}% · SR ${info.ratePct.sr}% · R ${info.ratePct.r}%. Half of every SSR is one of these three. Ten draws always hold an SR or better.`));
    const row = el('div', 'row');
    const one = el('button', 'btn draw', '', { 'data-do': 'draw:1' }); one.append(el('b', '', 'Draw 1'), el('span', 'sub', `${num(info.costOne)} Stardust`)); one.disabled = !info.canOne;
    const ten = el('button', 'btn draw release ready', '', { 'data-do': 'draw:10' }); ten.append(el('b', '', 'Draw 10'), el('span', 'sub', `${num(info.costTen)} Stardust`)); ten.disabled = !info.canTen; if (!info.canTen) ten.classList.remove('ready');
    row.append(one, ten); box.append(row);
    const guide = el('section', 'box');
    guide.append(el('h2', '', 'Guiding Star'), el('p', 'dim', `${info.counter} of ${info.need} draws on this banner. At ${info.need} you take one featured item of your choice.`));
    const bar = el('div', 'bar'); const fill = el('i'); fill.style.width = `${Math.min(100, (info.counter / info.need) * 100)}%`; bar.append(fill); guide.append(bar);
    if (info.canClaim) { const r = el('div', 'row'); for (const f of info.featured) r.append(el('button', 'btn', `Take ${f.name}`, { 'data-do': `claim:${f.id}` })); guide.append(r); }
    body.append(tabs, box, guide);
  }
  private elementOf(id: string): string { return C.weapons[id]?.element ?? content.constellations[id]?.element ?? content.units[id]?.element ?? 'dawn'; }
  private resultsPanel(results: DrawResult[]): HTMLElement {
    const o = el('div', 'overlay on'); const box = el('div', 'panel results');
    box.append(el('h2', '', results.length > 1 ? 'The sky answers' : 'A star falls'));
    const grid = el('div', 'pulls');
    results.forEach((r, i) => {
      const card = el('div', `item pull r-${r.rarity}`, '', { 'data-pull': r.id }); card.style.animationDelay = `${i * 70}ms`;
      card.append(r.kind === 'pilgrim' ? portrait(r.id, 'portrait big') : icon(r.id, this.elementOf(r.id), 'icon big'), el('b', '', r.name), el('span', 'sub', `${r.rarity} · ${r.gained}`));
      if (r.isNew) card.append(el('span', 'new', 'New'));
      grid.append(card);
    });
    box.append(grid, el('button', 'btn release ready', 'Done', { 'data-do': 'close' }));
    o.append(box); return o;
  }
  private gainsPanel(g: Gains, node: string): HTMLElement { // UIX-3
    const o = el('div', 'overlay on'); const box = el('div', 'panel gains');
    box.append(el('h2', g.victory ? 'win' : 'loss', g.victory ? `${node}: cleared` : `${node}: the lamps went out`));
    const rows = el('div', 'keys');
    const row = (k: string, v: string): void => { const r = el('div', 'keyrow'); r.append(el('span', '', k), el('kbd', '', v)); rows.append(r); };
    if (g.victory) { row(g.firstClear ? 'Stardust (first clear)' : 'Stardust', `+${num(g.stardust)}`); row('Star-glass', `+${num(g.glass)}`); }
    row('Experience, each pilgrim', `+${num(g.xp)}`);
    for (const l of g.levelUps) row(content.units[l.uid]?.name ?? l.uid, `Level ${l.from} → ${l.to}`);
    for (const t of g.tasksDone) row(`Task done: ${t}`, 'Stardust paid');
    if (g.newTasks) row('The camp has new tasks', '');
    if (!g.victory) box.append(el('p', '', 'Level your pilgrims, fill the Reliquary, or bring an element that beats the enemy.'));
    box.append(rows, el('button', 'btn release ready', 'Back to camp', { 'data-do': 'close' }));
    o.append(box); return o;
  }

  // ---------- parties ----------
  private parties(body: HTMLElement, p: Profile): void {
    const tabs = el('div', 'tabs');
    p.parties.forEach((q, i) => tabs.append(el('button', `btn tab${i === this.party ? ' on' : ''}`, `Party ${i + 1} · ${q.members.length}/${M.partyCap(C, i)}`, { 'data-do': `ptab:${i}` })));
    tabs.append(el('button', 'btn', 'Auto-fill', { 'data-do': 'autofill' }));
    const q = p.parties[this.party]!;
    const line = el('section', 'box lineup');
    line.append(el('h2', '', this.party === 0 ? 'Party 1 · you lead it. First four fight, the rest wait behind.' : `Party ${this.party + 1} · fights beside you in raids`));
    const slots = el('div', 'slots');
    for (let i = 0; i < M.partyCap(C, this.party); i++) {
      const u = q.members[i];
      const s = el('div', `slotbox${u ? '' : ' empty'}${i >= 4 ? ' back' : ''}`);
      if (u) { const sh = M.pilgrimSheet(C, p, u); s.style.setProperty('--el', ELEMENT_COLOR[sh.element]); s.append(thumb(u, 'thumb big'), el('b', '', short(sh.name)), el('span', 'sub', `Lv ${sh.level}`)); }
      else s.append(el('span', 'sub', i >= 4 ? 'Reserve' : 'Empty'));
      slots.append(s);
    }
    line.append(slots);
    const roster = el('section', 'box'); roster.append(el('h2', '', 'Your pilgrims · tap to add or remove'));
    const grid = el('div', 'roster');
    for (const uid of Object.keys(p.pilgrims)) {
      const sh = M.pilgrimSheet(C, p, uid);
      const b = el('button', `btn unit${sh.party === this.party ? ' on' : ''}${sh.party >= 0 && sh.party !== this.party ? ' away' : ''}`, '', { 'data-do': `member:${uid}`, 'data-unit': uid });
      b.style.setProperty('--el', ELEMENT_COLOR[sh.element]);
      b.append(thumb(uid), el('b', '', short(sh.name)), el('span', 'sub', sh.party >= 0 && sh.party !== this.party ? `Party ${sh.party + 1}` : `${sh.rarity} · Lv ${sh.level}`));
      grid.append(b);
    }
    roster.append(grid);
    const stars = el('section', 'box'); stars.append(el('h2', '', 'Constellations · first chosen is the main'));
    const row = el('div', 'row wrap'); const chosen = [q.main, ...q.subs].filter((x) => x !== '');
    for (const id of p.constellations) {
      const k = content.constellations[id]!; const at = chosen.indexOf(id);
      const b = el('button', `btn const${at >= 0 ? ' on' : ''}`, '', { 'data-do': `const:${id}` }); b.append(icon(id, k.element), el('b', '', k.name), el('span', 'sub', at === 0 ? 'Main' : at > 0 ? `Support ${at}` : k.rarity ?? ''));
      row.append(b);
    }
    stars.append(row);
    body.append(tabs, line, roster, stars);
  }

  // ---------- the Reliquary ----------
  private reliquary(body: HTMLElement, p: Profile): void {
    const top = el('div', 'tabs'); top.append(el('span', 'stat', `Power ${num(M.totalPower(C, p))}`), el('button', 'btn', 'Auto-equip', { 'data-do': 'autoequip' }));
    const grid = el('section', 'box'); grid.append(el('h2', '', 'Ten slots, shared by every party'));
    const slots = el('div', 'relics');
    p.reliquary.forEach((uid, i) => {
      const w = uid === null ? null : M.weaponSheet(C, p, uid);
      const b = el('button', `btn relic${i === this.slot ? ' on' : ''}${w ? ` r-${w.rarity}` : ' empty'}`, '', { 'data-do': `slot:${i}`, 'data-slot': String(i) });
      if (w) b.append(icon(w.id, w.element), el('b', '', w.name), el('span', 'sub', `Lv ${w.level} · ${w.power}`)); else b.append(el('span', 'sub', 'Empty'));
      slots.append(b);
    });
    grid.append(slots);
    const cur = p.reliquary[this.slot]; const w = cur === null || cur === undefined ? null : M.weaponSheet(C, p, cur);
    const detail = el('section', 'box'); detail.append(el('h2', '', `Slot ${this.slot + 1}${w ? ` · ${w.name}` : ' · empty'}`));
    if (w) {
      detail.append(el('p', 'dim', `${w.rarity} · level ${w.level} of ${w.cap} · power ${w.power} · ${w.skill}`));
      const row = el('div', 'row wrap');
      const lv = el('button', 'btn', `Level up · ${num(w.cost)} star-glass`, { 'data-do': `wlevel:${w.uid}` }); lv.disabled = !w.canLevel;
      const mg = el('button', 'btn', w.copies ? `Merge a copy (${w.copies})` : 'No copy to merge', { 'data-do': `wmerge:${w.uid}` }); mg.disabled = !w.canMerge;
      row.append(lv, mg, el('button', 'btn', 'Take out', { 'data-do': 'unequip' })); detail.append(row);
    }
    const bag = el('section', 'box'); bag.append(el('h2', '', 'Unequipped weapons · tap to place in the slot'));
    const list = el('div', 'relics');
    const spare = p.weapons.filter((x) => !p.reliquary.includes(x.uid)).map((x) => M.weaponSheet(C, p, x.uid)!).sort((a, b) => b.power - a.power);
    if (spare.length === 0) bag.append(el('p', 'dim', 'Every weapon you own is equipped. Stargazing brings more.'));
    for (const s of spare.slice(0, 40)) { const b = el('button', `btn relic r-${s.rarity}`, '', { 'data-do': `equip:${s.uid}` }); b.append(icon(s.id, s.element), el('b', '', s.name), el('span', 'sub', `Lv ${s.level} · ${s.power}`)); list.append(b); }
    bag.append(list);
    body.append(top, grid, detail, bag);
  }

  // ---------- pilgrims ----------
  private pilgrims(body: HTMLElement, p: Profile): void {
    const grid = el('div', 'roster');
    for (const uid of Object.keys(p.pilgrims)) {
      const sh = M.pilgrimSheet(C, p, uid);
      const b = el('button', `btn unit${this.pilgrim === uid ? ' on' : ''}`, '', { 'data-do': `pilgrim:${uid}`, 'data-unit': uid }); b.style.setProperty('--el', ELEMENT_COLOR[sh.element]);
      b.append(thumb(uid), el('b', '', short(sh.name)), el('span', 'sub', `${sh.rarity} · Lv ${sh.level}${sh.canUncap ? ' · uncap ready' : ''}`));
      grid.append(b);
    }
    body.append(grid);
    const uid = this.pilgrim || Object.keys(p.pilgrims)[0]; if (!uid || !p.pilgrims[uid]) return;
    const sh = M.pilgrimSheet(C, p, uid);
    const box = el('section', 'box sheet-p'); box.style.setProperty('--el', ELEMENT_COLOR[sh.element]);
    const head = el('div', 'sheet-head'); const text = el('div', 'stack');
    text.append(el('h2', '', sh.name), el('p', 'dim', `${sh.rarity} · ${sh.element} ${sh.role}${sh.party >= 0 ? ` · party ${sh.party + 1}` : ''}`),
      el('p', '', `Level ${sh.level} of ${sh.cap}${sh.next ? ` · ${num(sh.xp)} / ${num(sh.next)} xp` : ' · at the cap'}`), el('p', '', `HP ${num(sh.hp)} · Attack ${num(sh.atk)}`));
    head.append(portrait(uid, 'portrait huge'), text); box.append(head);
    const skills = el('div', 'keys');
    for (const k of sh.skills) { const r = el('div', 'keyrow'); r.append(el('span', '', k.name), el('kbd', '', k.locked ? `Unlocks at uncap ${k.unlockAt}` : 'Ready')); skills.append(r); }
    const z = el('div', 'keyrow'); z.append(el('span', '', sh.zenith), el('kbd', '', 'Zenith')); skills.append(z);
    const un = el('button', 'btn', sh.uncap >= sh.maxUncap ? 'Fully uncapped' : `Uncap ${sh.uncap + 1} · ${sh.uncapCost} star${sh.uncapCost === 1 ? '' : 's'} (you have ${sh.stars})`, { 'data-do': `uncap:${uid}` }); un.disabled = !sh.canUncap;
    box.append(skills, el('p', 'dim', `Uncap ${sh.uncap} of ${sh.maxUncap}. Stars come from drawing a pilgrim you already have; each uncap raises the level cap.`), un);
    body.append(box);
  }
}
