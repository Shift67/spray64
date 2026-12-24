import type { Grade } from './review';
import type { Help } from './guide';
import { onSave } from './save';
import { say } from './device';
import { canFull, isFull, toggleFull } from './where';
import { TEXT } from './text';
/** 成績面板要的字：每一列 [項目, 內容] */
export interface Report { grade: Grade; quip: string; sub: string; rows: [string, string][]; again: string; other: string; tip?: string[]; /** 最該按的是「下一張」，不是存圖 */ go?: boolean }

/** 最上面的返回、靜音、存檔狀態，手勢提示、噴點圈、成績面板 */
export function buildUi(on: { mute(v: boolean): void; save(): void; again(): void; other(): void; back(): void; help(): Help; helped(): void; settings(): void }, muted: boolean) {
  const top = document.getElementById('top')!, button = (text: string, cls: string, fn: () => void) => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = fn; return b; };
  const tx = TEXT.ui; for (const [q, t] of Object.entries(TEXT.html.label)) document.querySelector(q)!.setAttribute('aria-label', t); for (const [q, t] of Object.entries(TEXT.html.text)) document.querySelector(q)!.textContent = t;
  const mute = button('', 'mute', () => setMute(mute.getAttribute('aria-pressed') !== 'true')); mute.setAttribute('aria-label', tx.mute);
  mute.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="#fff"/><path class="on" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="off" d="m16 9.5 5 5m0-5-5 5"/></svg>';
  const setMute = (v: boolean) => { mute.setAttribute('aria-pressed', String(v)); on.mute(v); }; setMute(muted);
  const back = button('', 'back', on.back); back.setAttribute('aria-label', tx.back); back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M14.500 4.500 7 12l7.500 7.500"/></svg>';
  const replay = (el: HTMLElement) => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };
  const kept = document.createElement('span'); kept.className = 'kept'; kept.setAttribute('role', 'status'); let lastKept = 0;
  onSave((ok) => { kept.classList.toggle('bad', !ok); if (!ok) { kept.textContent = tx.unsaved; return; } if (performance.now() - lastKept < 12000 && kept.textContent === tx.saved) return; lastKept = performance.now(); kept.textContent = tx.saved; replay(kept); });
  const help = button('?', 'help', () => showHelp()), book = document.getElementById('help') as HTMLDialogElement; help.setAttribute('aria-label', tx.help);
  function showHelp() { const h = on.help(), l = book.querySelector('ol')!, p = book.querySelector('p')!; book.querySelector('h2')!.textContent = h.title; l.replaceChildren(...h.how.map(say).filter(Boolean).map((t) => { const e = document.createElement('li'); e.textContent = t; return e; })); p.textContent = say(h.score ?? ''); p.hidden = !h.score; book.showModal(); book.scrollTop = 0; }
  const [okay, more] = book.querySelectorAll('button'); okay.onclick = () => book.close(); more.textContent = TEXT.settings.title; more.onclick = () => { book.close(); on.settings(); }; book.addEventListener('click', (e) => { if (e.target === book) book.close(); }); book.addEventListener('close', () => on.helped());
  const guide = document.getElementById('guide') as HTMLDialogElement, readIt = () => { guide.showModal(); guide.scrollTop = 0; }; document.getElementById('guide-open')!.onclick = readIt; guide.querySelector<HTMLButtonElement>('.shut')!.onclick = () => guide.close(); guide.addEventListener('click', (e) => { if (e.target === guide) guide.close(); }); if (location.hash === '#guide') readIt();
  const full = button('', 'full', toggleFull); full.hidden = !canFull; full.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path class="on" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path class="off" d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>'; const fullNow = () => { full.setAttribute('aria-pressed', String(isFull())); full.setAttribute('aria-label', isFull() ? TEXT.settings.fullOff : TEXT.settings.fullOn); }; fullNow(); for (const k of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(k, fullNow);
  const gap = document.createElement('i'); gap.className = 'gap'; top.append(back, kept, gap, document.getElementById('keep-open')!, help, full, mute); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !back.hidden && !document.querySelector('dialog[open]')) back.click(); });
  const panel = document.getElementById('result')!, saveB = button(tx.card, 'accent', on.save), again = button('', 'line', on.again), other = button('', 'line', on.other), acts = document.createElement('div'); acts.className = 'acts'; acts.append(saveB, again, other);
  const hint = document.getElementById('hint')!, ring = document.getElementById('ring')!; addEventListener('pointerdown', () => hint.setAttribute('hidden', ''), { capture: true });
  return {
    /** 噴點圈；radius 為 0 就藏起來。hot：這裡已經太厚，該移開了 */
    ring(x: number, y: number, radius: number, hot = false) { ring.style.opacity = radius ? '1' : '0'; ring.classList.toggle('hot', hot); if (radius) ring.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${radius / 50})`; },
    /** 手勢提示，碰到就消失 */
    hint(kind: string) { hint.removeAttribute('style'); hint.setAttribute('class', kind); hint.removeAttribute('hidden'); },
    noHint() { hint.setAttribute('hidden', ''); }, canLeave(v: boolean) { back.hidden = !v; top.classList.toggle('inside', v); }, panelSize() { return panel.getBoundingClientRect(); }, hideResult() { panel.hidden = true; },
    /** 顯示成績，回傳面板尺寸讓鏡頭避開 */
    result(r: Report) {
      const el = (tag: string, cls: string, text: string) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; }, rows = document.createElement('dl'); again.textContent = r.again; other.textContent = r.other; again.hidden = !r.again; again.className = r.go ? 'accent' : 'line'; saveB.className = r.go ? 'line' : 'accent';
      for (const [k, v] of r.rows) { const row = document.createElement('div'); row.append(el('dt', '', k), el('dd', '', v)); rows.append(row); }
      const head = document.createElement('div'); head.className = 'head'; const said = document.createElement('div'); said.append(el('p', 'quip', r.quip), el('p', 'sub', r.sub)); const grade = el('strong', 'grade', r.grade); grade.setAttribute('aria-label', tx.grade(r.grade)); head.append(grade, said);
      const better = document.createElement('ul'); better.className = 'better'; for (const t of r.tip ?? []) { const li = el('li', '', t); li.dataset.next = TEXT.review.next; better.append(li); } panel.replaceChildren(head, ...(r.tip?.length ? [better] : []), rows, el('p', 'rule', TEXT.review.rule), acts); panel.hidden = false; saveB.disabled = true; return panel.getBoundingClientRect();
    },
    saveReady() { saveB.disabled = false; }, dim(v: boolean) { top.classList.toggle('dim', v); },
  };
}
