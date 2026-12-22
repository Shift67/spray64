import { COLORS } from './colors';
import { tuning } from './tuning';
import type { Grade } from './review';
import { onSave } from './save';

/** 成績面板要的字：每一列 [項目, 分數] */
export interface Report { grade: Grade; quip: string; sub: string; rows: [string, string][]; again: string }

export const NEAR = 5, FAR = 25;

/** 顏色列、進度、噴點圈 */
export function buildUi(on: { color(i: number): void; distance(cm: number): void; mute(v: boolean): void; undo(): void; next(): void; save(): void; again(): void; home(): void; painted(): boolean }, muted: boolean) {
  const ui = document.getElementById('ui')!, top = document.getElementById('top')!;
  const bar = document.createElement('div'); bar.className = 'colors'; bar.setAttribute('role', 'radiogroup'); bar.setAttribute('aria-label', '漆色');
  const buttons = COLORS.map((c, i) => {
    const b = document.createElement('button');
    b.setAttribute('role', 'radio'); b.setAttribute('aria-label', c.name);
    const dot = document.createElement('i'); dot.style.background = c.hex; b.append(dot);
    b.onclick = () => pick(i);
    bar.append(b); return b;
  });
  function pick(i: number) { buttons.forEach((b, k) => b.setAttribute('aria-checked', String(k === i))); on.color(i); }

  // 距離不放在畫面上（少一件要管的事），電腦滾輪還是可以調
  let cm = tuning.startDistance;
  function setDistance(v: number) { cm = Math.min(FAR, Math.max(NEAR, v)); on.distance(cm); }

  // 進度：一面一格，正在噴的那格比較長。大字是整體進度，只會往前
  const prog = document.createElement('div'); prog.className = 'prog'; prog.setAttribute('role', 'progressbar'); prog.setAttribute('aria-label', '噴漆進度');
  const cells = document.createElement('div'), num = document.createElement('strong'), side = document.createElement('span'); prog.append(cells, num, side);

  const mute = document.createElement('button');
  mute.className = 'mute'; mute.setAttribute('aria-label', '靜音');
  mute.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="#fff"/><path class="on" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="off" d="m16 9.5 5 5m0-5-5 5"/></svg>';
  const setMute = (v: boolean) => { mute.setAttribute('aria-pressed', String(v)); on.mute(v); };
  mute.onclick = () => setMute(mute.getAttribute('aria-pressed') !== 'true');
  setMute(muted);

  const button = (text: string, cls: string, fn: () => void) => {
    const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = fn; return b;
  };
  // 回首頁：已經噴了漆就先問一聲
  const back = button('', 'back', () => { if (on.painted()) ask(true); else on.home(); });
  back.setAttribute('aria-label', '回首頁'); back.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M14.500 4.500 7 12l7.500 7.500"/></svg>';
  const sure = document.createElement('div'); sure.className = 'sure'; sure.setAttribute('role', 'group'); sure.setAttribute('aria-label', '放棄這台？'); sure.hidden = true;
  const say = document.createElement('span'); say.textContent = '放棄這台？';
  const drop = button('放棄', 'accent', () => { ask(false); on.home(); }), stay = button('繼續噴', 'line', () => ask(false)); sure.append(say, drop, stay);
  function ask(v: boolean) { sure.hidden = !v; back.hidden = v; ui.classList.toggle('asking', v); if (v) stay.focus({ preventScroll: true }); }
  // 存檔狀態：存好了閃一下；存不進去就一直掛著
  const kept = document.createElement('span'); kept.className = 'kept'; kept.setAttribute('role', 'status'); let lastKept = 0;
  onSave((ok) => {
    kept.classList.toggle('bad', !ok); if (!ok) { kept.textContent = '這個瀏覽器存不了進度'; return; }
    if (performance.now() - lastKept < 12000 && kept.textContent === '已存檔') return;
    lastKept = performance.now(); kept.textContent = '已存檔'; replay(kept);
  });
  top.append(back, sure, kept, mute);
  const undo = button('復原', 'text undo', on.undo);
  undo.setAttribute('aria-label', '復原上一筆');
  const next = button('這面好了', 'accent next', on.next); next.hidden = true;
  // 流漆計數：流了才出現
  const runs = document.createElement('div'); runs.className = 'runs'; runs.setAttribute('role', 'status'); runs.hidden = true;
  runs.innerHTML = '<svg viewBox="0 0 16 22" width="16" height="22" aria-hidden="true"><path d="M8 0c3 6 7 9 7 14a7 7 0 0 1-14 0C1 9 5 6 8 0z" fill="currentColor"/></svg><b></b>';
  const runCount = runs.lastElementChild as HTMLElement;
  const replay = (el: HTMLElement) => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };
  ui.append(bar, prog, undo, next, runs);

  const panel = document.getElementById('result')!;
  const save = button('存成品圖', 'accent', on.save), again = button('再噴一台', 'line', on.again), other = button('換車', 'line', on.home);
  const acts = document.createElement('div'); acts.className = 'acts'; acts.append(save, again, other);

  addEventListener('wheel', (e) => { if (!ui.hidden && !(e.target as Element).closest('#dbg')) setDistance(cm + Math.sign(e.deltaY) * 0.7); }, { passive: true });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !back.hidden) { back.click(); return; }
    if (e.key === 'Escape' && !sure.hidden) { ask(false); return; }
    if (ui.hidden) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (!undo.disabled) on.undo(); return; }
    if (e.key === 'Enter' && !next.hidden && !(e.target instanceof HTMLButtonElement)) { on.next(); return; }
    const i = Number(e.key) - 1;
    if (!e.ctrlKey && !e.metaKey && COLORS[i]) pick(i);
  });

  const hint = document.getElementById('hint')!;
  addEventListener('pointerdown', () => hint.setAttribute('hidden', ''), { capture: true });

  const ring = document.getElementById('ring')!;
  setDistance(cm); pick(0);
  return {
    /** 噴點圈；radius 為 0 就藏起來。hot：這裡已經太厚，該移開了 */
    ring(x: number, y: number, radius: number, hot = false) {
      ring.style.opacity = radius ? '1' : '0'; ring.classList.toggle('hot', hot);
      if (radius) ring.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${radius / 50})`;
    },
    canUndo(v: boolean) { undo.disabled = !v; },
    /** 手勢提示，碰到就消失 */
    hint(kind: 'spray' | 'peel' | 'peel side') { hint.removeAttribute('style'); hint.setAttribute('class', kind); hint.removeAttribute('hidden'); },
    progress(i: number, total: number, v: number) {
      while (cells.children.length < total) cells.append(document.createElement('i'));
      [...cells.children].forEach((c, k) => { (c as HTMLElement).style.setProperty('--v', String(k < i ? 1 : k === i ? v : 0)); c.className = k < i || v >= 1 && k === i ? 'done' : k === i ? 'now' : ''; });
      const all = Math.floor(((i + v) / total) * 100 + 1e-6), text = `${all}%`, where = `第 ${i + 1}/${total} 面`;
      if (num.textContent !== text) num.textContent = text;
      if (side.textContent !== where) side.textContent = where;
      prog.setAttribute('aria-valuenow', String(all)); prog.setAttribute('aria-valuetext', `${where}，整體 ${text}`);
    },
    pop() { replay(num); },
    /** 噴得差不多了：可以換面，也可以繼續補 */
    next(v: boolean) { if (next.hidden === v) { next.hidden = !v; if (v) replay(next); } },
    /** 目前流了幾道 */
    runs(n: number) {
      if (runCount.textContent === String(n)) return;
      const more = n > Number(runCount.textContent); runCount.textContent = String(n);
      runs.setAttribute('aria-label', `流漆 ${n} 道`); runs.hidden = !n; if (more) replay(runs);
    },
    /** 撕膠帶時只留靜音 */
    peeling(v: boolean) { ui.classList.toggle('peeling', v); },
    playing(v: boolean) { ui.hidden = !v; ask(false); panel.hidden = true; if (v) setDistance(tuning.startDistance); },
    /** 首頁沒有上一頁 */
    canLeave(v: boolean) { ask(false); back.hidden = !v; },
    panelSize() { return panel.getBoundingClientRect(); },
    /** 顯示成績，回傳面板尺寸讓鏡頭避開 */
    result(r: Report) {
      const el = (tag: string, cls: string, text: string) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
      const rows = document.createElement('dl');
      again.textContent = r.again;
      for (const [k, v] of r.rows) {
        const row = document.createElement('div'); row.append(el('dt', '', k), el('dd', '', v)); rows.append(row);
      }
      const head = document.createElement('div'); head.className = 'head';
      const said = document.createElement('div'); said.append(el('p', 'quip', r.quip), el('p', 'sub', r.sub));
      const grade = el('strong', 'grade', r.grade); grade.setAttribute('aria-label', `等級 ${r.grade}`);
      head.append(grade, said);
      panel.replaceChildren(head, rows, acts);
      panel.hidden = false; save.disabled = true;
      return panel.getBoundingClientRect();
    },
    saveReady() { save.disabled = false; },
    spraying(v: boolean) { if (v && !sure.hidden) ask(false); ui.classList.toggle('dim', v); top.classList.toggle('dim', v); }, // 問要不要放棄時直接繼續噴 = 不放棄
  };
}
