import { COLORS } from './colors';
import { tuning } from './tuning';

export const NEAR = 5, FAR = 25;

/** 顏色列、距離滑桿、噴點圈 */
export function buildUi(on: { color(i: number): void; distance(cm: number): void; mute(v: boolean): void }, muted: boolean) {
  const ui = document.getElementById('ui')!;
  const bar = document.createElement('div'); bar.className = 'colors'; bar.setAttribute('role', 'radiogroup'); bar.setAttribute('aria-label', '漆色');
  const buttons = COLORS.map((c, i) => {
    const b = document.createElement('button');
    b.setAttribute('role', 'radio'); b.setAttribute('aria-label', c.name);
    const dot = document.createElement('i'); dot.style.background = c.hex; b.append(dot);
    b.onclick = () => pick(i);
    bar.append(b); return b;
  });
  function pick(i: number) { buttons.forEach((b, k) => b.setAttribute('aria-checked', String(k === i))); on.color(i); }

  const slider = document.createElement('div');
  slider.className = 'dist'; slider.tabIndex = 0;
  for (const [k, v] of Object.entries({ role: 'slider', 'aria-label': '噴槍距離（公分）', 'aria-orientation': 'vertical', 'aria-valuemin': NEAR, 'aria-valuemax': FAR })) slider.setAttribute(k, String(v));
  const rail = document.createElement('i'), thumb = document.createElement('b');
  slider.append(rail, thumb);
  let cm = tuning.startDistance;
  function setDistance(v: number) {
    cm = Math.min(FAR, Math.max(NEAR, v));
    const t = (cm - NEAR) / (FAR - NEAR);
    thumb.style.bottom = `calc(${t * 100}% - ${t * 44}px)`; thumb.textContent = String(Math.round(cm));
    slider.setAttribute('aria-valuenow', String(Math.round(cm)));
    on.distance(cm);
  }
  const fromY = (e: PointerEvent) => { const r = slider.getBoundingClientRect(); setDistance(NEAR + ((r.bottom - 22 - e.clientY) / (r.height - 44)) * (FAR - NEAR)); };
  slider.addEventListener('pointerdown', (e) => { slider.setPointerCapture(e.pointerId); fromY(e); });
  slider.addEventListener('pointermove', (e) => { if (slider.hasPointerCapture(e.pointerId)) fromY(e); });
  slider.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  slider.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) { setDistance(cm + d); e.preventDefault(); }
  });

  const mute = document.createElement('button');
  mute.className = 'mute'; mute.setAttribute('aria-label', '靜音');
  mute.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="#fff"/><path class="on" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="off" d="m16 9.5 5 5m0-5-5 5"/></svg>';
  const setMute = (v: boolean) => { mute.setAttribute('aria-pressed', String(v)); on.mute(v); };
  mute.onclick = () => setMute(mute.getAttribute('aria-pressed') !== 'true');
  setMute(muted);
  ui.append(bar, slider, mute);

  addEventListener('wheel', (e) => { if (!(e.target as Element).closest('#dbg')) setDistance(cm + Math.sign(e.deltaY) * 0.7); }, { passive: true });
  addEventListener('keydown', (e) => { const i = Number(e.key) - 1; if (!e.ctrlKey && !e.metaKey && COLORS[i]) pick(i); });

  const ring = document.getElementById('ring')!;
  setDistance(cm); pick(0);
  return {
    /** 噴點圈；radius 為 0 就藏起來 */
    ring(x: number, y: number, radius: number) {
      ring.style.opacity = radius ? '1' : '0';
      if (radius) ring.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${radius / 50})`;
    },
    spraying(v: boolean) { ui.classList.toggle('dim', v); },
  };
}
