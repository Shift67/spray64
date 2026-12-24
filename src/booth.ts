import { rem, sideways, size } from './size';
import { say } from './device';
import * as THREE from 'three';
import { CAN, CANS, canAt, type Can } from './cans';
import { DryMark, stillWet } from './drymark';
import { DECALS, Decal, sheet, uprightOn } from './decals';
import { buy, give, has, priceOf } from './economy';
import type { Strip } from './film';
import { CAN_USE } from './guide';
import { isBare } from './garage';
import type { Todo } from './orders';
import type { Painter } from './painter';
import { paintMarks } from './review';
import { commit, save, type Item } from './save';
import type { Sound } from './sound';
import { MAX_STRIPS, PATTERNS, Strips } from './strips';
import { TEXT } from './text';
import { tuning } from './tuning';

type Tool = 'gun' | 'tape' | 'decal' | 'peel';
const tx = TEXT.booth;
const WIDTHS: [string, number][] = [[tx.widths[0], 0.009], [tx.widths[1], 0.024], [tx.widths[2], 0.055]], REACH: [string, number][] = [[tx.reach[0], 9], [tx.reach[1], 13], [tx.reach[2], 23]];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
/** 正在用的這罐剩多少（0..1）、另外還有幾罐沒開 */
export const fuelOf = (id: string) => { const n = has(id), spare = Math.max(0, Math.ceil(n) - 1); return { left: n - spare, spare }; };
export const isLow = (id: string) => { const { left, spare } = fuelOf(id); return !spare && left <= 0.2; };
/** 剩多少，用寫的。噴漆間、商店、倉庫都用這一句 */
export function fuelText(id: string) { const { left, spare } = fuelOf(id), pc = Math.ceil(left * 100); return pc <= 0 ? tx.empty : tx.fuel(pc, spare); }
/** 噴漆罐：瓶身裡漆的高度就是剩多少，標籤寫種類 */
export function canSvg(c: Can, left = 1, label = true) {
  const flat = c.kind === 'clear' ? '#2b2f31' : c.hex, light = parseInt(c.hex.slice(1, 3), 16) * 0.3 + parseInt(c.hex.slice(3, 5), 16) * 0.6 + parseInt(c.hex.slice(5, 7), 16) * 0.1 > 140, ink = c.kind === 'clear' ? '#fff' : light ? '#111' : '#fff';
  return `<svg viewBox="0 0 44 78" aria-hidden="true"><path d="M17 3h10v7H17z" fill="#e8e6e0"/><path d="M12 10h20l4 7H8z" fill="#9a9894"/><path d="M6 17h32v57a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="${flat}"/>${left < 0.985 ? `<path d="M8 21h28v${(54 * (1 - left)).toFixed(1)}H8z" fill="#0b0908"/><path d="M8 ${(20 + 54 * (1 - left)).toFixed(1)}h28v2H8z" fill="#fff" opacity=".6"/>` : ''}<path d="M6 17h32v4H6z" fill="#c9c7c1"/>${c.metal > 0.3 ? `<path d="M11 24h4v49h-4z" fill="#fff" opacity=".45"/>` : c.sheen > 0.6 ? `<path d="M11 24h2.500v49H11z" fill="#fff" opacity=".35"/>` : ''}${label ? `<text x="22" y="67" font-size="12" font-weight="800" text-anchor="middle" fill="${left < 0.25 ? '#fff' : ink}">${c.type}</text>` : ''}</svg>`;
}

export interface Hooks { painter: Painter; strips: Strips; sound: Sound; camera: THREE.PerspectiveCamera; decals: Decal[]; body(): THREE.Object3D; roof(): number; /** 轉到這個角度，看著 at，比整台放得進去時近 k 倍；k 是 0 就看整台 */ look(yaw: number, pitch: number, at: THREE.Vector3 | null, k: number): void; /** 現在有沒有拉近、這個螢幕拉近有沒有差 */ close(): boolean; closer(): boolean; /** 客人要砂質感，橘皮不扣分 */ rough(): boolean; /** 切換看整台；給 true／false 就是指定 */ whole(on?: boolean): void; /** 鍵盤轉車 */ spin(yaw: number, pitch: number): void; hint(kind: 'peel' | 'peel side' | 'spray', x?: number, y?: number): void; /** 這台整台噴一層大約要幾罐 */ need(c: Can): number; ring(x: number, y: number, r: number, hot?: boolean): void; saveFilm(): void; clearFilm(): void; /** 還沒拆就想噴漆：帶去工作桌拆 */ apart(): void; done(): void; todo(painted?: boolean): Todo | null; /** 新手第一張：只有一罐漆、一件事 */ simple(): boolean }
/** 噴漆間：噴漆、貼膠帶、貼水貼。車插在握把上，隨便轉 */
export class Booth {
  tool: Tool = 'gun'; private marks = el('span'); private pullAt = el('div'); item!: Item; get keep() { return this.x.painter.drips.keep; } set keep(k: Uint8Array | null) { this.x.painter.drips.keep = k; } private reach = 1; private width = 1; private strip: { p: THREE.Vector3; n: THREE.Vector3 }[] | null = null;
  private root = document.getElementById('booth')!; private info = el('div', 'info'); private big = el('strong'); private small = el('span'); private runs = el('div', 'runs'); private side = el('div', 'side'); private row = el('div', 'row'); private tabs = el('div', 'tabs'); private say = el('p', 'tip'); private status = el('div', 'status'); private fuel = el('span', 'fuel'); private dry: DryMark; private waiting = '';
  private buttons: Record<string, HTMLButtonElement> = {}; private check = 0; private flash = 0; private closing = false; private sure = 0;
  constructor(private x: Hooks) {
    this.big.className = 'pct'; this.marks.className = 'marks'; this.info.append(this.big, this.small, this.marks); this.pullAt.className = 'pull'; this.pullAt.hidden = true; this.pullAt.innerHTML = '<svg viewBox="0 0 150 60" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke="#0b0908" stroke-width="9"><circle cx="30" cy="30" r="20"/><path d="M56 30h78m-15-14 15 14-15 14"/></g><g stroke="#fff" stroke-width="4"><circle class="tap" cx="30" cy="30" r="20"/><path d="M56 30h78m-15-14 15 14-15 14"/></g></svg>'; this.root.append(this.pullAt); this.runs.innerHTML = '<svg viewBox="0 0 16 22" aria-hidden="true"><path d="M8 0c3 6 7 9 7 14a7 7 0 0 1-14 0C1 9 5 6 8 0z" fill="currentColor"/></svg><b></b>';
    const side = (id: string, text: string, fn: () => void) => { const b = el('button', 'text', text); b.onclick = fn; this.buttons[id] = b; this.side.append(b); };
    side('miss', tx.miss, () => this.miss()); side('whole', tx.whole, () => { this.wide = false; x.whole(); this.check = 0; }); side('undo', tx.undo, () => this.undo());
    for (const [id, text] of Object.entries(tx.tools) as [Tool, string][]) { const b = el('button', 'line', text); b.onclick = () => this.use(id); this.buttons[id] = b; this.tabs.append(b); }
    const ok = el('button', 'accent', tx.done); ok.onclick = () => this.finish(); this.buttons.done = ok; this.tabs.append(ok);
    const foot = el('div', 'foot'); this.dry = new DryMark(x.sound); this.status.append(this.dry.root, this.fuel); foot.append(this.side, this.say, this.status, this.row, this.tabs); this.root.append(this.info, this.runs, foot);
    addEventListener('keydown', (e) => {
      if (this.root.hidden) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); return; }
      if (e.ctrlKey || e.metaKey) return; const turn = ({ ArrowLeft: -20, ArrowRight: 20 } as Record<string, number>)[e.key], far = ({ ArrowUp: 1, ArrowDown: -1 } as Record<string, number>)[e.key]; if (turn) { e.preventDefault(); x.spin(turn, 0); return; }
      if (far && this.tool === 'gun' && !x.simple()) { e.preventDefault(); this.setReach(Math.max(0, Math.min(2, this.reach + far))); return; } if (e.key === '0') { this.buttons.whole.click(); return; } const i = Number(e.key) - 1, c = this.cans()[i]; if (c && this.tool === 'gun') this.pick(c);
    });
  }
  /** 只剩空車殼了嗎。還裝著玻璃和底盤的時候只能貼水貼 */
  private bare = true;
  enter(item: Item, bare = true) { this.item = item; this.bare = bare; this.closing = false; this.wide = false; this.at2 = null; this.flash = 0; this.reach = 1; this.x.painter.cm = REACH[1][1]; this.shown = 0; const p = this.x.painter; if (CAN[save.can]) p.can = CAN[save.can]; if (has(p.can.id) <= 0) p.can = CANS.find((c) => has(c.id) > 0) ?? CANS[0]; const only = this.x.simple(), want = this.x.todo()?.can; if (only && want) p.can = CAN[want]; for (const k of ['tape', 'decal', 'gun']) this.buttons[k].hidden = only; this.runs.hidden = true; this.root.hidden = false; this.picked = false; this.waiting = ''; this.dry.reset(); this.use(bare ? 'gun' : 'decal'); this.check = 0; if (bare && !save.seen.spray) { save.seen.spray = 1; this.x.hint('spray'); } }
  /** 右上角問號要講哪一種 */
  get topic() { return this.tool === 'peel' ? 'tape' : this.tool; }
  /** 噴槍、膠帶現在伸到螢幕哪裡：靠近邊緣鏡頭就跟過去 */
  get reaching() { const g = this.x.painter.gun; if (g) return this.tool === 'gun' ? { x: g.x, y: g.y - g.lift } : null; return this.at2 && (this.strip?.length || (this.decal && !this.pressing)) ? { x: this.at2.x, y: this.at2.y - this.lift } : null; }
  private at2: { x: number; y: number } | null = null;
  /** 是遊戲自己切成看整台的：換回噴漆時要再拉近 */
  private wide = false; private wider(on: boolean) { if (on === this.wide || (on && !this.x.close())) return; this.wide = on; this.x.whole(on); }
  private setReach(i: number) { if (i === this.reach) return; this.reach = i; this.x.painter.cm = REACH[i][1]; this.x.sound.pop(1100, 0.4); this.fresh(); }
  leave() { this.root.hidden = true; this.settleDecal(); this.x.painter.forget(); this.x.strips.tint(null); this.x.ring(0, 0, 0); }
  dim(v: boolean) { this.root.classList.toggle('dim', v); }
  private foot: DOMRect | null = null;
  /** 留給車的空位。漆罐攤開的時候照原本的算，車才不會跳 */
  room() { const f = this.all && this.foot ? this.foot : (this.foot = this.root.querySelector('.foot')!.getBoundingClientRect()), W = size.w, H = size.safe, y = rem(112); if (sideways()) return { x: 64, y: 8, w: Math.max(200, f.left - 72), h: H - 16 }; return f.left > W * 0.4 ? { x: 16, y, w: f.left - 32, h: H - y - 16 } : { x: 0, y, w: W, h: Math.max(200, f.top - y - rem(14)) }; }
  /** 架上的：有剩的、手上這罐、客人要的（用完了可以當場買） */
  private cans() { if (this.x.simple()) return [this.x.painter.can]; const want = this.x.todo()?.can; return CANS.filter((c) => has(c.id) > 0 || c === this.x.painter.can || c.id === want); }
  /** 還濕就先別急：倒數給玩家看 */
  private wait(what: string) { this.waiting = this.x.painter.drips.left > 0 ? what : ''; }
  /** 這罐剩多少：字和瓶子裡的高度一起變 */
  private gauge() {
    const c = this.x.painter.can, { left, spare } = fuelOf(c.id), pc = Math.ceil(left * 100), low = isLow(c.id); this.fuel.hidden = this.tool !== 'gun'; if (this.fuel.hidden) return;
    const text = tx.can(c.name, fuelText(c.id), low && pc > 0); if (this.fuel.textContent !== text) { this.fuel.textContent = text; this.fuel.classList.toggle('low', low); }
    const now = `${c.id} ${pc} ${spare}`, was = this.gauged; if (now === was) return; this.gauged = now;
    if (!this.x.painter.gun && was.startsWith(`${c.id} `) && pc <= 0) { this.fresh(); return; } // 剛好用完：換成「買一罐」
    const b = this.row.querySelector<HTMLElement>(`.can[data-id=${c.id}]`); if (!b) return; const t = document.createElement('template'); t.innerHTML = canSvg(c, left); b.querySelector('svg')?.replaceWith(t.content.firstElementChild!); b.classList.toggle('low', low);
  }
  private gauged = '';

  // ---------- 下面那排 ----------
  use(t: Tool) { if (!this.bare && (t === 'gun' || t === 'tape')) { this.x.apart(); return; } this.settleDecal(); this.tool = t; if (t === 'peel') { this.wider(true); this.lost = 0; this.spot = null; this.faceTape(); } else if (t === 'gun') this.wider(false); this.wait(t === 'tape' || t === 'decal' ? tx.wait[t] : ''); for (const k of ['gun', 'tape', 'decal']) this.buttons[k].setAttribute('aria-pressed', String(t === k || (t === 'peel' && k === 'tape'))); this.x.ring(0, 0, 0); this.fresh(); }
  private chip(text: string, on: boolean | null, fn: () => void, cls = 'chip') { const b = el('button', cls, text); if (on !== null) b.setAttribute('aria-pressed', String(on)); b.onclick = fn; return b; }
  private held = 0; private marked = '';
  /** 說一句話。secs：這幾秒內不要被下面的自動建議蓋掉 */
  private tell(s: string, secs = 0) { const t = say(s); if (this.say.textContent !== t) this.say.textContent = t; this.say.hidden = !t; this.held = performance.now() + secs * 1000; }
  /** 看現在的狀況，說下一步該做什麼；要按的那顆亮起來 */
  private advise() {
    if (this.tool !== 'gun') { this.glow(''); return; } const { painter } = this.x, { drips } = painter, c = painter.can, pc = (v: number) => `${Math.max(1, Math.round(v * 100))}%`;
    if (painter.gun) { if (has(c.id) <= 0) this.tell(tx.now.empty, 1); else if (painter.runs) this.tell(tx.now.runs, 0.8); else if (painter.hot) this.tell(tx.now.hot, 0.8); else if (this.reach === 2 && this.x.todo()?.kind !== 'rough') this.tell(tx.now.far, 0.5); else if (performance.now() > this.held) this.tell(tx.now.move); this.glow(''); return; }
    if (performance.now() < this.held) return;
    const p = drips.progress(), s = drips.spread(); let w = this.x.todo(); if (w?.kind === 'paint' && w.can && drips.shareOf(CANS.indexOf(CAN[w.can]), false, this.keep) > 0.92 && s.thin < 0.12) w = this.x.todo(true); const want = w?.can ? CAN[w.can] : null, own = (id: string) => has(id) > 0;
    const colored = want && want.kind !== 'clear' ? drips.shareOf(CANS.indexOf(want), false, this.keep) : p, primer = isBare(this.item) && p < 0.02 && !drips.undoable && ['pgrey', 'pwhite', 'pblack'].find(own);
    if (primer && c.kind !== 'primer' && !this.picked) { this.tell(tx.next.primer); this.glow(primer); return; }
    if (has(c.id) <= 0) { this.tell(save.money >= priceOf(c.id) ? tx.next.out(c.name) : tx.next.outPoor(c.name)); this.glow(''); return; }
    if (want && !own(want.id) && colored < 0.85) { this.tell(tx.next.wantOut(want.name)); this.glow(want.id); return; }
    if (want?.kind === 'clear' && c !== want) { this.tell(p < 0.7 ? tx.next.colorFirst : tx.next.last(want.name)); this.glow(p < 0.7 ? '' : want.id); return; }
    if (want?.kind === 'clear') { const k = drips.shareOf(0, true, this.keep); this.tell(k < 0.6 ? tx.next.clear(pc(k)) : tx.next.clearOk); this.glow(k < 0.6 ? '' : 'done'); return; }
    if (want && c !== want && !(c.kind === 'primer' && p < 0.75) && colored < 0.85) { this.tell(tx.next.want(want.name)); this.glow(want.id); return; }
    if (p < 0.02) { this.tell(tx.next.need(this.x.need(c).toFixed(1), (Math.round(has(c.id) * 10) / 10).toFixed(1))); this.glow(''); return; }
    if (w?.kind === 'decal') { this.tell(tx.next.decal); this.glow('decal'); return; }
    if (w?.kind === 'rough' && colored > 0.5) { this.tell(tx.next.rough); this.glow(''); return; }
    const part = c.kind === 'primer' ? p : colored; if (part < 0.02) { this.tell(tx.next.fill); this.glow(''); return; } if (part < 0.93) { this.tell(tx.next.left(pc(1 - part))); this.glow(''); return; }
    if (c.kind === 'primer') { this.tell(tx.next.primed); this.glow(want?.id ?? ''); return; }
    if (s.thin > 0.12) { this.tell(tx.next.thin(pc(s.thin))); this.glow(''); return; }
    this.tell(this.x.strips.list.length ? tx.next.peel : drips.count ? tx.next.ran : tx.next.good); this.glow('done');
  }
  private picked = false;
  private glow(id: string) { const was = this.marked; this.marked = id; if (id !== was && this.tool === 'gun' && this.row.querySelector(`.can[data-id="${id}"][hidden]`)) { this.fresh(); return; } for (const b of this.row.querySelectorAll<HTMLElement>('.can')) b.classList.toggle('next', b.dataset.id === id); this.buttons.done.classList.toggle('next', id === 'done'); this.buttons.decal.classList.toggle('next', id === 'decal'); }
  fresh() {
    const { x, tool } = this, was = this.row.scrollLeft, out: HTMLElement[] = []; this.row.className = `row ${tool}`;
    if (tool === 'gun') {
      if (performance.now() > this.held) this.tell(this.x.closer() && !save.seen.pan ? tx.now.pan : tx.now.aim, this.x.painter.gun ? 0 : 1.6); if (!x.simple()) out.push(this.chip(tx.far(REACH[this.reach][0]), null, () => this.setReach((this.reach + 1) % 3)));
      const now = x.painter.can; if (has(now.id) <= 0) { const b = this.chip(tx.buy(priceOf(now.id)), null, () => { if (!buy(now.id)) { this.tell(tx.poor, 3); return; } commit(); x.sound.ding([2, 4]); x.sound.shake(); this.tell(tx.bought(save.money), 2.5); this.fresh(); }, 'accent'); b.disabled = save.money < priceOf(now.id); out.push(b); }
      for (const c of this.cans()) { const b = el('button', 'can'), { left, spare } = fuelOf(c.id); b.innerHTML = canSvg(c, left); b.append(el('span', '', c.name)); if (spare) b.append(el('em', '', `×${spare + 1}`)); b.classList.toggle('low', isLow(c.id)); b.dataset.id = c.id; b.classList.toggle('next', c.id === this.marked); b.setAttribute('aria-pressed', String(c === x.painter.can)); b.setAttribute('aria-label', tx.card(c.name, c.type)); b.onclick = () => this.pick(c); out.push(b); }
      out.push(this.chip(performance.now() < this.sure ? tx.washSure : tx.wash, null, () => { if (performance.now() < this.sure) { this.sure = 0; x.clearFilm(); this.item.drips = 0; this.item.prints = 0; this.item.painted = false; this.item.keep = ''; this.keep = null; x.sound.rub(0); this.fresh(); } else { this.sure = performance.now() + 3000; this.fresh(); setTimeout(() => { if (this.tool === 'gun' && !this.root.hidden) this.fresh(); }, 3100); } }));
    } else if (tool === 'peel') this.tell(x.strips.list.length ? tx.tape.pull(x.strips.list.length) : tx.tape.none);
    else if (tool === 'tape') {
      const n = x.strips.list.length; this.tell(n ? tx.tape.on : tx.tape.how);
      WIDTHS.forEach(([t], i) => out.push(this.chip(t, this.width === i, () => { this.width = i; this.use('tape'); })));
      if (n) out.push(this.chip(tx.tape.peel, null, () => this.use('peel')));
      for (const p of PATTERNS) out.push(this.chip(p.name, null, () => { const add = x.strips.pattern(p.id, x.roof()); if (x.strips.list.length + add.length > MAX_STRIPS) { this.tell(tx.tape.full); return; } this.wider(true); add.forEach((s) => x.strips.add(s)); x.sound.rip(0.6); this.taped(); }));
    } else if (this.decal) {
      const d = this.decal;
      if (this.pressing) { this.tell(d.left > 0.2 ? tx.decal.press : tx.decal.ok); out.push(this.chip(tx.decal.ok, null, () => { this.settleDecal(); this.fresh(); }, 'accent')); }
      else { this.tell(tx.decal.drag); out.push(this.chip(tx.decal.left, null, () => this.turnDecal(1)), this.chip(tx.decal.right, null, () => this.turnDecal(-1)), this.chip(tx.decal.big, null, () => this.sizeDecal(1.15)), this.chip(tx.decal.small, null, () => this.sizeDecal(1 / 1.15)), this.chip(tx.decal.drop, null, () => { this.dropDecal(); }), this.chip(tx.decal.stick, null, () => this.stick(), 'accent')); }
    } else {
      const own = Object.keys(DECALS).filter((id) => has(id) > 0); this.tell(own.length ? tx.decal.pick : tx.decal.none); if (this.x.decals.length) out.push(this.chip(tx.decal.offLast, null, () => { const d = x.decals.pop()!; d.dispose(); this.item.decals.pop(); commit(); x.sound.rip(0.4); this.fresh(); }));
      for (const id of own) { const b = el('button', 'sheet'), i = el('img'); i.src = sheet(id).url; i.alt = ''; b.append(i, el('span', '', DECALS[id].name)); if (has(id) > 1) b.append(el('em', '', `×${has(id)}`)); b.onclick = () => this.soak(id); out.push(b); }
    }
    this.row.replaceChildren(...out); this.row.scrollLeft = was; if (tool === 'gun') this.fold(); else this.all = false; const quit = tool === 'peel' && this.closing; this.buttons.done.textContent = quit ? tx.keepTape : this.bare ? tx.done : tx.stuckOk; this.buttons.done.classList.toggle('accent', !quit); this.buttons.done.classList.toggle('line', quit); // 撕的時候「不撕了」不要最顯眼，免得以為是下一步
  }
  private all = false;
  /** 漆罐一排放不下：先留手上這罐、該換的那罐，其他收進「更多」 */
  private fold() {
    const { row } = this; if (this.x.simple()) return; const cans = [...row.querySelectorAll<HTMLElement>('.can')], box = row.clientWidth - rem(24), gap = rem(6), other = [...row.children].filter((e) => !e.classList.contains('can')) as HTMLElement[], wash = other[other.length - 1], wide = (l: HTMLElement[]) => l.reduce((a, e) => a + e.offsetWidth + gap, 0);
    if (!row.clientWidth || (!this.all && row.scrollWidth <= row.clientWidth + 2)) return; const more = this.chip(this.all ? tx.less : tx.more, null, () => { this.all = !this.all; this.fresh(); }); row.append(more); if (this.all) { row.classList.add('all'); return; }
    wash.hidden = true; const room = Math.max(1, Math.floor((box - wide(other.filter((e) => e !== wash)) - more.offsetWidth) / (cans[0].offsetWidth + gap))), now = [this.x.painter.can.id, this.marked, this.x.todo()?.can ?? ''], first = cans.filter((c) => now.includes(c.dataset.id!)), show = new Set([...first, ...cans.filter((c) => !first.includes(c))].slice(0, room)); for (const c of cans) c.hidden = !show.has(c);
  }
  pick(c: Can) { const p = this.x.painter; if (p.can !== c) { p.can = c; save.can = c.id; commit(); this.x.sound.shake(); } this.all = false; this.picked = c.kind !== 'primer'; this.wait(c.kind === 'clear' ? tx.wait.clear : ''); this.tell(CAN_USE[c.kind], 2.6); this.fresh(); this.row.querySelector<HTMLElement>('[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }
  private undo() { if (this.tool === 'tape' && this.x.strips.list.length) { this.x.strips.drop(this.x.strips.list.length - 1); this.taped(); return; } if (this.x.painter.undo()) { this.item.drips = this.x.painter.drips.count; this.x.saveFilm(); this.check = 0; } }
  private taped() { this.item.strips = this.x.strips.list; commit(); this.check = 0; this.fresh(); }

  // ---------- 漏噴 ----------
  /** 鏡頭轉到漏最多的地方，那裡一直閃 */
  private miss() { const m = this.x.painter.drips.findMiss(); this.flash = m ? 4 : 0; if (!m) { this.x.sound.ding([2, 4]); this.tell(tx.noMiss, 3); return; } this.x.look(m.yaw, m.pitch, m.at, 1.7); this.tell(tx.missed(Math.max(1, Math.round(m.left * 100))), 4); }
  /** 太薄的地方現在要多亮 */
  blink(dt: number) { this.flash = Math.max(0, this.flash - dt); return this.flash > 0 && !this.x.painter.gun ? 0.5 - 0.5 * Math.cos(this.flash * 6) : 0; }

  // ---------- 手指 ----------
  down(x: number, y: number, touch: boolean) {
    this.at2 = { x, y }; this.dim(true); if (this.tool === 'gun') { if (has(this.x.painter.can.id) <= 0) { this.tell(tx.out, 3); return; } this.x.painter.down(x, y, touch ? tuning.touchLift : 0); return; }
    const lift = touch && this.tool !== 'peel' && !this.pressing ? tuning.touchLift : 0; this.lift = lift; const h = this.x.painter.touch(x, y - lift);
    if (this.tool === 'tape') { this.strip = h?.on ? [h] : []; return; }
    if (this.tool === 'peel') { this.grab(h, x, y); return; }
    if (this.decal) this.move(x, y);
  }
  private lift = 0;
  move(x: number, y: number) {
    this.at2 = { x, y };
    if (this.tool === 'gun') { this.x.painter.move(x, y); return; }
    if (this.tool === 'peel') { this.pull(x, y); return; }
    const h = this.x.painter.touch(x, y - this.lift);
    if (this.tool === 'tape') { const s = this.strip; if (!s || !h || (!s.length && !h.on)) return; const l = s[s.length - 1]; if (l && l.p.distanceTo(h.p) < 0.012) return; this.span(s, h); const t = Strips.make(WIDTHS[this.width][1], s); if (t) this.x.strips.lay(t); this.x.sound.rip(0.15); return; }
    const d = this.decal; if (!d || !h) return;
    if (this.pressing) { const was = d.left, now = d.press(h.p, 0.1, 0.42); if (now < was - 0.03) this.x.sound.pop(500 + 300 * now, 0.25); if (now < 0.2) { this.x.sound.ding([3]); this.settleDecal(); this.fresh(); } return; }
    if (!h.on) return; d.s.p = h.p.toArray(); d.s.n = h.n.toArray(); if (this.fresh1) { const r = new THREE.Vector3().setFromMatrixColumn(this.x.camera.matrixWorld, 0).transformDirection(this.x.body().matrixWorld.clone().invert()); d.s.u = uprightOn(h.n, r).toArray(); this.fresh1 = false; } else d.s.u = uprightOn(h.n, new THREE.Vector3(...d.s.u)).toArray(); d.lay(this.x.painter.drips); d.mesh.visible = true;
  }
  /** 拖得快時兩點中間補幾點，膠帶才會貼著車身不浮起來 */
  private span(s: { p: THREE.Vector3; n: THREE.Vector3 }[], h: { p: THREE.Vector3; n: THREE.Vector3 }) {
    const a = s[s.length - 1]; if (a) { const n = Math.floor(a.p.distanceTo(h.p) / 0.025), ray = new THREE.Ray(); for (let i = 1; i < n; i++) { const t = i / n, m = a.n.clone().lerp(h.n, t).normalize(), o = a.p.clone().lerp(h.p, t).addScaledVector(m, 0.12), q = this.x.painter.drips.solid.raycastFirst(ray.set(o, m.clone().negate()), THREE.DoubleSide, 0, 0.3); if (q) s.push({ p: q.point.clone(), n: m }); } } s.push(h);
  }
  up() {
    this.at2 = null; this.dim(false);
    if (this.tool === 'gun') { const p = this.x.painter, hit = p.hitAny && !!p.gun; p.up(); if (hit) { this.item.painted = true; this.item.drips = p.drips.count; this.item.used = [...this.item.used.filter((q) => q !== p.can.id), p.can.id]; if (p.can.kind === 'clear') this.sealDecals(p.can); this.x.saveFilm(); } this.fresh(); return; }
    if (this.tool === 'tape' && this.strip) { const t = this.strip.length > 1 && Strips.make(WIDTHS[this.width][1], this.strip); this.strip = null; if (t && this.x.strips.add(t)) { this.x.sound.pop(900, 0.5); this.taped(); } else { this.x.strips.lay(); if (t) this.tell(tx.tape.full); } return; }
    if (this.tool === 'peel') this.drop();
  }
  cancel() { this.at2 = null; this.dim(false); const p = this.x.painter; if (p.gun) { const s = p.gun.saved && p.gun.t < 0.35; p.up(); if (s) p.undo(); } if (this.strip) { this.strip = null; this.x.strips.lay(); } this.drop(); }

  // ---------- 撕 ----------
  /** 指給玩家看：從哪裡按、往哪拉。null 是現在這個角度看不到膠帶 */
  private spot: { i: number; x: number; y: number } | null = null; private lost = 0; private look2 = 0;
  /** 把下一條膠帶轉到面前 */
  private faceTape() { const { strips, painter } = this.x, s = strips.list[0]; if (!s) return; const f = painter.drips.facing(strips.at(s, Math.max(s.cut, Strips.length(s) * 0.5)).n); this.x.look(f.yaw, Math.min(f.pitch, 46), null, 0); }
  /** 這條膠帶看得到的最長一段，從靠近頭尾的那端開始 */
  private seen(i: number) {
    const { strips, painter } = this.x, s = strips.list[i], all = Strips.length(s), N = 26, m = this.x.body().matrixWorld, on: ({ x: number; y: number; p: THREE.Vector3 } | null)[] = [];
    for (let k = 0; k <= N; k++) { const d = s.cut + 0.02 + ((all - s.cut - 0.04) * k) / N, a = strips.at(s, d), q = a.p.clone().applyMatrix4(m).project(this.x.camera), x = ((q.x + 1) / 2) * size.w, y = ((1 - q.y) / 2) * size.h, h = x > 28 && x < size.w - 28 && y > 70 && y < size.h - 90 ? painter.touch(x, y) : null; on.push(h?.on && h.p.distanceTo(a.p) < 0.05 && strips.under(h.p, h.n) === i ? { x, y, p: a.p } : null); }
    let from = 0, len = 0; for (let k = 0, run = 0; k <= N; k++) { run = on[k] ? run + 1 : 0; if (run > len) { len = run; from = k - run + 1; } } if (len < 3) return null;
    // 跟 grab 同一個規則：離哪一頭近，就從那一頭撕
    const head = strips.at(s, 0).p, tail = strips.at(s, all).p, a = on[from]!, b = on[from + len - 1]!, back = !s.cut && b.p.distanceTo(tail) < b.p.distanceTo(head) && b.p.distanceTo(tail) < a.p.distanceTo(head), step = Math.max(2, Math.round(len * 0.4)), start = back ? b : a, next = on[back ? from + len - 1 - step + 1 : from + step - 1]!;
    return { i, len, x: start.x, y: start.y, turn: Math.atan2(next.y - start.y, next.x - start.x) };
  }
  private guide(dt: number) {
    const { strips } = this.x, show = this.tool === 'peel' && this.at < 0 && !this.auto && strips.list.length > 0; if (!show) { this.pullAt.hidden = true; this.spot = null; this.lost = 0; return; }
    if ((this.look2 -= dt) > 0) return; this.look2 = 0.12; let best = this.seen(Math.min(this.spot?.i ?? 0, strips.list.length - 1)); if (!best || best.len < 7) strips.list.forEach((_, i) => { const q = this.seen(i); if (q && q.len > (best?.len ?? 0)) best = q; });
    this.spot = best; this.pullAt.hidden = !best; if (best) { this.lost = 0; this.pullAt.style.transform = `translate(${best.x}px, ${best.y}px) rotate(${best.turn}rad)`; } else if (this.at2) this.lost = 0; else if ((this.lost += 0.12) > 1) { this.lost = -1; this.faceTape(); }
  }
  private at = -1; private cut = 0; private hand = new THREE.Vector3(); private lastAt = { x: 0, y: 0 }; private rest = 0; private auto = false;
  private grab(h: { p: THREE.Vector3; n: THREE.Vector3 } | null, x: number, y: number) {
    const { strips } = this.x; if (this.auto) return; this.lastAt = { x, y }; let i = h ? strips.under(h.p, h.n) : -1; const near = this.spot; if (i < 0 && near && Math.hypot(near.x - x, near.y - y) < 44) { h = this.x.painter.touch(near.x, near.y); i = h ? near.i : -1; } if (i < 0) { this.tell(tx.tape.missed, 1.6); return; } this.tell(tx.tape.go);
    const s = strips.list[i]; if (!s.cut) { const head = new THREE.Vector3(...s.p.slice(0, 3)), tail = new THREE.Vector3(...s.p.slice(-3)); if (h!.p.distanceTo(tail) < h!.p.distanceTo(head)) strips.flip(s); }
    this.at = i; this.cut = s.cut; strips.tint(this.tone(s)); this.follow(x, y);
  }
  /** 膠帶外面是噴上去的顏色 */
  private tone(s: Strip) { const { drips } = this.x.painter, m = new THREE.Vector3().fromArray(s.p, Math.floor(s.p.length / 6) * 3), p = new THREE.Vector3(); let d = 9, at = -1; for (let i = 0; i < drips.n; i++) { if (drips.mask[i] || drips.film[i] < 0.3) continue; const q = p.fromArray(drips.pos, i * 3).distanceTo(m); if (q < d) { d = q; at = i; } } return at < 0 || d > 0.2 ? null : new THREE.Color(canAt(drips.paint[at]).hex); }
  private follow(x: number, y: number) { this.x.painter.aim(x, y).at(this.x.painter.dist - 0.35, this.hand); }
  private pull(x: number, y: number) {
    const s = this.x.strips.list[this.at]; if (!s || this.auto) return; const dx = x - this.lastAt.x, dy = y - this.lastAt.y, len = Math.hypot(dx, dy), all = Strips.length(s); this.lastAt = { x, y }; this.follow(x, y); if (!len) return;
    // 短的拉跟它一樣長就撕完，長的不用拉滿
    const w = this.x.body().matrixWorld, a = this.x.strips.at(s, this.cut), p = a.p.clone().applyMatrix4(w).project(this.x.camera), q = a.p.clone().addScaledVector(a.dir, 0.1).applyMatrix4(w).project(this.x.camera), d = new THREE.Vector2((q.x - p.x) * size.w, (p.y - q.y) * size.h).normalize(), along = dx * d.x + dy * d.y;
    const px = size.h / 2 / Math.tan((this.x.camera.fov * Math.PI) / 360) / this.x.painter.dist, go = (Math.max(0, along) * 0.4 + len * 0.6) * Math.max(1 / px, all / (Math.min(size.w, 560) * tuning.peelDrag)); this.cut = Math.min(all, this.cut + go); this.ripped(go / all);
  }
  private rip = 0; private ripped(v: number) { this.rip += v; if (this.rip > 0.02) { this.rip = 0; this.x.sound.rip(Math.min(1, v * 22)); } }
  private drop() { if (this.at < 0 || this.auto) return; this.tell(tx.tape.pull(this.x.strips.list.length)); const s = this.x.strips.list[this.at]; const back = !!s && this.cut < Math.min(0.12, Strips.length(s) * 0.25); if (back) this.x.strips.relax(this.at); this.at = -1; this.x.strips.ribbon.visible = !!s && !back; }

  // ---------- 水貼 ----------
  private decal: Decal | null = null; private pressing = false; private fresh1 = true;
  private soak(id: string) { this.dropDecal(false); const d = new Decal({ id, p: [0, 0, 0], n: [0, 1, 0], u: [1, 0, 0], size: DECALS[id].wide, air: 0, coat: -1 }); d.mesh.visible = false; this.x.body().add(d.mesh); this.decal = d; this.pressing = false; this.fresh1 = true; for (const f of [420, 640, 520]) this.x.sound.pop(f, 0.35); this.fresh(); this.tell(tx.decal.soaked); }
  private turnDecal(k: number) { const d = this.decal!; if (!d.mesh.visible) return; d.s.u = new THREE.Vector3(...d.s.u).applyAxisAngle(new THREE.Vector3(...d.s.n), (k * Math.PI) / 12).toArray(); d.lay(this.x.painter.drips); }
  private sizeDecal(k: number) { const d = this.decal!; d.s.size = Math.min(0.9, Math.max(0.12, d.s.size * k)); if (d.mesh.visible) d.lay(this.x.painter.drips); }
  private stick() { const d = this.decal; if (!d || !d.mesh.visible) { this.tell(tx.decal.first); return; } give(d.s.id, -1); this.x.decals.push(d); this.item.decals.push(d.s); this.pressing = true; d.bubble(); d.left; this.x.sound.pop(300, 0.6); const at = new THREE.Vector3(...d.s.p), f = this.x.painter.drips.facing(new THREE.Vector3(...d.s.n)); this.x.look(f.yaw, f.pitch, at, 2.1); // 拉近，好壓氣泡
    commit(); this.fresh(); }
  private dropDecal(draw = true) { if (this.decal && !this.pressing) this.decal.dispose(); this.decal = null; this.pressing = false; if (draw) this.fresh(); }
  private settleDecal() { if (!this.decal) return; if (!this.pressing) this.decal.dispose(); else { this.x.whole(true); this.x.whole(false); } this.decal = null; this.pressing = false; commit(); }
  /** 金油蓋過水貼 */
  private sealDecals(c: Can) { const { drips } = this.x.painter, p = new THREE.Vector3(), m = new THREE.Vector3(); for (const d of this.x.decals) { m.fromArray(d.s.p); let n = 0, sum = 0; for (let i = 0; i < drips.n; i++) if (p.fromArray(drips.pos, i * 3).distanceTo(m) < d.s.size * 0.45) { n++; sum += Math.min(1, drips.clear[i] * 4); } if (n && sum / n > 0.55) d.finish(c.sheen); } }

  // ---------- 每一格 ----------
  frame(dt: number, ready: boolean) {
    const { painter, strips } = this.x, { drips } = painter; strips.update(dt); this.guide(dt); if (this.at2 && painter.stale && this.reaching && !painter.gun) this.move(this.at2.x, this.at2.y); // 鏡頭跟著走的時候，手沒動膠帶也要繼續貼
    if (this.at >= 0 && strips.list[this.at]) {
      const s = strips.list[this.at], all = Strips.length(s); if (this.cut > all * 0.72 || this.auto) { this.auto = true; const go = dt * 2.6 * all; this.cut = Math.min(all, this.cut + go); this.ripped((dt * 2.6) * 0.8); }
      const foot = strips.peel(this.at, Math.max(0.05, this.cut), this.hand, this.x.body(), this.x.camera.position);
      if (this.cut >= all) { this.mark(s); const dir = this.hand.clone().sub(foot).normalize(); strips.toss(this.at, dir); this.at = -1; this.auto = false; this.x.sound.ding([Math.min(7, 3 + (this.rest++ % 5))]); this.taped(); if (!strips.list.length) { this.x.sound.ding([2, 4, 6]); this.x.saveFilm(); if (this.closing) setTimeout(() => { if (this.closing && !this.root.hidden) this.x.done(); }, 900); else this.use('gun'); } }
    }
    this.dry.update(drips.left); if ((this.check -= dt) > 0) return; this.check = 0.15; this.gauge();
    if (this.waiting) { if (drips.left > 0) this.tell(stillWet(drips.left), 0.4); else { this.tell(tx.dried(this.waiting), 2.2); this.waiting = ''; } }
    if (!ready) { this.big.textContent = ''; this.small.textContent = tx.ready; return; }
    const p = drips.progress(), s = drips.spread(), pc = (v: number) => `${Math.round(v * 100)}%`; this.big.textContent = `${Math.floor(this.steady(p) * 100)}%`; this.small.textContent = p < 0.02 ? tx.all : s.thin + s.thick < 0.03 ? tx.evenOk : tx.off(pc(s.thin), pc(s.thick)); this.score(p);
    const n = drips.count; this.runs.hidden = !n; if (n && this.runs.lastElementChild!.textContent !== String(n)) { this.runs.lastElementChild!.textContent = String(n); this.runs.setAttribute('aria-label', tx.runs(n)); this.runs.classList.remove('pop'); void this.runs.offsetWidth; this.runs.classList.add('pop'); }
    this.advise(); this.buttons.undo.disabled = !(drips.undoable || (this.tool === 'tape' && strips.list.length)); const near = this.x.close(); this.buttons.whole.hidden = !near && !this.x.closer(); this.buttons.whole.textContent = near ? tx.whole : tx.closer; if (near && painter.gun && !save.seen.pan && painter.gun.t > 2.5) save.seen.pan = 1; this.buttons.miss.hidden = this.tool !== 'gun';
  }
  /** 噴的時候先用估的，隔一下才跟漆面對準，會上下差一點點。差不到 3% 就留著原本的數字，不要讓玩家看到倒退；復原、洗掉才會真的往下 */
  private shown = 0;
  private steady(p: number) { if (p > this.shown || p < this.shown - 0.03 || p < 0.02) this.shown = p; return this.shown; }
  /** 現在就交件的話，漆面三項各拿幾分 */
  private scored = 0;
  private score(p: number) { if ((this.scored = (this.scored + 1) % 3)) return; if (p < 0.02) { this.marks.textContent = ''; return; } const { drips } = this.x.painter, m = paintMarks(drips.summary(this.keep, ''), drips.count, this.item.prints, this.x.rough()), t = tx.marks(Math.round(m.cover), Math.round(m.even), Math.round(m.clean)); if (this.marks.textContent !== t) this.marks.textContent = t; }
  /** 貼過膠帶的地方是故意留的，不算漏噴 */
  private mark(s: Strip) { const { drips } = this.x.painter, k = (this.keep ??= new Uint8Array(drips.n)); if (k.length !== drips.n) return; for (let i = 0; i < drips.n; i++) if (drips.film[i] < tuning.tooThin && this.x.strips.covers(s, i)) k[i] = 1; }
  /** 有膠帶就先撕，撕完自動回去 */
  private finish() { if (this.x.painter.gun) return; if (this.tool === 'peel' && this.closing) { this.x.done(); return; } if (this.x.strips.list.length) { this.closing = true; this.use('peel'); return; } this.x.done(); }
  coatOf(it: Item) { return it.used.filter((id) => CAN[id]?.kind === 'clear').pop() ?? ''; }
}
