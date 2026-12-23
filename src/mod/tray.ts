import { say } from '../device';
import { rem, sideways, size } from '../size';
/** 工作桌下方那排：工具、零件、下一步。直式在下面，手機橫放在右邊 */
export interface TrayItem { text: string; kind: 'accent' | 'line' | 'part' | 'can'; color?: string; warn?: boolean; run(): void; sub?: string; img?: string; count?: number; on?: boolean; off?: boolean; /** 紙條上接下來要做的，框會亮 */ next?: boolean }
export type HintKind = 'cw' | 'ccw' | 'up' | 'down' | 'saw' | 'hold' | 'flick' | 'tap' | 'slide';

export function buildTray() {
  const root = document.getElementById('bench')!, tray = root.querySelector<HTMLElement>('.tray')!, hint = document.getElementById('hint')!, cap = document.getElementById('say')!, line = cap.querySelector('b')!, job = cap.querySelector('small')!, tip = cap.querySelector('em')!, bar = cap.querySelector('i')!;
  return {
    /** 這一步要做什麼，一句話；done 是做到哪（0..1） */
    say(s: string | null, done = -1) { const text = s && say(s); cap.hidden = !text; if (text && line.textContent !== text) line.textContent = text; bar.parentElement!.hidden = done < 0; bar.style.transform = `scaleX(${Math.max(0, done)})`; },
    /** 小字：做到第幾步、訣竅 */
    note(a = '', b = '') { job.textContent = a; tip.textContent = say(b); },
    show(v: boolean) { root.hidden = !v; if (!v) cap.hidden = true; if (!v) hint.setAttribute('hidden', ''); },
    set(items: TrayItem[]) {
      tray.replaceChildren(...items.map((it) => {
        const b = document.createElement('button'); b.className = it.next ? `${it.kind} next` : it.kind; b.disabled = !!it.off; if (it.on !== undefined) b.setAttribute('aria-pressed', String(it.on));
        if (it.color) { const q = document.createElement('i'); q.style.background = it.color; b.append(q); }
        if (it.img) { const i = document.createElement('img'); i.src = it.img; i.alt = ''; b.append(i); }
        const t = document.createElement('span'); t.textContent = it.text; b.append(t);
        if (it.sub) { const s = document.createElement('small'); s.textContent = it.sub; if (it.warn) s.className = 'warn'; b.append(s); }
        if (it.count !== undefined && it.count > 1) { const c = document.createElement('em'); c.textContent = `×${it.count}`; b.append(c); }
        b.onclick = it.run; return b;
      }));
      tray.classList.toggle('many', items.length > 4 && !items.some((i) => i.kind === 'part')); tray.classList.toggle('parts', items.some((i) => i.kind === 'part'));
    },
    dim(v: boolean) { root.classList.toggle('dim', v); },
    hint(kind: HintKind | null, x = 0, y = 0) {
      if (!kind) { hint.setAttribute('hidden', ''); return; }
      hint.style.left = `${x}px`; hint.style.top = `${y}px`; hint.setAttribute('class', `at ${kind}`); hint.removeAttribute('hidden');
    },
    /** 留給車的空位（px） */
    room() {
      const r = tray.getBoundingClientRect(), W = size.w, H = size.safe, side = sideways(), c = cap.hidden ? 0 : cap.offsetHeight, top = c ? rem(66) + c : rem(56);
      return side ? { x: 56, y: 8, w: W - 56 - Math.max(150, r.width + 24), h: H - 16 - (c ? c + 8 : 0) } : { x: 0, y: top, w: W, h: Math.min(H - rem(104), r.top - rem(16)) - top };
    },
  };
}
