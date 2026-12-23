import { CARS } from './names';
import { ICONS } from './cars/icons';
import { infoOf } from './garage';
import { active } from './orders';
import { save } from './save';
import { size, upright } from './size';

/** 首頁：收藏的車、接委託、商店。握把上的車由 main.ts 換 */
export function buildHome(on: { pick(key: string): void; start(): void; mail(): void; shop(): void }) {
  const root = document.getElementById('home')!, find = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const title = find('h1'), deck = find('.deck'), name = find('.name b'), kind = find('.name span'), mark = find('.name em'), row = find('.cars'), go = find<HTMLButtonElement>('.go'), mail = find<HTMLButtonElement>('.mail'), shop = find<HTMLButtonElement>('.shop'), money = find('.money'), lead = find('.lead'); let at = '', shown = true;
  function paint() {
    money.textContent = `NT$ ${save.money}`; const o = active(), n = save.orders.filter((q) => q.state === 'mail').length; mail.replaceChildren(o ? '繼續委託' : '接委託'); if (!o && n) { const b = document.createElement('i'); b.textContent = String(n); mail.append(b); }
    const news = save.done === 0; lead.textContent = o ? `桌上有${o.who}的委託，還沒交件` : news ? '第一次玩？先按「接委託」，客人會把車寄給你改' : save.done < 3 ? '接委託賺錢，買漆和輪框來改自己的車' : ''; lead.hidden = !lead.textContent; mail.classList.toggle('next', !!o || (news && n > 0)); deck.classList.toggle('first', news); mail.classList.toggle('accent', news); mail.classList.toggle('line', !news); go.classList.toggle('accent', !news); go.classList.toggle('line', news); // 第一次來，最顯眼的那顆是接委託
    row.replaceChildren(...save.shelf.map((key) => {
      const it = save.items[key], c = infoOf(key), b = document.createElement('button'), r = it.best; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(key === at)); b.tabIndex = key === at ? 0 : -1; b.setAttribute('aria-label', `${c.name} ${c.kind}${r ? `，最佳 ${r.grade}` : ''}`);
      if (ICONS[c.id] && !c.file) b.innerHTML = `<svg viewBox="0 0 100 52.2" aria-hidden="true"><path d="${ICONS[c.id]}"/></svg>`; else { const t = document.createElement('small'); t.textContent = c.name; b.append(t); }
      const g = document.createElement('i'); g.textContent = r?.grade ?? ''; b.append(g); b.onclick = () => on.pick(key); return b;
    }));
    if (!save.items[at]) return; const c = infoOf(at), r = save.items[at].best; name.textContent = c.name; kind.textContent = c.kind; mark.textContent = r?.grade ?? ''; mark.hidden = !r;
  }
  go.onclick = () => on.start(); mail.onclick = () => on.mail(); shop.onclick = () => on.shop();
  addEventListener('keydown', (e) => {
    if (!shown || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open], .page:not([hidden])')) return; const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], l = save.shelf;
    if (step && !(e.target as Element).closest('#dbg')) { e.preventDefault(); const k = l[(l.indexOf(at) + step + l.length) % l.length]; on.pick(k); if (row.contains(document.activeElement)) (row.children[l.indexOf(k)] as HTMLElement).focus(); }
    else if (e.key === 'Enter' && !go.disabled && (!(e.target instanceof HTMLButtonElement) || row.contains(e.target))) { e.preventDefault(); on.start(); }
  });
  return {
    select(key: string) { const x = row.scrollLeft; at = key; paint(); row.scrollLeft = x; (row.querySelector('[aria-checked=true]') as HTMLElement | null)?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); },
    show(v: boolean) { shown = v; root.classList.toggle('off', !v); root.inert = !v; if (v) paint(); }, paint,
    ready() { go.disabled = mail.disabled = shop.disabled = false; go.textContent = '改這台'; },
    broken() { kind.textContent = '這台車讀不進來'; go.disabled = true; },
    /** 留給車的空位（px）：直式在標題和車單中間，橫式在右邊 */
    room() { const a = title.getBoundingClientRect(), b = deck.getBoundingClientRect(); return upright() ? { x: 0, y: a.bottom, w: size.w, h: b.top - a.bottom } : { x: b.right, y: 0, w: size.w - b.right, h: size.safe }; },
  };
}
export const modelIndex = (id: string) => CARS.findIndex((c) => c.id === id);
