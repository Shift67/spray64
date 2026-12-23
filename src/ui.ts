import type { Grade } from './review';
import type { Help } from './guide';
import { onSave } from './save';
import { say } from './device';
/** 成績面板要的字：每一列 [項目, 內容] */
export interface Report { grade: Grade; quip: string; sub: string; rows: [string, string][]; again: string; other: string; tip?: string[] }

/** 最上面的返回、靜音、存檔狀態，手勢提示、噴點圈、成績面板 */
export function buildUi(on: { mute(v: boolean): void; save(): void; again(): void; other(): void; back(): void; help(): Help; helped(): void }, muted: boolean) {
  const top = document.getElementById('top')!, button = (text: string, cls: string, fn: () => void) => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = fn; return b; };
  const mute = button('', 'mute', () => setMute(mute.getAttribute('aria-pressed') !== 'true')); mute.setAttribute('aria-label', '靜音');
  mute.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="#fff"/><path class="on" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="off" d="m16 9.5 5 5m0-5-5 5"/></svg>';
  const setMute = (v: boolean) => { mute.setAttribute('aria-pressed', String(v)); on.mute(v); }; setMute(muted);
  const back = button('', 'back', on.back); back.setAttribute('aria-label', '返回'); back.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M14.500 4.500 7 12l7.500 7.500"/></svg>';
  const replay = (el: HTMLElement) => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };
  const kept = document.createElement('span'); kept.className = 'kept'; kept.setAttribute('role', 'status'); let lastKept = 0;
  onSave((ok) => { kept.classList.toggle('bad', !ok); if (!ok) { kept.textContent = '這個瀏覽器存不了進度'; return; } if (performance.now() - lastKept < 12000 && kept.textContent === '已存檔') return; lastKept = performance.now(); kept.textContent = '已存檔'; replay(kept); });
  const help = button('?', 'help', () => showHelp()), book = document.getElementById('help') as HTMLDialogElement; help.setAttribute('aria-label', '說明');
  function showHelp() { const h = on.help(), l = book.querySelector('ol')!, p = book.querySelector('p')!; book.querySelector('h2')!.textContent = h.title; l.replaceChildren(...h.how.map(say).filter(Boolean).map((t) => { const e = document.createElement('li'); e.textContent = t; return e; })); p.textContent = say(h.score ?? ''); p.hidden = !h.score; book.showModal(); book.scrollTop = 0; }
  book.querySelector('button')!.onclick = () => book.close(); book.addEventListener('click', (e) => { if (e.target === book) book.close(); }); book.addEventListener('close', () => on.helped());
  top.append(back, kept, help, mute); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !back.hidden && !document.querySelector('dialog[open]')) back.click(); });
  const panel = document.getElementById('result')!, saveB = button('存成品圖', 'accent', on.save), again = button('', 'line', on.again), other = button('', 'line', on.other), acts = document.createElement('div'); acts.className = 'acts'; acts.append(saveB, again, other);
  const hint = document.getElementById('hint')!, ring = document.getElementById('ring')!; addEventListener('pointerdown', () => hint.setAttribute('hidden', ''), { capture: true });
  return {
    /** 噴點圈；radius 為 0 就藏起來。hot：這裡已經太厚，該移開了 */
    ring(x: number, y: number, radius: number, hot = false) { ring.style.opacity = radius ? '1' : '0'; ring.classList.toggle('hot', hot); if (radius) ring.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${radius / 50})`; },
    /** 手勢提示，碰到就消失 */
    hint(kind: string) { hint.removeAttribute('style'); hint.setAttribute('class', kind); hint.removeAttribute('hidden'); },
    noHint() { hint.setAttribute('hidden', ''); }, canLeave(v: boolean) { back.hidden = !v; }, panelSize() { return panel.getBoundingClientRect(); }, hideResult() { panel.hidden = true; },
    /** 顯示成績，回傳面板尺寸讓鏡頭避開 */
    result(r: Report) {
      const el = (tag: string, cls: string, text: string) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; }, rows = document.createElement('dl'); again.textContent = r.again; other.textContent = r.other; again.hidden = !r.again;
      for (const [k, v] of r.rows) { const row = document.createElement('div'); row.append(el('dt', '', k), el('dd', '', v)); rows.append(row); }
      const head = document.createElement('div'); head.className = 'head'; const said = document.createElement('div'); said.append(el('p', 'quip', r.quip), el('p', 'sub', r.sub)); const grade = el('strong', 'grade', r.grade); grade.setAttribute('aria-label', `等級 ${r.grade}`); head.append(grade, said);
      const better = document.createElement('ul'); better.className = 'better'; for (const t of r.tip ?? []) better.append(el('li', '', t)); panel.replaceChildren(head, ...(r.tip?.length ? [better] : []), rows, acts); panel.hidden = false; saveB.disabled = true; return panel.getBoundingClientRect();
    },
    saveReady() { saveB.disabled = false; }, dim(v: boolean) { top.classList.toggle('dim', v); },
  };
}
