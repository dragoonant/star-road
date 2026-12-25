import './base.css';
import './app.css';

// Rule 24: a long press never selects text or pops a callout, except where someone types.
const typing = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.matches('input, textarea, select') || t.isContentEditable);
for (const type of ['selectstart', 'contextmenu'] as const) {
  document.addEventListener(type, (e) => {
    if (!typing(e.target)) e.preventDefault();
  });
}

const root = document.getElementById('root');
if (root) {
  root.innerHTML = `
    <main class="title">
      <h1>STAR-ROAD</h1>
      <p class="sub">Working title. Milestone M0: plan, rules spec and tuning data.</p>
      <p class="sub">The first playable battle arrives with M2.</p>
    </main>`;
}
