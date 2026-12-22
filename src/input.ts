import * as THREE from 'three';

export type Mode = 'spray' | 'turn';

export interface InputHandlers {
  /** 這個螢幕點（NDC）底下是不是車 */
  hitsCar(ndc: THREE.Vector2, touch: boolean): boolean;
  start(mode: Mode, x: number, y: number, touch: boolean): void;
  /** 滑鼠沒按時移動；離開畫面為 null */
  hover(at: { x: number; y: number; onCar: boolean } | null): void;
  move(mode: Mode, dx: number, dy: number, dt: number, x: number, y: number): void;
  end(mode: Mode, idle: number): void;
}

/** 按下的瞬間決定模式並鎖定到放開，中途滑進滑出車身都不會變。 */
export function bindInput(el: HTMLCanvasElement, h: InputHandlers) {
  let id = -1, mode: Mode = 'turn', px = 0, py = 0, t = 0;
  const ndc = (e: PointerEvent) => new THREE.Vector2((e.clientX / el.clientWidth) * 2 - 1, 1 - (e.clientY / el.clientHeight) * 2);

  el.addEventListener('pointerdown', (e) => {
    if (id !== -1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    id = e.pointerId; px = e.clientX; py = e.clientY; t = e.timeStamp;
    try { el.setPointerCapture(id); } catch { /* 指標已消失 */ }
    mode = h.hitsCar(ndc(e), e.pointerType !== 'mouse') ? 'spray' : 'turn';
    el.style.cursor = mode === 'turn' ? 'grabbing' : 'crosshair';
    h.start(mode, px, py, e.pointerType !== 'mouse');
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) {
      if (id === -1 && e.pointerType === 'mouse') { const onCar = h.hitsCar(ndc(e), false); el.style.cursor = onCar ? 'crosshair' : 'grab'; h.hover({ x: e.clientX, y: e.clientY, onCar }); }
      return;
    }
    const dt = (e.timeStamp - t) / 1000;
    h.move(mode, e.clientX - px, e.clientY - py, dt, e.clientX, e.clientY);
    px = e.clientX; py = e.clientY; t = e.timeStamp;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1; el.style.cursor = 'grab';
    h.end(mode, (e.timeStamp - t) / 1000);
  };
  el.addEventListener('pointerleave', () => { if (id === -1) h.hover(null); });
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  // iOS：擋雙擊放大與長按放大鏡
  el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
