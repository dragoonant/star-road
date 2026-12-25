// The battle scene: a canvas that draws the state and plays one effect per sim event (rule 34).
// It reads the state and query.* only; it never does rules maths (ARCH-4).
import { content, front, query } from '../../engine/index';
import type { Element, Enemy, GameEvent, Member, State } from '../../engine/index';
import { EFFECTS } from './effects';
import animData from '../../data/anim.json';

interface AnimDef { row: number; n: number; fps: number; loop: boolean }
interface Atlas { cell: number[]; fig: { cx: number; top: number; base: number }; anims: Record<string, AnimDef> }
const ATLAS = animData as unknown as Record<string, Atlas>;

export const ELEMENT_COLOR: Record<Element, string> = {
  ember: '#f0763a', tide: '#4fb0ea', stone: '#d2ae62', gale: '#6fd6a6', dawn: '#f7e08a', dusk: '#a685f0',
};
/** Presentation table: sprites that float above the ground, as a share of their height. */
const HOVER: Record<string, number> = { moth: 0.16, wisp: 0.2, vhal: 0.04 };
const images: Record<string, HTMLImageElement | null> = {};
export function artUrl(path: string): string { return `${import.meta.env.BASE_URL}art/${path}.webp`; }
function image(path: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = images[path];
  if (img === undefined) { img = new Image(); img.onerror = () => { images[path] = null; }; img.src = artUrl(path); images[path] = img; }
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

interface Floater { x: number; y: number; text: string; color: string; size: number; age: number; life: number; pill: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string; size: number }
interface Slash { x: number; y: number; r: number; rot: number; age: number; life: number; color: string }
interface Rect { x: number; y: number; w: number; h: number }
interface Pos { x: number; y: number; size: number }

export class Scene {
  private ctx: CanvasRenderingContext2D;
  private floaters: Floater[] = [];
  private sparks: Spark[] = [];
  private slashes: Slash[] = [];
  private motes: { x: number; y: number; v: number; r: number; p: number }[] = [];
  private lunge: Record<string, number> = {}; // unit key -> seconds left
  private anim: Record<string, { name: string; at: number }> = {}; // unit key -> the one-shot animation it is playing
  private intro = 0.9; // seconds of the party running in
  private hurt: Record<string, number> = {};
  private fade: Record<string, number> = {}; // dead enemy -> seconds of dissolve left
  private ghosts: { uid: string; slot: number; at: number }[] = []; // knocked-out pilgrims playing their fall before the swap shows
  private flash = 0; private flashColor = '#fff';
  private dim = 0; private burst = { x: 0, y: 0, age: 9, color: '#fff' };
  private shake = 0;
  private banner = { text: '', sub: '', age: 9 };
  private lines = 0; // conjunction lines, seconds left
  private t = 0;
  private w = 0; private h = 0;
  backdrop = 'bg/road';
  enemyRects: Rect[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    for (let i = 0; i < 26; i++) this.motes.push({ x: Math.random(), y: Math.random(), v: 0.01 + Math.random() * 0.02, r: 0.6 + Math.random() * 1.4, p: Math.random() * 6 });
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.w = r.width; this.h = r.height;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Half-width of the stage: both sides stand inside it, so wide and narrow scenes keep the same composition. */
  private half(): number { return Math.min(this.w / 2, this.h * 1.15); }
  private memberPos(slot: number): Pos {
    const f = [[0.2, 0.74], [0.5, 0.79], [0.3, 0.88], [0.62, 0.94]][slot % 4]!;
    return { x: this.w / 2 - this.half() * f[0]!, y: this.h * f[1]!, size: Math.min(this.h * 0.36, this.half() * 0.46) };
  }
  private allyPos(row: number, i: number): Pos {
    return { x: this.w / 2 - this.half() * (0.93 - 0.13 * i - 0.5 * row), y: this.h * (0.655 + 0.012 * (i % 2)), size: Math.min(this.h * 0.2, this.half() * 0.26) };
  }
  private enemyPos(s: State, e: Enemy): Pos {
    const half = this.half(), cx = this.w / 2;
    if (e.modeMax > 0) return { x: cx + half * 0.56, y: this.h * 0.95, size: Math.min(this.h * 0.86, half * 0.98) };
    const size = Math.min(this.h * 0.4, half * 0.52);
    const others = s.enemies.filter((q) => q.modeMax <= 0);
    const i = others.indexOf(e), n = others.length;
    if (n !== s.enemies.length) { const f = [[0.1, 0.8], [0.26, 0.95], [0.16, 0.7], [0.36, 0.86]][i % 4]!; return { x: cx + half * f[0]!, y: this.h * f[1]!, size: size * 0.7 }; }
    const table = n === 1 ? [[0.5, 0.92]] : n === 2 ? [[0.32, 0.78], [0.64, 0.94]] : [[0.24, 0.76], [0.7, 0.82], [0.42, 0.95], [0.86, 0.95]];
    const f = table[i % table.length]!;
    return { x: cx + half * f[0]!, y: this.h * f[1]!, size };
  }

  /** Feed the events of the ticks just simulated. */
  handle(s: State, events: GameEvent[]): void {
    const p = s.controlled;
    for (const e of events) {
      const fx = EFFECTS[e.type]?.fx ?? 'none';
      if (fx === 'number') {
        const amount = e['amount'] as number;
        if (e['side'] === 'enemy') {
          const en = s.enemies[e['enemy'] as number]; if (!en) continue;
          const at = this.enemyPos(s, en), src = e['src'] as string;
          const mine = e['party'] === p;
          const big = src === 'zenith' || src === 'conjunction';
          const hx = at.x + (Math.random() - 0.5) * at.size * 0.5, hy = at.y - at.size * (0.3 + Math.random() * 0.4);
          this.float(hx, hy - at.size * 0.2, amount.toLocaleString('en-US'), src === 'conjunction' ? '#ffffff' : big ? '#ffd98a' : mine ? '#fff6dc' : '#aab3e0', big ? 26 : mine ? 18 : 12, big ? 1.3 : 0.8);
          if (mine || big) {
            this.hurt[`e${en.index}`] = 0.14; this.play(`e${en.index}`, 'hit');
            const member = s.parties[p]?.members.find((m) => m.pos === 'front' && m.slot === e['slot']);
            const color = big ? '#fff3cf' : member ? ELEMENT_COLOR[member.element] : '#ffffff';
            this.spark(hx, hy, color, big ? 14 : 6, big ? 260 : 170);
            this.slashes.push({ x: hx, y: hy, r: at.size * (big ? 0.5 : 0.28), rot: Math.random() * Math.PI, age: 0, life: 0.22, color });
          }
        } else if (e['party'] === p) {
          const at = this.memberPos(e['slot'] as number);
          this.hurt[`m${e['slot'] as number}`] = 0.2; this.play(`m${e['slot'] as number}`, 'hit');
          this.spark(at.x, at.y - at.size * 0.5, '#ff7b86', 5, 140);
          this.float(at.x, at.y - at.size * 1.0, `-${amount.toLocaleString('en-US')}`, '#ff8f98', 17, 0.9);
        }
      } else if (fx === 'healNumber' && e['party'] === p && (e['amount'] as number) > 0) {
        const at = this.memberPos(e['slot'] as number);
        this.spark(at.x, at.y - at.size * 0.4, '#8fe0a8', 6, 60, -90);
        this.float(at.x, at.y - at.size * 1.0, `+${(e['amount'] as number).toLocaleString('en-US')}`, '#8fe0a8', 17, 0.9);
      } else if (fx === 'lunge' && e['party'] === p) { this.lunge[`m${e['slot'] as number}`] = 0.6; this.play(`m${e['slot'] as number}`, 'attack'); }
      else if (fx === 'fall' && e['party'] === p && typeof e['slot'] === 'number') { this.ghosts.push({ uid: String(e['uid']), slot: e['slot'], at: this.t }); this.anim[`g${e['slot']}`] = { name: 'fall', at: this.t }; }
      else if (fx === 'enemyLunge') { this.lunge[`e${e['enemy'] as number}`] = 0.6; this.play(`e${e['enemy'] as number}`, 'attack'); }
      else if (fx === 'callout' && e['party'] === p && typeof e['name'] === 'string') {
        const at = this.memberPos((e['slot'] as number) ?? 0);
        this.play(`m${(e['slot'] as number) ?? 0}`, 'cast');
        this.float(at.x, at.y - at.size * 1.16, e['name'], '#ffe2a8', 12, 1.1, true);
      } else if (fx === 'zenithFlash') {
        if (e['party'] === p) {
          const at = typeof e['slot'] === 'number' ? this.memberPos(e['slot']) : { x: this.w * 0.3, y: this.h * 0.8, size: this.h * 0.3 };
          this.dim = 0.7; this.flash = 0.25; this.flashColor = '#fff3cf';
          if (typeof e['slot'] === 'number') { delete this.anim[`m${e['slot']}`]; this.play(`m${e['slot']}`, 'cast'); }
          this.burst = { x: at.x, y: at.y - at.size * 0.5, age: 0, color: '#ffe2a8' };
          this.banner = { text: String(e['name'] ?? ''), sub: e.type === 'zenith' ? 'Zenith' : 'Constellation', age: 0 };
        }
      } else if (fx === 'conjunctionLines' && e['party'] === p) { this.lines = 1.0; this.flash = 0.5; this.flashColor = '#ffffff'; this.dim = 0.8; this.banner = { text: `Conjunction x${e['links'] as number}`, sub: 'the stars align', age: 0 }; }
      else if (fx === 'shake') { this.shake = 0.4; this.flash = 0.25; this.flashColor = '#d2434f'; }
      else if (fx === 'cancelBurst') { this.banner = { text: 'Cancelled!', sub: '', age: 0 }; const en = s.enemies[e['enemy'] as number]; if (en) { const at = this.enemyPos(s, en); this.spark(at.x, at.y - at.size * 0.5, '#ffffff', 18, 280); } }
      else if (fx === 'dissolve') { this.fade[`e${e['enemy'] as number}`] = 1.5; this.anim[`e${e['enemy'] as number}`] = { name: 'fall', at: this.t }; }
      else if (fx === 'modeBanner') {
        const text = e.type === 'modeChanged' ? `${s.enemies[e['enemy'] as number]?.name ?? ''}` : e.type === 'partyWiped' ? `Party ${(e['party'] as number) + 1} has fallen` : e.type === 'controlPassed' ? `You now lead party ${(e['party'] as number) + 1}` : e.type === 'summoned' ? `${String(e['name'])} appears` : 'The enemy changes';
        this.banner = { text, sub: e.type === 'modeChanged' ? String(e['mode']) : '', age: 0 };
      } else if (fx === 'statusTag' && e.type === 'statusRoll' && e['landed'] === true && typeof e['enemy'] === 'number' && e['party'] === p) {
        const en = s.enemies[e['enemy']]; if (en) { const at = this.enemyPos(s, en); this.float(at.x, at.y - at.size * 1.02, String(e['kind']), '#d9c2ff', 11, 1.0, true); }
      } else if (fx === 'missTag' && e['miss'] === true) {
        if (typeof e['enemy'] === 'number') { const en = s.enemies[e['enemy']]; if (en) { const at = this.enemyPos(s, en); this.float(at.x - at.size * 0.5, at.y - at.size * 0.6, 'miss', '#aab3e0', 12, 0.8, true); } }
      }
    }
    if (this.floaters.length > 60) this.floaters.splice(0, this.floaters.length - 60);
    if (this.sparks.length > 240) this.sparks.splice(0, this.sparks.length - 240);
  }
  /** Starts a one-shot animation on a unit. A hit never interrupts an attack or a cast. */
  private play(key: string, name: string): void {
    const cur = this.anim[key];
    if (cur && cur.name === 'fall') return;
    if (name === 'hit' && cur && (cur.name === 'attack' || cur.name === 'cast' || (cur.name === 'hit' && this.t - cur.at < 0.35))) return;
    this.anim[key] = { name, at: this.t };
  }
  private float(x: number, y: number, text: string, color: string, size: number, life: number, pill = false): void {
    this.floaters.push({ x, y, text, color, size, age: 0, life, pill });
  }
  private spark(x: number, y: number, color: string, n: number, speed: number, lift = 0): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.65);
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + lift, age: 0, life: 0.3 + Math.random() * 0.35, color, size: 1.5 + Math.random() * 2.5 });
    }
  }

  draw(s: State, dt: number, focus: boolean, selected: number): void {
    const c = this.ctx, w = this.w, h = this.h;
    this.t += dt; if (this.intro > 0) this.intro -= dt;
    c.save();
    if (this.shake > 0) { this.shake -= dt; c.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10); }
    this.drawBackdrop();
    const p = s.parties[s.controlled]!;
    const members = front(p);
    // omen rings: a red circle closes on the ground under an enemy while it readies a special
    for (const e of s.enemies) {
      const cast = query.cast(s, content, e); if (!cast || e.dead) continue;
      const at = this.enemyPos(s, e), rx = at.size * 0.62, ry = at.size * 0.16;
      c.fillStyle = `rgba(210,67,79,${0.16 + 0.1 * Math.sin(this.t * 9)})`; c.beginPath(); c.ellipse(at.x, at.y, rx, ry, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#ff5c6a'; c.lineWidth = 3; c.beginPath(); c.ellipse(at.x, at.y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cast.fraction); c.stroke();
    }
    // units, back to front
    const drawables: { y: number; draw: () => void }[] = [];
    let row = 0;
    s.parties.forEach((q) => { // the other parties of a raid fight in the back row
      if (q.index === s.controlled || q.wiped) return;
      front(q).forEach((m, i) => { const at = this.allyPos(row, i); drawables.push({ y: at.y, draw: () => this.unit(m.uid, at.x, at.y, at.size, { phase: at.x, alpha: 0.92 }) }); });
      row++;
    });
    this.ghosts = this.ghosts.filter((g) => this.t - g.at < 1.5);
    for (const g of this.ghosts) { const at = this.memberPos(g.slot), age = this.t - g.at; drawables.push({ y: at.y, draw: () => this.unit(g.uid, at.x, at.y, at.size, { key: `g${g.slot}`, alpha: age < 1 ? 1 : Math.max(0, 1 - (age - 1) / 0.5) }) }); }
    for (const m of members) { if (this.ghosts.some((g) => g.slot === m.slot)) continue; const at = this.memberPos(m.slot); drawables.push({ y: at.y, draw: () => this.drawMember(s, m, at, m.slot === selected) }); }
    this.enemyRects = s.enemies.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
    for (const e of s.enemies) {
      const at = this.enemyPos(s, e);
      this.enemyRects[e.index] = { x: at.x - at.size * 0.55, y: at.y - at.size, w: at.size * 1.1, h: at.size * 1.05 };
      if (!e.dead || (this.fade[`e${e.index}`] ?? 0) > 0) drawables.push({ y: at.y - (e.modeMax > 0 ? h : 0), draw: () => this.drawEnemy(s, e, at, p.target === e.index) });
    }
    if (this.dim > 0) { this.dim -= dt; c.fillStyle = `rgba(4,5,18,${Math.max(0, Math.min(0.55, this.dim))})`; c.fillRect(0, 0, w, h); this.drawBurst(dt); }
    drawables.sort((a, b) => a.y - b.y).forEach((d) => d.draw());
    // conjunction: the party's stars join into one figure
    if (this.lines > 0) {
      this.lines -= dt;
      const a = Math.max(0, Math.min(1, this.lines * 2));
      c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 2.5; c.shadowColor = '#ffe2a8'; c.shadowBlur = 12; c.beginPath();
      members.forEach((m, i) => { const at = this.memberPos(m.slot); if (i === 0) c.moveTo(at.x, at.y - at.size * 0.55); else c.lineTo(at.x, at.y - at.size * 0.55); });
      c.stroke(); c.shadowBlur = 0;
      for (const m of members) { const at = this.memberPos(m.slot); this.star(at.x, at.y - at.size * 0.55, 9 * a, '#ffffff'); }
    }
    this.drawEffects(dt);
    // foreground mist and vignette give the stage depth
    const mist = c.createLinearGradient(0, h * 0.82, 0, h); mist.addColorStop(0, 'rgba(12,14,40,0)'); mist.addColorStop(1, 'rgba(12,14,40,0.5)');
    c.fillStyle = mist; c.fillRect(0, h * 0.82, w, h * 0.18);
    const vg = c.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.35, w / 2, h * 0.55, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(3,4,16,0.55)');
    c.fillStyle = vg; c.fillRect(0, 0, w, h);
    if (this.flash > 0) { this.flash -= dt; c.fillStyle = this.flashColor; c.globalAlpha = Math.max(0, Math.min(0.45, this.flash)); c.fillRect(0, 0, w, h); c.globalAlpha = 1; }
    this.drawBanner(dt);
    if (focus) {
      c.strokeStyle = 'rgba(233,180,92,0.85)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, w - 3, h - 3);
      const g = c.createLinearGradient(0, 0, 0, 26); g.addColorStop(0, 'rgba(233,180,92,0.28)'); g.addColorStop(1, 'rgba(233,180,92,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, 26);
    }
    c.restore();
  }

  private drawBackdrop(): void {
    const c = this.ctx, w = this.w, h = this.h;
    const bg = image(this.backdrop) ?? image('bg/road');
    if (bg) {
      const k = Math.max(w / bg.naturalWidth, h / bg.naturalHeight);
      const dw = bg.naturalWidth * k, dh = bg.naturalHeight * k;
      c.drawImage(bg, (w - dw) / 2, h - dh, dw, dh); // anchored to the ground
    } else {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#070a22'); g.addColorStop(0.55, '#1d2560'); g.addColorStop(0.62, '#2b2f63'); g.addColorStop(1, '#151836');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    for (const m of this.motes) { // drifting star-motes
      m.y -= m.v * 0.016; if (m.y < 0) { m.y = 1; m.x = Math.random(); }
      const a = 0.35 + 0.35 * Math.sin(this.t * 1.6 + m.p);
      c.fillStyle = `rgba(255,240,205,${a})`; c.beginPath(); c.arc(m.x * w + Math.sin(this.t * 0.4 + m.p) * 6, m.y * h, m.r, 0, Math.PI * 2); c.fill();
    }
  }
  private drawBurst(dt: number): void {
    const b = this.burst; if ((b.age += dt) > 0.7) return;
    const c = this.ctx, k = b.age / 0.7, R = Math.max(this.w, this.h);
    c.save(); c.translate(b.x, b.y); c.globalAlpha = (1 - k) * 0.8; c.fillStyle = b.color;
    for (let i = 0; i < 18; i++) { const a = (Math.PI * 2 * i) / 18 + this.t * 0.6; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R * (0.2 + k), a, a + 0.05); c.closePath(); c.fill(); }
    c.restore();
  }
  private drawEffects(dt: number): void {
    const c = this.ctx;
    this.slashes = this.slashes.filter((q) => (q.age += dt) < q.life);
    for (const q of this.slashes) {
      const k = q.age / q.life;
      c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.globalAlpha = 1 - k; c.strokeStyle = q.color; c.shadowColor = q.color; c.shadowBlur = 10; c.lineCap = 'round';
      c.lineWidth = 5 * (1 - k) + 1; c.beginPath(); c.moveTo(-q.r * (0.4 + k), 0); c.lineTo(q.r * (0.4 + k), 0); c.stroke();
      c.lineWidth = 2; c.beginPath(); c.arc(0, 0, q.r * k, 0, Math.PI * 2); c.stroke();
      c.restore();
    }
    this.sparks = this.sparks.filter((q) => (q.age += dt) < q.life);
    for (const q of this.sparks) {
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 260 * dt;
      c.globalAlpha = 1 - q.age / q.life; c.fillStyle = q.color; c.beginPath(); c.arc(q.x, q.y, q.size, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1; c.textAlign = 'center'; c.textBaseline = 'middle';
    this.floaters = this.floaters.filter((f) => (f.age += dt) < f.life);
    for (const f of this.floaters) {
      const k = f.age / f.life, pop = f.pill ? 1 : 1 + 0.5 * Math.max(0, 1 - f.age / 0.12);
      const y = f.y - k * 30;
      c.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      c.font = `${f.pill ? 700 : 900} ${Math.round(f.size * pop)}px ${f.pill ? "'Palatino Linotype', Georgia, serif" : "'Trebuchet MS', 'Segoe UI', sans-serif"}`;
      if (f.pill) { // skill and status names ride on a small ribbon so they read as labels
        const tw = c.measureText(f.text).width + 16;
        c.fillStyle = 'rgba(10,12,36,0.82)'; this.round(f.x - tw / 2, y - f.size * 0.85, tw, f.size * 1.7, f.size * 0.85); c.fill();
        c.strokeStyle = 'rgba(233,180,92,0.7)'; c.lineWidth = 1; c.stroke();
      } else { c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(8,10,30,0.92)'; c.strokeText(f.text, f.x, y); }
      c.fillStyle = f.color; c.fillText(f.text, f.x, y);
    }
    c.globalAlpha = 1;
  }
  private drawBanner(dt: number): void {
    const b = this.banner; if ((b.age += dt) > 1.5 || !b.text) return;
    const c = this.ctx, w = this.w, h = this.h;
    const a = b.age < 0.12 ? b.age / 0.12 : b.age < 1.1 ? 1 : 1 - (b.age - 1.1) / 0.4;
    const bh = Math.max(40, Math.min(64, h * 0.16)), y = h * 0.2;
    c.globalAlpha = Math.max(0, a);
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(8,10,30,0)'); g.addColorStop(0.2, 'rgba(8,10,30,0.86)'); g.addColorStop(0.8, 'rgba(8,10,30,0.86)'); g.addColorStop(1, 'rgba(8,10,30,0)');
    c.fillStyle = g; c.fillRect(0, y - bh / 2, w, bh);
    const line = c.createLinearGradient(0, 0, w, 0); line.addColorStop(0, 'rgba(233,180,92,0)'); line.addColorStop(0.5, 'rgba(255,226,168,1)'); line.addColorStop(1, 'rgba(233,180,92,0)');
    c.fillStyle = line; c.fillRect(0, y - bh / 2, w, 1.5); c.fillRect(0, y + bh / 2 - 1.5, w, 1.5);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const size = Math.round(Math.min(bh * 0.5, w / 16));
    c.font = `700 ${size}px 'Palatino Linotype', Georgia, serif`; c.fillStyle = '#fff3cf'; c.shadowColor = '#e9b45c'; c.shadowBlur = 14;
    c.fillText(b.text, w / 2 + (1 - Math.min(1, b.age / 0.15)) * 40, y + (b.sub ? -size * 0.22 : 0)); c.shadowBlur = 0;
    if (b.sub) { c.font = `italic ${Math.round(size * 0.5)}px 'Palatino Linotype', Georgia, serif`; c.fillStyle = '#e9b45c'; c.fillText(b.sub, w / 2, y + size * 0.55); }
    c.globalAlpha = 1;
  }

  private round(x: number, y: number, w: number, h: number, r: number): void {
    const c = this.ctx; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  private star(x: number, y: number, r: number, color: string): void {
    const c = this.ctx; c.fillStyle = color; c.beginPath();
    for (let i = 0; i < 8; i++) { const a = (Math.PI / 4) * i, q = i % 2 ? r * 0.3 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    c.closePath(); c.fill();
  }
  private shadow(x: number, y: number, rx: number): void {
    const c = this.ctx; const g = c.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, 'rgba(2,3,14,0.62)'); g.addColorStop(1, 'rgba(2,3,14,0)');
    c.save(); c.translate(x, y); c.scale(1, 0.26); c.translate(-x, -y); c.fillStyle = g; c.beginPath(); c.arc(x, y, rx, 0, Math.PI * 2); c.fill(); c.restore();
  }
  /** Draws a unit standing at (x, y): ground shadow, then the sprite with breathing, hover and a hit flash. */
  private unit(id: string, x: number, y: number, size: number, o: { hurt?: number; alpha?: number; phase?: number; key?: string; loop?: string }): void {
    if (this.animated(id, x, y, size, o)) return;
    const c = this.ctx, img = image(`sprites/${id}`);
    const hover = HOVER[id] ?? 0;
    const lift = hover * size + (hover ? Math.sin(this.t * 2.2 + (o.phase ?? 0)) * size * 0.03 : 0);
    const alpha = o.alpha ?? 1;
    c.globalAlpha = alpha;
    if (!img) { // art still loading: a plain shadowed figure, never a label
      this.shadow(x, y, size * 0.34);
      c.fillStyle = 'rgba(18,22,58,0.85)'; c.beginPath(); c.ellipse(x, y - size * 0.42 - lift, size * 0.24, size * 0.4, 0, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1; return;
    }
    const k = Math.min(size / img.naturalHeight, (size * 1.7) / img.naturalWidth);
    const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
    this.shadow(x, y, Math.max(size * 0.22, dw * 0.42) * (1 - Math.min(0.4, hover * 2)));
    const breathe = 1 + Math.sin(this.t * 2.4 + (o.phase ?? 0)) * 0.012;
    c.save(); c.translate(x, y - lift); c.scale(1, breathe);
    c.drawImage(img, -dw / 2, -dh, dw, dh);
    if ((o.hurt ?? 0) > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, (o.hurt ?? 0) * 6) * alpha; c.drawImage(img, -dw / 2, -dh, dw, dh); c.globalCompositeOperation = 'source-over'; }
    c.restore(); c.globalAlpha = 1;
  }
  /** Draws a unit from its animation atlas: the one-shot it is playing, else its looping state. False while the atlas is missing or loading. */
  private animated(id: string, x: number, y: number, size: number, o: { hurt?: number; alpha?: number; phase?: number; key?: string; loop?: string }): boolean {
    const a = ATLAS[id]; if (!a) return false;
    const img = image(`anim/${id}`); if (!img) return false;
    const c = this.ctx, cw = a.cell[0]!, ch = a.cell[1]!;
    let def = a.anims[o.loop === 'run' ? 'run' : 'idle']!, frame = Math.floor((this.t + (o.phase ?? 0)) * def.fps) % def.n;
    if (o.loop === 'charge') { def = a.anims['cast']!; frame = 1 + (Math.floor(this.t * 7) % 3); }
    const cur = o.key ? this.anim[o.key] : undefined;
    if (cur) {
      const d = a.anims[cur.name]!, f = Math.floor((this.t - cur.at) * d.fps);
      if (f < d.n) { def = d; frame = f; } else if (cur.name === 'fall') { def = d; frame = d.n - 1; } else delete this.anim[o.key!];
    }
    const hover = HOVER[id] ?? 0, figH = a.fig.base - a.fig.top, k = size / figH;
    const lift = hover * size + (hover ? Math.sin(this.t * 2.2 + (o.phase ?? 0)) * size * 0.03 : 0);
    const alpha = o.alpha ?? 1;
    c.globalAlpha = alpha;
    this.shadow(x, y, size * 0.3 * (1 - Math.min(0.4, hover * 2)));
    const dx = x - a.fig.cx * k, dy = y - lift - a.fig.base * k;
    c.drawImage(img, frame * cw, def.row * ch, cw, ch, dx, dy, cw * k, ch * k);
    if ((o.hurt ?? 0) > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, (o.hurt ?? 0) * 5) * alpha * 0.7; c.drawImage(img, frame * cw, def.row * ch, cw, ch, dx, dy, cw * k, ch * k); c.globalCompositeOperation = 'source-over'; }
    c.globalAlpha = 1;
    return true;
  }
  private tick(key: string, table: Record<string, number>): number { const v = table[key] ?? 0; if (v > 0) table[key] = v - 1 / 60; return v; }

  private drawMember(s: State, m: Member, at: Pos, selected: boolean): void {
    const c = this.ctx;
    const l = this.tick(`m${m.slot}`, this.lunge), hurt = this.tick(`m${m.slot}`, this.hurt);
    const run = this.intro > 0 ? (this.intro / 0.9) ** 2 : 0; // the party runs in when the battle opens
    const x = at.x + (l > 0 ? Math.sin((l / 0.6) * Math.PI) * at.size * 0.5 : 0) - (hurt > 0 ? at.size * 0.05 : 0) - run * this.w * 0.5;
    if (selected) {
      c.strokeStyle = `rgba(255,226,168,${0.65 + 0.3 * Math.sin(this.t * 5)})`; c.lineWidth = 2.5; c.shadowColor = '#e9b45c'; c.shadowBlur = 10;
      c.beginPath(); c.ellipse(at.x, at.y, at.size * 0.4, at.size * 0.11, 0, 0, Math.PI * 2); c.stroke(); c.shadowBlur = 0;
    }
    const full = m.bar >= s.tuning['zenith.barMax']!;
    if (full) { // a full Zenith bar lights the ground; a held one pulses
      const g = c.createRadialGradient(at.x, at.y, 0, at.x, at.y, at.size * 0.5);
      g.addColorStop(0, `rgba(255,236,190,${m.hold ? 0.3 + 0.25 * Math.sin(this.t * 4) : 0.4})`); g.addColorStop(1, 'rgba(255,236,190,0)');
      c.save(); c.translate(at.x, at.y); c.scale(1, 0.3); c.translate(-at.x, -at.y); c.fillStyle = g; c.beginPath(); c.arc(at.x, at.y, at.size * 0.5, 0, Math.PI * 2); c.fill(); c.restore();
      if (Math.random() < 0.25) this.sparks.push({ x: at.x + (Math.random() - 0.5) * at.size * 0.5, y: at.y - Math.random() * at.size * 0.3, vx: 0, vy: -200 - Math.random() * 60, age: 0, life: 0.6, color: '#ffe2a8', size: 1.4 });
    }
    this.unit(m.uid, x, at.y, at.size, { hurt, phase: m.slot * 1.7, key: `m${m.slot}`, loop: run > 0.02 ? 'run' : 'idle' });
  }
  private drawEnemy(s: State, e: Enemy, at: Pos, targeted: boolean): void {
    const c = this.ctx;
    const l = this.tick(`e${e.index}`, this.lunge), hurt = this.tick(`e${e.index}`, this.hurt), fade = this.tick(`e${e.index}`, this.fade);
    const x = at.x - (l > 0 ? Math.sin((l / 0.6) * Math.PI) * at.size * 0.3 : 0) + (hurt > 0 ? at.size * 0.03 : 0);
    if (e.mode === 'ascendant') {
      const g = c.createRadialGradient(x, at.y - at.size * 0.45, at.size * 0.1, x, at.y - at.size * 0.45, at.size * 0.75);
      g.addColorStop(0, `rgba(240,118,58,${0.35 + 0.15 * Math.sin(this.t * 6)})`); g.addColorStop(1, 'rgba(240,118,58,0)');
      c.fillStyle = g; c.fillRect(x - at.size, at.y - at.size * 1.3, at.size * 2, at.size * 1.6);
    }
    if (targeted && !e.dead && s.enemies.filter((q) => !q.dead).length > 1) { // a turning reticle on the ground
      c.save(); c.translate(x, at.y); c.scale(1, 0.28); c.rotate(this.t * 1.5); c.strokeStyle = '#ffe2a8'; c.lineWidth = 3; c.setLineDash([at.size * 0.22, at.size * 0.12]);
      c.beginPath(); c.arc(0, 0, at.size * 0.5, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    this.unit(e.id, x, at.y, at.size, { hurt, phase: e.index * 2.1, key: `e${e.index}`, loop: !e.dead && query.cast(s, content, e) ? 'charge' : 'idle', alpha: e.dead ? Math.max(0, Math.min(1, fade / 0.5)) : e.mode === 'eclipsed' ? 0.62 : 1 });
    if (e.dead && fade > 0 && Math.random() < 0.6) this.spark(x + (Math.random() - 0.5) * at.size * 0.6, at.y - Math.random() * at.size * 0.8, '#cfe9ff', 1, 40, -80);
  }
}
