import { ICONS } from './cars/icons';
import { CARS } from './names';
import { best } from './records';
import { modOfCar } from './mod/state';

/** 首頁的字和按鈕：選車、開始。握把上的車由 main.ts 換 */
export function buildHome(on: { pick(i: number): void; start(): void }) {
  const root = document.getElementById('home')!, find = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const title = find('h1'), deck = find('.deck'), name = find('.name b'), kind = find('.name span'), mark = find('.name em'), row = find('.cars'), go = find<HTMLButtonElement>('.go');
  let at = 0, shown = true;

  const items = CARS.map((c, i) => {
    const b = document.createElement('button'); b.setAttribute('role', 'radio');
    // 自己加的車沒有小圖，直接寫車名
    if (ICONS[c.id] && !c.file) b.innerHTML = `<svg viewBox="0 0 100 52.2" aria-hidden="true"><path d="${ICONS[c.id]}"/></svg>`;
    else { const t = document.createElement('small'); t.textContent = c.name; b.append(t); }
    b.append(document.createElement('i')); b.onclick = () => on.pick(i);
    row.append(b); return b;
  });
  function paint() {
    items.forEach((b, i) => {
      const r = best(CARS[i].id), on = i === at;
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; b.lastElementChild!.textContent = r?.grade ?? '';
      b.setAttribute('aria-label', `${CARS[i].name} ${CARS[i].kind}${r ? `，最佳 ${r.grade} ${r.score} 分` : ''}`);
    });
    const r = best(CARS[at].id); name.textContent = CARS[at].name; kind.textContent = CARS[at].kind;
    mark.textContent = r?.grade ?? ''; mark.setAttribute('aria-label', r ? `最佳 ${r.grade}` : ''); mark.hidden = !r;
  }
  paint();

  go.onclick = () => on.start();
  addEventListener('keydown', (e) => {
    if (!shown || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (step && !(e.target as Element).closest('#dbg')) { e.preventDefault(); const i = (at + step + CARS.length) % CARS.length; on.pick(i); if (row.contains(document.activeElement)) items[i].focus(); }
    else if (e.key === 'Enter' && !go.disabled && (!(e.target instanceof HTMLButtonElement) || row.contains(e.target))) { e.preventDefault(); on.start(); } // 選好車直接按 Enter 就開始
  });

  return {
    select(i: number) { at = i; paint(); },
    show(v: boolean) { shown = v; root.classList.toggle('off', !v); root.inert = !v; if (v) paint(); },
    ready() { go.disabled = false; go.textContent = CARS[at].mod ? (modOfCar(CARS[at].id) ? '繼續改裝' : '開始改裝') : '開始噴漆'; },
    /** 自己加的模型讀不進來 */
    broken() { kind.textContent = '這台車讀不進來'; go.disabled = true; },
    /** 留給車的空位（px）：直式在標題和車單中間，橫式在右邊 */
    room() {
      const a = title.getBoundingClientRect(), b = deck.getBoundingClientRect();
      return innerWidth / innerHeight < 0.9 ? { x: 0, y: a.bottom, w: innerWidth, h: b.top - a.bottom } : { x: b.right, y: 0, w: innerWidth - b.right, h: innerHeight };
    },
  };
}
