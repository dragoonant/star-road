// M1 debug page: a plain text view of the sim, to try the rules before the real battle screen exists (M2).
// Every number shown comes from the state or query.* (ARCH-4).
import './base.css';
import './app.css';
import { advance, content, createBattle, DEFAULT_BEHAVIOR, front, legalCommands, query, tn } from './engine/index';
import type { Command, GameEvent, State } from './engine/index';

const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.matches('input, textarea, select') || t.isContentEditable);
for (const type of ['selectstart', 'contextmenu'] as const) document.addEventListener(type, (e) => { if (!typing(e.target)) e.preventDefault(); });

const root = document.getElementById('root')!;
let s: State;
let pending: Command[] = [];
let feed: string[] = [];
let speed = 1;
let paused = false;

function start(encounterId: string): void {
  const raid = content.encounters[encounterId]?.kind === 'raid';
  s = createBattle({
    encounterId, seed: (Math.random() * 2 ** 31) | 0,
    parties: raid
      ? [{ members: ['ishara', 'maelis', 'oren', 'kestrel'], main: 'forge', subs: ['cupbearer', 'archer'] }, { members: ['aurelle', 'vesk', 'junia', 'dob'], main: 'shieldbearer', behavior: DEFAULT_BEHAVIOR }]
      : [{ members: ['ishara', 'maelis', 'oren', 'kestrel', 'aurelle', 'vesk'], main: 'forge', subs: ['cupbearer', 'archer', 'shieldbearer'] }],
  });
  pending = []; feed = [];
}

function describe(e: GameEvent): string | null {
  const who = (p: unknown, slot: unknown): string => front(s.parties[p as number]!).find((m) => m.slot === slot)?.name ?? `P${p}`;
  switch (e.type) {
    case 'skillUsed': return `P${e.party} ${e.name}`;
    case 'zenith': return `P${e.party} ZENITH ${e.name}`;
    case 'conjunction': return `P${e.party} CONJUNCTION x${e.links}`;
    case 'damage': return e.src === 'conjunction' || e.src === 'zenith' ? `  ${e.amount} ${e.src}` : e.side === 'party' && e.party === s.controlled ? `  ${who(e.party, e.slot)} takes ${e.amount}` : null;
    case 'castStarted': return `!! ${s.enemies[e.enemy as number]!.name} begins ${e.name}`;
    case 'specialCancelled': return `** ${e.special} cancelled by P${e.party}`;
    case 'specialResolved': return `!! ${e.name} lands`;
    case 'modeChanged': return `~~ ${s.enemies[e.enemy as number]!.name} is ${e.mode}`;
    case 'knockedOut': return `xx ${e.uid} is down`;
    case 'trigger': return `~~ phase ${e.phase}`;
    case 'commandRejected': return `(no: ${e.reason})`;
    case 'battleOver': return `== ${e.result}: ${e.reason}`;
    default: return null;
  }
}

function step(n: number): void {
  for (let i = 0; i < n && !s.over; i++) {
    const r = advance(s, pending);
    pending = [];
    for (const e of r.events) { const line = describe(e); if (line) feed.push(line); }
    s = r.state;
  }
  feed = feed.slice(-14);
}

const bar = (frac: number, w = 12): string => '#'.repeat(Math.round(Math.max(0, Math.min(1, frac)) * w)).padEnd(w, '.');
const btn = (label: string, cmd: Command | null, cls = ''): string => `<button class="${cls}" ${cmd ? `data-cmd='${JSON.stringify(cmd)}'` : 'disabled'}>${label}</button>`;

function render(): void {
  const p = s.parties[s.controlled]!;
  const legal = new Set(legalCommands(s, s.controlled).map((c) => JSON.stringify(c)));
  const ok = (c: Command): Command | null => (legal.has(JSON.stringify(c)) ? c : null);
  const enemies = s.enemies.map((e) => {
    const cast = query.cast(s, content, e);
    const mode = query.mode(s, e);
    return `<div class="unit ${e.dead ? 'dead' : ''} ${p.target === e.index ? 'target' : ''}">${btn(e.name, ok({ type: 'setTarget', enemy: e.index }), 'name')}
      <pre>HP   ${bar(e.hp / e.maxHp, 24)} ${e.hp}\nACT  ${bar(e.gauge / tn(s, 'atb.gaugeMax'))}  omens ${'o'.repeat(e.pips)}${'-'.repeat(e.maxPips - e.pips)}  ${e.element}${e.modeMax ? `\nMODE ${bar(mode.fraction)}  ${mode.mode}${mode.secondsLeft ? ` ${mode.secondsLeft.toFixed(0)}s` : ''}` : ''}${cast ? `\nCAST ${bar(cast.fraction)}  ${cast.name} in ${cast.secondsLeft.toFixed(1)}s${cast.cancelKind ? `  cancel: ${cast.progress}/${cast.need} ${cast.cancelKind}` : ''}` : ''}</pre></div>`;
  }).join('');
  const members = front(p).map((m) => {
    const d = content.units[m.uid]!;
    const skills = d.skills.map((sk, i) => {
      const cd = query.cooldownSec(s, m, i);
      return btn(`${sk.name}${cd > 0 ? ` ${cd.toFixed(0)}s` : ''}${m.queued === i ? ' (queued)' : ''}`, ok({ type: 'useSkill', slot: m.slot, skill: i }), sk.kind);
    }).join('');
    const z = query.zenithPreview(s, content, s.controlled, m.slot);
    return `<div class="unit"><b>${m.name}</b> <i>${m.element}</i>
      <pre>HP  ${bar(m.hp / m.maxHp)} ${m.hp}/${m.maxHp}\nACT ${bar(m.gauge / tn(s, 'atb.gaugeMax'))}\nZEN ${bar(m.bar / tn(s, 'zenith.barMax'))} ${m.bar}%${m.hold ? ' HOLD' : ''}  ${z ? `(${z.damage})` : ''}\n${m.effects.map((e) => e.kind).join(' ')}</pre>
      ${skills}${btn(m.hold ? 'Stop holding' : 'Hold Zenith', ok({ type: 'setHold', slot: m.slot, on: !m.hold }))}</div>`;
  }).join('');
  const others = s.parties.filter((q) => q.index !== s.controlled).map((q) => `<pre>Party ${q.index} (${q.behavior.zenith}): ${front(q).map((m) => `${m.name.split(' ')[0]} ${Math.round((100 * m.hp) / m.maxHp)}%`).join(', ') || 'wiped'}   damage ${q.stats.damage}</pre>`).join('');
  const win = query.window(s, s.controlled);
  root.innerHTML = `<main class="dbg">
    <header><b>STAR-ROAD</b> debug battle &nbsp; ${Object.values(content.encounters).map((e) => `<button data-enc="${e.id}">${e.name}</button>`).join('')}
      <button data-speed="0.25">0.25x</button><button data-speed="1">1x</button><button data-speed="4">4x</button><button data-pause="1">${paused ? 'Resume' : 'Pause'}</button>
      <span>${query.elapsedSec(s).toFixed(1)}s, ${query.timeLeftSec(s).toFixed(0)}s left ${s.over ? `&nbsp; <b>${s.over.toUpperCase()}</b>` : ''}</span></header>
    <section class="row">${enemies}</section>
    <section class="row">${members}</section>
    <section class="cmds">${btn(`RELEASE (${query.heldCount(s, s.controlled)} held)`, ok({ type: 'releaseZenith' }), 'big')}${btn('Hold all', { type: 'setHold', on: true })}${btn('Hold none', { type: 'setHold', on: false })}
      ${p.constellations.map((k, i) => (k.id ? btn(`${content.constellations[k.id]!.name}${k.cd ? ` ${((k.cd * tn(s, 'time.tickMs')) / 1000).toFixed(0)}s` : ''}`, ok({ type: 'invoke', index: i })) : '')).join('')}
      ${win ? `<span>Conjunction window: ${win.links} link(s), ${win.secondsLeft.toFixed(1)}s</span>` : ''}</section>
    ${others}<pre class="feed">${feed.join('\n')}</pre></main>`;
}

root.addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest('button');
  if (!t) return;
  if (t.dataset['cmd']) pending.push(JSON.parse(t.dataset['cmd']) as Command);
  if (t.dataset['enc']) start(t.dataset['enc']);
  if (t.dataset['speed']) speed = Number(t.dataset['speed']);
  if (t.dataset['pause']) paused = !paused;
  render();
});

start('quest-jackals');
render();
let last = performance.now(), acc = 0;
function frame(now: number): void {
  const tick = tn(s, 'time.tickMs');
  acc += Math.min(250, now - last) * (paused ? 0 : speed);
  last = now;
  const n = Math.floor(acc / tick);
  if (n > 0) { acc -= n * tick; step(n); render(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Deterministic test hook (ARCH-9): step the sim by seconds and draw one frame.
(window as unknown as Record<string, unknown>)['__starroad'] = {
  advance(sec: number): void { step(Math.round((sec * 1000) / tn(s, 'time.tickMs'))); render(); },
  state: (): State => s,
  command(c: Command): void { pending.push(c); },
  pause(on: boolean): void { paused = on; },
};
