export type Mode = 'spray' | 'turn';

export interface InputHandlers {
  /** 從這裡按下去是噴，還是轉車。touch 是手指：噴點要往上移，才不會被手指擋住。筆和滑鼠不用 */
  mode(x: number, y: number, touch: boolean): Mode;
  start(mode: Mode, x: number, y: number, touch: boolean): void;
  /** 滑鼠沒按、筆懸在螢幕上方時移動；離開是 null */
  hover(at: { x: number; y: number; onCar: boolean } | null): void;
  move(mode: Mode, dx: number, dy: number, dt: number, x: number, y: number): void;
  end(mode: Mode, idle: number): void;
  /** 第二根手指下來了、或剛才那一下其實是手掌：不算 */
  cancel(mode: Mode): void;
  /** 兩指：中點移動多少、張開幾倍、中點在哪 */
  pinch(dx: number, dy: number, scale: number, x: number, y: number): void;
  pinchEnd(): void;
}

/** 剛用完筆的這段時間（毫秒）：貼著螢幕的手掌一律不理；再久一點，手指只拿來轉車、縮放 */
const PALM = 700, PEN_MODE = 20000;

/** 按下的瞬間決定模式並鎖定到放開，中途滑進滑出車身都不會變。第二根手指一碰就改成縮放、轉車。 */
export function bindInput(el: HTMLCanvasElement, h: InputHandlers) {
  const down = new Map<number, { x: number; y: number }>(); let id = -1, mode: Mode = 'turn', px = 0, py = 0, t = 0, two: { x: number; y: number; d: number } | null = null, spent = false, pen = -1, penAt = -1e9;
  const middle = () => { const [a, b] = [...down.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  /** 手掌：筆正在寫、剛寫完，或接觸面積大得不像手指 */
  const palm = (e: PointerEvent) => e.pointerType === 'touch' && (pen !== -1 || e.timeStamp - penAt < PALM || (e.timeStamp - penAt < PEN_MODE && Math.max(e.width, e.height) > 60));
  el.addEventListener('pointerdown', (e) => {
    const right = e.pointerType === 'mouse' && e.button !== 0; if ((right && e.button !== 2) || palm(e)) return;
    if (e.pointerType === 'pen') { // 筆一下來，先碰到的手掌都不算
      penAt = e.timeStamp; pen = e.pointerId; if (id !== -1) h.cancel(mode); if (two) h.pinchEnd(); two = null; id = -1; spent = false; down.clear();
    }
    down.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch { /* 指標已消失 */ }
    if (id !== -1) { h.cancel(mode); id = -1; spent = true; }
    if (down.size === 2) { two = middle(); return; }
    if (spent || down.size > 1) return;
    const touch = e.pointerType === 'touch', turn = right || (touch && e.timeStamp - penAt < PEN_MODE); id = e.pointerId; px = e.clientX; py = e.clientY; t = e.timeStamp; mode = turn ? 'turn' : h.mode(px, py, touch);
    el.style.cursor = mode === 'turn' ? 'grabbing' : 'crosshair'; h.start(mode, px, py, touch);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'pen') penAt = e.timeStamp;
    const p = down.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (two && down.size === 2) { const m = middle(); h.pinch(m.x - two.x, m.y - two.y, m.d / two.d, m.x, m.y); two = m; return; }
    if (e.pointerId !== id) {
      if (id === -1 && !down.size && e.pointerType !== 'touch') { const onCar = h.mode(e.clientX, e.clientY, false) === 'spray'; el.style.cursor = onCar ? 'crosshair' : 'grab'; h.hover({ x: e.clientX, y: e.clientY, onCar }); }
      return;
    }
    const dt = (e.timeStamp - t) / 1000; h.move(mode, e.clientX - px, e.clientY - py, dt, e.clientX, e.clientY); px = e.clientX; py = e.clientY; t = e.timeStamp;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId === pen) { pen = -1; penAt = e.timeStamp; }
    if (!down.delete(e.pointerId)) return; if (two && down.size < 2) { two = null; h.pinchEnd(); } if (!down.size) spent = false;
    if (e.pointerId !== id) return; id = -1; el.style.cursor = 'grab'; h.end(mode, (e.timeStamp - t) / 1000);
  };
  el.addEventListener('pointerleave', () => { if (id === -1) h.hover(null); });
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('contextmenu', (e) => e.preventDefault());
  // iOS：擋雙擊放大與長按放大鏡
  el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); document.addEventListener('gesturestart', (e) => e.preventDefault());
}
