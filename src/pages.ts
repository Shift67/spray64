import { canSvg, fuelOf, fuelText, isLow } from './booth';
import { CAN } from './cans';
import { DECALS, sheet } from './decals';
import { SHOP, buy, has, priceOf, sell, sellPrice } from './economy';
import { CAN_USE, SHOP_USE } from './guide';
import { ICONS } from './cars/icons';
import { CARS, PART_NAMES } from './names';
import { active, describe, done, isFull, type Order } from './orders';
import { commit, save } from './save';
import { TEXT } from './text';

const tx = TEXT.page;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const btn = (text: string, cls: string, fn: () => void) => { const b = el('button', cls, text); b.onclick = fn; return b; };
export const nameOf = (id: string) => CAN[id]?.name ?? DECALS[id]?.name ?? PART_NAMES[id] ?? CARS.find((c) => c.id === id)?.name ?? id;

/** 商店、倉庫、信箱、紙條：都是 HTML，蓋在畫面上 */
export function buildPages(on: { thumb(id: string): string; car(model: string): void; accept(o: Order): void; money(): void; pop(): void; close(): void }) {
  const page = document.getElementById('page')!, note = document.getElementById('note') as HTMLDialogElement, pin = document.getElementById('pin') as HTMLButtonElement; let tab = 'cans', mode: 'shop' | 'store' = 'shop';
  const pic = (id: string) => { const b = el('div', 'pic'); if (CAN[id]) { b.innerHTML = canSvg(CAN[id], has(id) > 0 ? fuelOf(id).left : 1, false); b.classList.toggle('low', has(id) > 0 && isLow(id)); } else if (DECALS[id]) { const i = el('img', 'flat'); i.src = sheet(id).url; i.alt = ''; b.append(i); } else if (ICONS[id]) b.innerHTML = `<svg class="car" viewBox="0 0 100 52.2"><path d="${ICONS[id]}"/></svg>`; else { const i = el('img'); i.src = on.thumb(id === 'old' ? 'steel' : id); i.alt = ''; b.append(i); } return b; };
  const head = (title: string, ...more: HTMLElement[]) => { const h = el('header'); h.append(btn(tx.shut, 'line', () => close()), el('h2', '', title), ...more); return h; };
  const open = (...kids: HTMLElement[]) => { page.replaceChildren(...kids); page.hidden = false; };
  function close() { page.hidden = true; on.close(); }
  function shop(m: typeof mode = mode) {
    mode = m; const top = page.querySelector('.list')?.scrollTop ?? 0, cash = el('b', 'cash', `NT$ ${save.money}`), tabs = el('nav'), list = el('div', `list ${mode}`);
    const sw = el('div', 'switch'); for (const [k, t] of [['shop', tx.shop], ['store', tx.store]] as const) { const b = btn(t, 'chip', () => { page.replaceChildren(); shop(k); }); b.setAttribute('aria-pressed', String(k === mode)); sw.append(b); }
    if (mode === 'shop') { for (const s of SHOP) { const b = btn(s.name, 'chip', () => { tab = s.id; page.replaceChildren(); shop(); }); b.setAttribute('aria-pressed', String(s.id === tab)); tabs.append(b); }
      for (const id of SHOP.find((s) => s.id === tab)!.items) {
        const car = tab === 'cars', n = car ? save.shelf.filter((k) => save.items[k].model === id).length : has(id), p = priceOf(id), row = el('div', 'item'), t = el('div', 'txt'); t.append(el('b', '', nameOf(id)), el('small', '', `${(CAN[id]?.kind !== 'solid' ? CAN_USE[CAN[id]?.kind] : CAN[id].type) ?? CARS.find((c) => c.id === id)?.kind ?? ''}${n && !CAN[id] ? `${car ? tx.comma : ''}${tx.own(n)}` : ''}`)); if (n && CAN[id]) t.append(el('small', isLow(id) ? 'left low' : 'left', fuelText(id)));
        const b = btn(`$${p}`, 'accent', () => { if (car) { if (save.money < p) return; save.money -= p; on.car(id); } else if (!buy(id)) return; commit(); on.pop(); on.money(); shop(); }); b.disabled = save.money < p; b.setAttribute('aria-label', tx.buy(nameOf(id), p)); row.append(pic(id), t, b); list.append(row);
      } } else {
      const boards: [string, string[]][] = [[tx.cars, save.shelf.map((k) => `@${k}`)], [tx.shelf.cans, SHOP[0].items.filter((i) => has(i) > 0)], [tx.shelf.rims, [...SHOP[1].items, 'old'].filter((i) => has(i) > 0)], [tx.shelf.aero, Object.keys(PART_NAMES).filter((i) => has(i) > 0 && !SHOP[1].items.includes(i) && i !== 'old')], [tx.shelf.decals, SHOP[3].items.filter((i) => has(i) > 0)]];
      for (const [name, ids] of boards) { const b = el('section', 'board'), r = el('div', 'things'); b.append(r, el('h3', '', name)); for (const q of ids) { const key = q[0] === '@' ? q.slice(1) : '', id = key ? save.items[key].model : q, t = el('div', 'thing'); t.append(pic(id), el('small', '', nameOf(id))); if (key) { const g = save.items[key].best?.grade; if (g) t.append(el('em', '', g)); } else { const n = has(id); t.append(CAN[id] ? el('small', isLow(id) ? 'left low' : 'left', fuelText(id)) : el('em', '', `×${n}`)); if (!CAN[id]) { const s = btn(tx.sell(sellPrice(id)), 'chip', () => { if (sell(id)) { commit(); on.pop(); on.money(); shop(); } }); t.append(s); } } r.append(t); } if (!ids.length) r.append(el('small', 'none', tx.empty)); list.append(b); }
    }
    open(head('', sw, cash), ...(mode === 'shop' ? [tabs, el('p', 'use', SHOP_USE[tab])] : [el('p', 'use', tx.storeTip)]), list); page.setAttribute('aria-label', mode === 'shop' ? tx.shop : tx.storeLabel); list.scrollTop = top;
  }
  function mail() {
    const list = el('div', 'list mailbox'); for (const o of save.orders.filter((q) => q.state === 'mail')) {
      const c = el('article', 'letter'), names = o.models.map((m) => nameOf(m)).join(TEXT.ui.and), need = o.tasks.filter((k) => k.id && k.id !== 'wheels' && !(o.gave[k.id] > 0)); c.append(el('h3', '', o.title), el('p', 'from', tx.from(o.who, names)), el('p', 'words', tx.words(o.letter))); const ul = el('ul'); for (const k of [...new Set(o.tasks.map(describe))]) ul.append(el('li', '', k)); c.append(ul);
      const lack = need.filter((k) => has(k.id) <= 0), listOf = (l: typeof need) => [...new Set(l.map((k) => nameOf(k.id)))].join(TEXT.ui.and), foot = el('div', 'foot2'); c.append(el('p', 'mat', isFull(o) ? tx.allGiven : tx.need(listOf(need), listOf(lack)))); foot.append(el('b', '', tx.pay(o.pay)), btn(tx.take, o.bare ? 'accent next' : 'accent', () => { page.hidden = true; on.accept(o); })); c.append(foot); list.append(c);
    }
    open(head(tx.mail), el('p', 'use', save.orders.some((q) => q.state === 'mail') ? tx.mailTip : tx.noMail), list); page.setAttribute('aria-label', tx.mail);
  }
  /** 手寫紙條：做完的劃掉。acts 是下面的按鈕 */
  function paper(o: Order, acts: [string, string, () => void][], shut?: () => void) {
    const box = el('div', 'paper'); box.append(el('p', 'words', o.letter)); o.models.forEach((m, i) => { if (o.models.length > 1) box.append(el('h3', '', `${i + 1}. ${nameOf(m)}`)); else box.append(el('h3', '', nameOf(m))); const ul = el('ul'); for (const k of o.tasks.filter((q) => q.car === i)) { const li = el('li', o.state === 'work' && done(o, k) ? 'did' : '', describe(k)); ul.append(li); } box.append(ul); });
    const gave = Object.entries(o.gave).map(([id, n]) => `${nameOf(id)}${n > 1 ? `×${n}` : ''}`); if (gave.length) box.append(el('p', '', tx.gave(gave.join(TEXT.ui.and)))); if (o.oldBack) box.append(el('p', '', tx.oldBack)); box.append(el('p', 'sign', `— ${o.who}`));
    const foot = el('div', 'acts'); for (const [t, cls, fn] of acts) foot.append(btn(t, cls, () => { note.onclose = null; note.close(); fn(); })); note.replaceChildren(box, foot); note.onclose = () => shut?.(); if (!note.open) note.showModal();
  }
  note.addEventListener('click', (e) => { if (e.target === note) note.close(); });
  return { shop, mail, paper, close, get open() { return !page.hidden; }, hide() { page.hidden = true; }, pin(o: Order | null, show: () => void) { pin.hidden = !o; if (o) { const n = o.tasks.filter((k) => done(o, k)).length; pin.textContent = tx.pin(n, o.tasks.length); pin.onclick = show; } }, active };
}
