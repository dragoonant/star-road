import './base.css';
import './app.css';
import { App } from './client/app';

const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.matches('input, textarea, select') || t.isContentEditable);
for (const type of ['selectstart', 'contextmenu'] as const) document.addEventListener(type, (e) => { if (!typing(e.target)) e.preventDefault(); });

const app = new App(document.getElementById('root')!);
(window as unknown as Record<string, unknown>)['__starroad'] = app.hook();
