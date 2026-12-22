export type Mode = 'spray' | 'turn';

export interface InputHandlers {
  /** 從這裡按下去是噴，還是轉車 */
  mode(x: number, y: number, touch: boolean): Mode;
  start(mode: Mode, x: number, y: number, touch: boolean): void;
  /** 滑鼠沒按時移動；離開畫面為 null */
  hover(at: { x: number; y: number; onCar: boolean } | null): void;
  move(mode: Mode, dx: number, dy: number, dt: number, x: number, y: number): void;
  end(mode: Mode, idle: number): void;
  /** 第二根手指下來了：剛才那一筆不算 */
  cancel(mode: Mode): void;
  /** 兩指：中點移動多少、張開幾倍、中點在哪 */
  pinch(dx: number, dy: number, scale: number, x: number, y: number): void;
  pinchEnd(): void;
}

/** 按下的瞬間決定模式並鎖定到放開，中途滑進滑出車身都不會變。第二根手指一碰就改成縮放、轉車。 */
export function bindInput(el: HTMLCanvasElement, h: InputHandlers) {
  const down = new Map<number, { x: number; y: number }>(); let id = -1, mode: Mode = 'turn', px = 0, py = 0, t = 0, two: { x: number; y: number; d: number } | null = null, spent = false;
  const middle = () => { const [a, b] = [...down.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  el.addEventListener('pointerdown', (e) => {
    const right = e.pointerType === 'mouse' && e.button !== 0; if (right && e.button !== 2) return;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch { /* 指標已消失 */ }
    if (id !== -1) { h.cancel(mode); id = -1; spent = true; }
    if (down.size === 2) { two = middle(); return; }
    if (spent || down.size > 1) return;
    id = e.pointerId; px = e.clientX; py = e.clientY; t = e.timeStamp; mode = right ? 'turn' : h.mode(px, py, e.pointerType !== 'mouse');
    el.style.cursor = mode === 'turn' ? 'grabbing' : 'crosshair'; h.start(mode, px, py, e.pointerType !== 'mouse');
  });
  el.addEventListener('pointermove', (e) => {
    const p = down.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (two && down.size === 2) { const m = middle(); h.pinch(m.x - two.x, m.y - two.y, m.d / two.d, m.x, m.y); two = m; return; }
    if (e.pointerId !== id) {
      if (id === -1 && !down.size && e.pointerType === 'mouse') { const onCar = h.mode(e.clientX, e.clientY, false) === 'spray'; el.style.cursor = onCar ? 'crosshair' : 'grab'; h.hover({ x: e.clientX, y: e.clientY, onCar }); }
      return;
    }
    const dt = (e.timeStamp - t) / 1000; h.move(mode, e.clientX - px, e.clientY - py, dt, e.clientX, e.clientY); px = e.clientX; py = e.clientY; t = e.timeStamp;
  });
  const end = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return; if (two && down.size < 2) { two = null; h.pinchEnd(); } if (!down.size) spent = false;
    if (e.pointerId !== id) return; id = -1; el.style.cursor = 'grab'; h.end(mode, (e.timeStamp - t) / 1000);
  };
  el.addEventListener('pointerleave', () => { if (id === -1) h.hover(null); });
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('contextmenu', (e) => e.preventDefault());
  // iOS：擋雙擊放大與長按放大鏡
  el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); document.addEventListener('gesturestart', (e) => e.preventDefault());
}
