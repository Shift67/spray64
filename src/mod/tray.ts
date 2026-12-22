/** 工作桌下方那排：工具、零件、下一步。直式在下面，手機橫放在右邊 */
export interface TrayItem { text: string; kind: 'accent' | 'line' | 'part'; run(): void; sub?: string; img?: string; count?: number; on?: boolean; off?: boolean }
export type HintKind = 'cw' | 'ccw' | 'up' | 'down' | 'saw' | 'hold' | 'flick';

export function buildTray() {
  const root = document.getElementById('bench')!, tray = root.querySelector<HTMLElement>('.tray')!, hint = document.getElementById('hint')!;
  return {
    show(v: boolean) { root.hidden = !v; if (!v) hint.setAttribute('hidden', ''); },
    set(items: TrayItem[]) {
      tray.replaceChildren(...items.map((it) => {
        const b = document.createElement('button'); b.className = it.kind; b.disabled = !!it.off; if (it.on !== undefined) b.setAttribute('aria-pressed', String(it.on));
        if (it.img) { const i = document.createElement('img'); i.src = it.img; i.alt = ''; b.append(i); }
        const t = document.createElement('span'); t.textContent = it.text; b.append(t);
        if (it.sub) { const s = document.createElement('small'); s.textContent = it.sub; b.append(s); }
        if (it.count !== undefined && it.count > 1) { const c = document.createElement('em'); c.textContent = `×${it.count}`; b.append(c); }
        b.onclick = it.run; return b;
      }));
      tray.classList.toggle('parts', items.some((i) => i.kind === 'part'));
    },
    dim(v: boolean) { root.classList.toggle('dim', v); },
    hint(kind: HintKind | null, x = 0, y = 0) {
      if (!kind) { hint.setAttribute('hidden', ''); return; }
      hint.style.left = `${x}px`; hint.style.top = `${y}px`; hint.setAttribute('class', `at ${kind}`); hint.removeAttribute('hidden');
    },
    /** 留給車的空位（px） */
    room() {
      const r = tray.getBoundingClientRect(), W = innerWidth, H = innerHeight, side = W / H >= 0.9 && H < 600;
      return side ? { x: 56, y: 8, w: W - 56 - Math.max(150, r.width + 24), h: H - 16 } : { x: 0, y: 56, w: W, h: H - 56 - Math.max(104, r.height + 28) };
    },
  };
}
