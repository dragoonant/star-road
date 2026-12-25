// The battle scene: a canvas that draws the state and plays one simple effect per sim event (rule 34).
// It reads the state and query.* only; it never does rules maths (ARCH-4).
import { content, front, query } from '../../engine/index';
import type { Element, Enemy, GameEvent, Member, State } from '../../engine/index';
import { EFFECTS } from './effects';

export const ELEMENT_COLOR: Record<Element, string> = {
  ember: '#e0703a', tide: '#4aa3d8', stone: '#c2a25c', gale: '#6cc9a0', dawn: '#f3e08e', dusk: '#9a7cdc',
};
const SPRITES = ['ishara', 'oren', 'kestrel', 'jackal']; // stand-ins cut from the art samples
const images: Record<string, HTMLImageElement> = {};
function image(id: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const key = id === 'road' || SPRITES.includes(id) ? id : '';
  if (!key) return null;
  let img = images[key];
  if (!img) { img = new Image(); img.src = `${import.meta.env.BASE_URL}art/${key}.webp`; images[key] = img; }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

interface Floater { x: number; y: number; text: string; color: string; size: number; age: number; life: number }
interface Rect { x: number; y: number; w: number; h: number }

export class Scene {
  private ctx: CanvasRenderingContext2D;
  private floaters: Floater[] = [];
  private lunge: Record<string, number> = {}; // unit key -> seconds left
  private flash = 0; private flashColor = '#fff';
  private shake = 0;
  private banner = { text: '', age: 9 };
  private lines = 0; // conjunction lines, seconds left
  private t = 0;
  private w = 0; private h = 0;
  enemyRects: Rect[] = [];

  constructor(private canvas: HTMLCanvasElement) { this.ctx = canvas.getContext('2d')!; }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.w = r.width; this.h = r.height;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private memberPos(i: number): { x: number; y: number; size: number } {
    const size = Math.min(this.h * 0.34, this.w * 0.2);
    return { x: this.w * (0.37 - 0.075 * i), y: this.h * (0.54 + 0.135 * i), size };
  }
  private enemyPos(s: State, e: Enemy): { x: number; y: number; size: number } {
    const n = s.enemies.length, i = e.index;
    const big = e.modeMax > 0;
    const size = big ? Math.min(this.h * 0.8, this.w * 0.42) : Math.min(this.h * 0.36, this.w * 0.24);
    if (n === 1) return { x: this.w * 0.74, y: this.h * 0.93, size };
    return { x: this.w * (0.62 + (0.3 * i) / Math.max(1, n - 1) * (n > 2 ? 1 : 0.75)), y: this.h * (0.66 + 0.27 * ((i % 2) ^ (n > 2 ? 0 : 1) ? 1 : 0.35)), size };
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
          this.float(at.x + (Math.random() - 0.5) * at.size * 0.5, at.y - at.size * (0.55 + Math.random() * 0.3), String(amount), src === 'conjunction' ? '#ffffff' : big ? '#ffd98a' : mine ? '#efe6cf' : '#9aa3d0', big ? 22 : mine ? 15 : 11, big ? 1.3 : 0.8);
        } else if (e['party'] === p) {
          const at = this.memberPos(e['slot'] as number);
          this.float(at.x, at.y - at.size * 0.9, `-${amount}`, '#ff7b86', 15, 0.9);
        }
      } else if (fx === 'healNumber' && e['party'] === p && (e['amount'] as number) > 0) {
        const at = this.memberPos(e['slot'] as number);
        this.float(at.x, at.y - at.size * 0.9, `+${e['amount'] as number}`, '#8fe0a8', 15, 0.9);
      } else if (fx === 'lunge' && e['party'] === p) this.lunge[`m${e['slot'] as number}`] = 0.18;
      else if (fx === 'enemyLunge') this.lunge[`e${e['enemy'] as number}`] = 0.22;
      else if (fx === 'callout' && e['party'] === p && typeof e['name'] === 'string') {
        const at = this.memberPos((e['slot'] as number) ?? 0);
        this.float(at.x, at.y - at.size * 1.05, e['name'], '#e9b45c', 12, 1.1);
      } else if (fx === 'zenithFlash') {
        if (e['party'] === p) { this.flash = 0.35; this.flashColor = '#fff3cf'; this.banner = { text: String(e['name'] ?? ''), age: 0 }; }
      } else if (fx === 'conjunctionLines' && e['party'] === p) { this.lines = 0.9; this.flash = 0.5; this.flashColor = '#ffffff'; this.banner = { text: `Conjunction x${e['links'] as number}`, age: 0 }; }
      else if (fx === 'shake') { this.shake = 0.4; this.flash = 0.25; this.flashColor = '#d2434f'; }
      else if (fx === 'cancelBurst') this.banner = { text: 'Cancelled!', age: 0 };
      else if (fx === 'modeBanner') {
        const text = e.type === 'modeChanged' ? `${s.enemies[e['enemy'] as number]?.name ?? ''}: ${String(e['mode'])}` : e.type === 'partyWiped' ? `Party ${(e['party'] as number) + 1} has fallen` : e.type === 'controlPassed' ? `You now lead party ${(e['party'] as number) + 1}` : e.type === 'summoned' ? `${String(e['name'])} appears` : 'The enemy changes';
        this.banner = { text, age: 0 };
      } else if (fx === 'statusTag' && e.type === 'statusRoll' && e['landed'] === true && typeof e['enemy'] === 'number' && e['party'] === p) {
        const en = s.enemies[e['enemy']]; if (en) { const at = this.enemyPos(s, en); this.float(at.x, at.y - at.size * 1.0, String(e['kind']), '#c9a8ff', 11, 1.0); }
      } else if (fx === 'missTag' && e['miss'] === true) {
        if (typeof e['enemy'] === 'number') { const en = s.enemies[e['enemy']]; if (en) { const at = this.enemyPos(s, en); this.float(at.x - at.size * 0.6, at.y - at.size * 0.6, 'miss', '#9aa3d0', 12, 0.8); } }
      }
    }
    if (this.floaters.length > 60) this.floaters.splice(0, this.floaters.length - 60);
  }
  private float(x: number, y: number, text: string, color: string, size: number, life: number): void {
    this.floaters.push({ x, y, text, color, size, age: 0, life });
  }

  draw(s: State, dt: number, focus: boolean, selected: number): void {
    const c = this.ctx, w = this.w, h = this.h;
    this.t += dt;
    c.save();
    if (this.shake > 0) { this.shake -= dt; c.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8); }
    // backdrop
    const road = image('road');
    if (road) {
      const k = Math.max(w / road.naturalWidth, h / road.naturalHeight);
      c.drawImage(road, (w - road.naturalWidth * k) / 2, (h - road.naturalHeight * k) / 2, road.naturalWidth * k, road.naturalHeight * k);
      c.fillStyle = 'rgba(10,13,36,0.25)'; c.fillRect(0, 0, w, h);
    } else {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b0e26'); g.addColorStop(0.6, '#1b2150'); g.addColorStop(1, '#2a2f55');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    const p = s.parties[s.controlled]!;
    const members = front(p);
    // conjunction lines between the party's members
    if (this.lines > 0) {
      this.lines -= dt;
      c.strokeStyle = `rgba(255,255,255,${Math.min(1, this.lines * 2)})`; c.lineWidth = 2; c.beginPath();
      members.forEach((m, i) => { const at = this.memberPos(m.slot); if (i === 0) c.moveTo(at.x, at.y - at.size * 0.5); else c.lineTo(at.x, at.y - at.size * 0.5); });
      c.stroke();
    }
    // cast line from each casting enemy toward the party (the omen being inked)
    for (const e of s.enemies) {
      const cast = query.cast(s, content, e); if (!cast || e.dead) continue;
      const from = this.enemyPos(s, e), to = this.memberPos(1);
      const k = cast.fraction;
      c.strokeStyle = '#d2434f'; c.lineWidth = 3; c.setLineDash([10, 6]); c.beginPath();
      c.moveTo(from.x - from.size * 0.3, from.y - from.size * 0.5);
      c.lineTo(from.x - from.size * 0.3 + (to.x - from.x + from.size * 0.3) * k, from.y - from.size * 0.5 + (to.y - to.size * 0.5 - from.y + from.size * 0.5) * k);
      c.stroke(); c.setLineDash([]);
    }
    // units, back to front
    const drawables: { y: number; draw: () => void }[] = [];
    for (const m of members) { const at = this.memberPos(m.slot); drawables.push({ y: at.y, draw: () => this.drawMember(s, m, at, m.slot === selected) }); }
    this.enemyRects = s.enemies.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
    for (const e of s.enemies) {
      const at = this.enemyPos(s, e);
      this.enemyRects[e.index] = { x: at.x - at.size * 0.55, y: at.y - at.size, w: at.size * 1.1, h: at.size * 1.05 };
      if (!e.dead) drawables.push({ y: at.y, draw: () => this.drawEnemy(s, e, at, p.target === e.index) });
    }
    drawables.sort((a, b) => a.y - b.y).forEach((d) => d.draw());
    // floaters
    c.textAlign = 'center'; c.textBaseline = 'middle';
    this.floaters = this.floaters.filter((f) => (f.age += dt) < f.life);
    for (const f of this.floaters) {
      const k = f.age / f.life;
      c.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      c.font = `700 ${f.size}px Georgia, 'Times New Roman', serif`;
      c.lineWidth = 3; c.strokeStyle = 'rgba(8,10,30,0.85)'; c.strokeText(f.text, f.x, f.y - k * 26);
      c.fillStyle = f.color; c.fillText(f.text, f.x, f.y - k * 26);
    }
    c.globalAlpha = 1;
    if (this.flash > 0) { this.flash -= dt; c.fillStyle = this.flashColor; c.globalAlpha = Math.max(0, Math.min(0.45, this.flash)); c.fillRect(0, 0, w, h); c.globalAlpha = 1; }
    if ((this.banner.age += dt) < 1.4 && this.banner.text) {
      c.globalAlpha = this.banner.age < 1 ? 1 : 1 - (this.banner.age - 1) / 0.4;
      c.font = `700 ${Math.round(Math.min(26, w / 15))}px Georgia, 'Times New Roman', serif`;
      c.lineWidth = 4; c.strokeStyle = 'rgba(8,10,30,0.9)'; c.strokeText(this.banner.text, w / 2, h * 0.16);
      c.fillStyle = '#efe6cf'; c.fillText(this.banner.text, w / 2, h * 0.16); c.globalAlpha = 1;
    }
    if (focus) {
      c.strokeStyle = 'rgba(233,180,92,0.8)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, w - 3, h - 3);
      c.font = `700 11px Georgia, serif`; c.textAlign = 'left'; c.fillStyle = '#e9b45c'; c.fillText('FOCUS', 8, 12);
    }
    c.restore();
  }

  private token(x: number, y: number, size: number, color: string, label: string, round: boolean): void {
    const c = this.ctx, r = size * 0.36;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(x, y, r * 0.9, r * 0.25, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#141a40'; c.strokeStyle = color; c.lineWidth = 3;
    c.beginPath();
    if (round) c.arc(x, y - size * 0.5, r, 0, Math.PI * 2);
    else { for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i + Math.PI / 6; const px = x + Math.cos(a) * r * 1.1, py = y - size * 0.5 + Math.sin(a) * r * 1.1; if (i === 0) c.moveTo(px, py); else c.lineTo(px, py); } c.closePath(); }
    c.fill(); c.stroke();
    c.fillStyle = color; c.font = `700 ${Math.round(r * 0.95)}px Georgia, 'Times New Roman', serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(label, x, y - size * 0.5 + 1);
  }
  private sprite(id: string, x: number, y: number, size: number): boolean {
    const img = image(id); if (!img) return false;
    const c = this.ctx, k = size / img.naturalHeight;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(x, y, size * 0.3, size * 0.07, 0, 0, Math.PI * 2); c.fill();
    c.drawImage(img, x - (img.naturalWidth * k) / 2, y - size, img.naturalWidth * k, size);
    return true;
  }
  private drawMember(s: State, m: Member, at: { x: number; y: number; size: number }, selected: boolean): void {
    const c = this.ctx;
    const l = this.lunge[`m${m.slot}`] ?? 0; if (l > 0) this.lunge[`m${m.slot}`] = l - 1 / 60;
    const x = at.x + (l > 0 ? Math.sin((l / 0.18) * Math.PI) * at.size * 0.25 : 0);
    const bob = Math.sin(this.t * 2 + m.slot) * 1.5;
    if (selected) { c.strokeStyle = '#e9b45c'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, at.y, at.size * 0.36, at.size * 0.1, 0, 0, Math.PI * 2); c.stroke(); }
    if (!this.sprite(m.uid, x, at.y + bob, at.size)) this.token(x, at.y + bob, at.size, ELEMENT_COLOR[m.element], m.name[0] ?? '?', true);
    if (m.hold && m.bar >= s.tuning['zenith.barMax']!) { // a held Zenith pulses slowly
      c.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * Math.sin(this.t * 4)})`; c.lineWidth = 2;
      c.beginPath(); c.arc(x, at.y - at.size * 0.5, at.size * 0.48, 0, Math.PI * 2); c.stroke();
    }
  }
  private drawEnemy(s: State, e: Enemy, at: { x: number; y: number; size: number }, targeted: boolean): void {
    const c = this.ctx;
    const l = this.lunge[`e${e.index}`] ?? 0; if (l > 0) this.lunge[`e${e.index}`] = l - 1 / 60;
    const x = at.x - (l > 0 ? Math.sin((l / 0.22) * Math.PI) * at.size * 0.2 : 0);
    if (e.mode === 'eclipsed') c.globalAlpha = 0.6;
    if (!this.sprite(e.id, x, at.y, at.size)) this.token(x, at.y, at.size, ELEMENT_COLOR[e.element], e.name[0] ?? '?', false);
    c.globalAlpha = 1;
    if (e.mode === 'ascendant') { c.strokeStyle = `rgba(224,112,58,${0.6 + 0.3 * Math.sin(this.t * 6)})`; c.lineWidth = 3; c.beginPath(); c.arc(x, at.y - at.size * 0.5, at.size * 0.5, 0, Math.PI * 2); c.stroke(); }
    if (targeted && s.enemies.filter((q) => !q.dead).length > 1) {
      c.fillStyle = '#e9b45c'; c.beginPath(); const ty = at.y - at.size * 1.02 + Math.sin(this.t * 5) * 2;
      c.moveTo(x - 7, ty - 10); c.lineTo(x + 7, ty - 10); c.lineTo(x, ty); c.closePath(); c.fill();
    }
  }
}
