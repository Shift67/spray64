import * as THREE from 'three';
import type { Portrait } from './portrait';
import { TEXT } from './text';

/** 盒子、吊卡上印的東西。版面數字是六張實品照片拉正後量出來的，不要憑感覺改；標誌、廠牌、車名、圖都是自己的 */
export const SANS = '-apple-system, "Helvetica Neue", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

/** side、hero 已經裁到車子的實際外框 */
export interface Label { maker: string; name: string; livery: string; color: string; no: number; side: Portrait; hero: Portrait }
/** 紙盒正面，寬：高 = 2.23：1。數字是佔盒面寬、高的百分比：[左, 右, 上, 下] */
export const FACE = { ratio: 2.23, split: 64, last: [2, 54, 9, 35], one: [8, 47, 38.5, 65], right: 97.5, name: [14.5, 20], livery: 27.5, line: [70, 97.5, 26], car: [28, 96.5, 95.5], tall: 56 } as const;
/** 吊卡兩種：clear 上方透明、full 背卡滿版。百分比以塑膠殼外框為準，不含下面的凸耳 */
/** 背卡上的情境大車怎麼拍：轉幾度（180 是正側面）、俯視幾度、鏡頭多廣。越廣車頭越大、越有氣勢 */
export const HERO = { yaw: 229, pitch: 7, fov: 29 };
export const SHELL = {
  clear: { ratio: 1.58, card: [3, 96, 14, 97], hole: [35, 62, 3, 10.5], logo: [9, 34, 17, 25], hero: [9, 89, 26, 47], bubble: [5, 89, 54, 71.5], car: [16, 78, 70], box: [3, 91, 72, 97] },
  full: { ratio: 1.41, card: [3, 96, 2, 97], hole: [37, 63, 4.5, 14.5], logo: [9, 34, 5, 14], hero: [9, 89, 17.5, 42], bubble: [5, 89, 48.5, 70], car: [16, 78, 68], box: [3, 91, 71, 99] },
} as const;
/** 凸耳：左右、往下凸出多少 */
export const TAB = [34, 60, 7.5] as const;
export type ShellKind = keyof typeof SHELL;
/** 第幾號盒子是哪一種吊卡、哪一種背景、掛孔開不開口 */
export const kindOf = (no: number): ShellKind => ((no * 7) % 5 < 3 ? 'clear' : 'full');
export const hookOf = (no: number) => kindOf(no) === 'full' && no % 2 === 0;

const lum = (c: string) => { const k = new THREE.Color(c); return k.r * 0.3 + k.g * 0.6 + k.b * 0.1; };
/** 右邊色塊的深灰；黑色、墨綠這種很深的車改用淺一階的，標誌才看得到 */
export const greyOf = (color: string) => ((Math.max(lum(color), 0.029) + 0.05) / (Math.min(lum(color), 0.029) + 0.05) < 1.35 || lum(color) < 0.02 ? '#5d6164' : '#2e3032');
const page = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return [c, c.getContext('2d')!] as const; };

/** 粗斜體的字形，自己畫的：切角、等寬筆畫。w、h 是一個字的寬高 */
function glyph(ch: string, w: number, h: number): number[][][] {
  const t = h * 0.26, c = h * 0.16, e = t * 0.85;
  return ({
    L: [[[0, 0], [t, 0], [t, h - t], [w, h - t], [w, h], [0, h]]],
    A: [[[c, 0], [w - c, 0], [w, c], [w, h], [w - t, h], [w - t, h * 0.72], [t, h * 0.72], [t, h], [0, h], [0, c]], [[t, h * 0.24], [w - t, h * 0.24], [w - t, h * 0.5], [t, h * 0.5]]],
    S: [[[c, 0], [w, 0], [w, t * 0.9], [t, t * 0.9], [t, h * 0.4], [w - c, h * 0.4], [w, h * 0.4 + c], [w, h - c], [w - c, h], [0, h], [0, h - t * 0.9], [w - t, h - t * 0.9], [w - t, h * 0.63], [c, h * 0.63], [0, h * 0.63 - c], [0, c]]],
    T: [[[0, 0], [w, 0], [w, t], [w / 2 + t / 2, t], [w / 2 + t / 2, h], [w / 2 - t / 2, h], [w / 2 - t / 2, t], [0, t]]],
    O: [[[c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]], [[t, t], [w - t, t], [w - t, h - t], [t, h - t]]],
    N: [[[0, 0], [t, 0], [w - t, h * 0.55], [w - t, 0], [w, 0], [w, h], [w - t, h], [t, h * 0.45], [t, h], [0, h]]],
    E: [[[0, 0], [w, 0], [w, e], [t, e], [t, h * 0.38], [w * 0.88, h * 0.38], [w * 0.88, h * 0.62], [t, h * 0.62], [t, h - e], [w, h - e], [w, h], [0, h]]],
  } as Record<string, number[][][]>)[ch];
}
/** 一個字撐滿 x0..x1、y0..y1（像素） */
function word(g: CanvasRenderingContext2D, s: string, x0: number, x1: number, y0: number, y1: number) {
  const h = y1 - y0, lean = 0.2 * h, n = s.length, w = (x1 - x0 - lean) / (n + (n - 1) * 0.09);
  [...s].forEach((ch, i) => { g.beginPath(); for (const p of glyph(ch, w, h)) { p.forEach(([a, b], k) => { const x = x0 + i * w * 1.09 + a + (h - b) * 0.2; if (k) g.lineTo(x, y0 + b); else g.moveTo(x, y0 + b); }); g.closePath(); } g.fill('evenodd'); });
}
/** 白色小標誌：兩行，撐滿 x0..x1、y0..y1 */
function mark(g: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number, ink: string) {
  const w = x1 - x0, h = y1 - y0; g.fillStyle = ink; word(g, 'LAST', x0, x1, y0, y0 + h * 0.46); word(g, 'ONE', x0 + w * 0.12, x1 - w * 0.12, y0 + h * 0.53, y1);
}
/** 寫一行字，上緣剛好貼著 y */
function line(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, align: CanvasTextAlign, weight = 400, max = 1e4) { g.font = `${weight} ${size}px ${SANS}`; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y + g.measureText(s).actualBoundingBoxAscent, max); }
/** 地上的影子：中間深、邊緣淡 */
function shade(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, r: number, a = 0.6) {
  g.save(); g.translate((x0 + x1) / 2, y); g.scale((x1 - x0) / 2 / r, 1); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, `rgba(6,6,7,${a})`); q.addColorStop(0.62, `rgba(6,6,7,${a * 0.75})`); q.addColorStop(1, 'rgba(6,6,7,0)'); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
}

/** 車身投影在地上的影子，照實際的四個角畫。k：圖縮放幾倍；x、y：圖擺在哪 */
function ground(g: CanvasRenderingContext2D, p: Portrait, x: number, y: number, k: number, a = 0.85) {
  const f = p.feet, cx = (f[0][0] + f[2][0]) / 2, cy = (f[0][1] + f[2][1]) / 2; g.save(); g.shadowColor = `rgba(4,4,5,${a})`; g.fillStyle = '#000'; for (const [grow, blur] of [[1.03, 0.045], [0.94, 0.018]]) { g.shadowBlur = p.width * k * blur; g.shadowOffsetX = 9000; g.beginPath(); f.forEach(([u, v], i) => { const px = x + (cx + (u - cx) * grow) * k - 9000, py = y + (cy + (v - cy) * grow) * k; if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); g.fill(); } g.restore();
}

/** 紙盒正面。左 64% 跟著車色，右 36% 深灰；車的右緣和輪胎底固定，往左上方長 */
export function boxFace(l: Label, W = 1784) {
  const H = Math.round(W / FACE.ratio), [c, g] = page(W, H), X = (v: number) => (v * W) / 100, Y = (v: number) => (v * H) / 100, grey = greyOf(l.color), cut = Math.round(X(FACE.split));
  g.fillStyle = l.color; g.fillRect(0, 0, W, H); g.fillStyle = grey; g.fillRect(cut, 0, W - cut, H);
  for (const [s, [x0, x1, y0, y1]] of [['LAST', FACE.last], ['ONE', FACE.one]] as const) word(g, s, X(x0), X(x1), Y(y0), Y(y1));
  g.fillStyle = '#f4f4f2'; const room = X(FACE.right - FACE.split - 1.5); line(g, l.maker, X(FACE.right), Y(FACE.name[0]), Y(5.6), 'right', 400, room); line(g, l.name, X(FACE.right), Y(FACE.name[1]), Y(5.6), 'right', 400, room);
  const [a, b, y] = FACE.line; g.fillRect(X(a), Y(y) - Y(0.25), X(b - a), Math.max(1, Y(0.5))); line(g, l.livery, X(FACE.right), Y(FACE.livery), Y(5), 'right', 400, room);
  const [x0, x1, floor] = FACE.car, k = Math.min(X(x1 - x0) / l.side.width, Y(FACE.tall) / l.side.height), w = l.side.width * k, h = l.side.height * k;
  shade(g, X(x1) - w * 0.98, X(x1) - w * 0.02, Y(floor) - Y(0.4), Y(2.6)); g.imageSmoothingQuality = 'high'; g.drawImage(l.side, X(x1) - w, Y(floor) - h, w, h); return c;
}
/** 盒頂：接著正面的顏色，標誌排成一行 */
export function boxTop(l: Label, ratio: number, W = 892) {
  const H = W * ratio, [c, g] = page(W, H), grey = greyOf(l.color), cut = Math.round(W * 0.64), h = H * 0.3; g.fillStyle = l.color; g.fillRect(0, 0, W, H); g.fillStyle = grey; g.fillRect(cut, 0, W - cut, H);
  word(g, 'LAST', W * 0.05, W * 0.33, H * 0.35, H * 0.35 + h); word(g, 'ONE', W * 0.36, W * 0.57, H * 0.35, H * 0.35 + h); g.fillStyle = '#f4f4f2'; line(g, l.maker, W * 0.965, H * 0.36, H * 0.11, 'right', 400, W * 0.29); line(g, l.name, W * 0.965, H * 0.52, H * 0.11, 'right', 400, W * 0.29); return c;
}
/** 盒底：條碼樣子的線、編號 */
export function boxBottom(l: Label, ratio: number, W = 892) {
  const H = W * ratio, [c, g] = page(W, H), grey = greyOf(l.color); g.fillStyle = grey; g.fillRect(0, 0, W, H); g.fillStyle = l.color; g.fillRect(0, 0, W * 0.02, H);
  bars(g, l, W * 0.7, H * 0.2, W * 0.25, H * 0.6);
  g.fillStyle = '#d9d9d6'; line(g, `${l.maker} ${l.name}`, W * 0.06, H * 0.24, H * 0.13, 'left', 600, W * 0.6); line(g, l.livery, W * 0.06, H * 0.42, H * 0.1, 'left', 400, W * 0.6); line(g, TEXT.box.scale, W * 0.06, H * 0.6, H * 0.085, 'left'); line(g, TEXT.box.age, W * 0.06, H * 0.72, H * 0.085, 'left'); return c;
}
/** 盒背：大一點的車圖，旁邊一段字 */
export function boxBack(l: Label, W = 1100) {
  const H = Math.round(W / FACE.ratio), [c, g] = page(W, H), grey = greyOf(l.color); g.fillStyle = grey; g.fillRect(0, 0, W, H); g.fillStyle = l.color; g.fillRect(0, H * 0.7, W, H * 0.3);
  const k = Math.min((W * 0.6) / l.hero.width, (H * 0.8) / l.hero.height), w = l.hero.width * k, h = l.hero.height * k; ground(g, l.hero, W * 0.04, H * 0.9 - h, k); g.drawImage(l.hero, W * 0.04, H * 0.9 - h, w, h);
  g.fillStyle = '#f4f4f2'; line(g, l.maker, W * 0.96, H * 0.13, H * 0.07, 'right', 400, W * 0.32); line(g, l.name, W * 0.96, H * 0.22, H * 0.07, 'right', 600, W * 0.32); g.fillRect(W * 0.7, H * 0.33, W * 0.26, 2); line(g, TEXT.box.scale, W * 0.96, H * 0.38, H * 0.05, 'right'); line(g, TEXT.box.body, W * 0.96, H * 0.46, H * 0.05, 'right'); return c;
}
/** 盒子的側邊：上面車色帶標誌，下面深灰帶車名、編號。tongue：後面多一段素面的盒舌（佔這張圖寬的幾成） */
export function boxEnd(l: Label, w: number, h: number, tongue = 0) {
  const [c, g] = page(w, h), W = w * (1 - tongue), grey = greyOf(l.color); g.fillStyle = grey; g.fillRect(0, 0, w, h); g.fillStyle = l.color; g.fillRect(tongue ? w - W : 0, 0, W, h * 0.52); const x = tongue ? w - W : 0;
  mark(g, x + W * 0.2, x + W * 0.82, h * 0.1, h * 0.42, grey); g.fillStyle = '#f4f4f2'; line(g, l.maker, x + W / 2, h * 0.6, h * 0.07, 'center', 400, W * 0.88); line(g, l.name, x + W / 2, h * 0.69, h * 0.07, 'center', 600, W * 0.88); line(g, `${TEXT.box.no}${String(l.no).padStart(4, '0')}`, x + W / 2, h * 0.85, h * 0.055, 'center', 400, W * 0.88); return c;
}

/** 背卡的情境：晚上的街、雪山公路、車庫、海邊傍晚。平塗，自己畫的。logo：標誌的範圍，後面不放亮的東西 */
function scene(g: CanvasRenderingContext2D, w: number, h: number, hz: number, kind: number, logo: number[]) {
  const box = (c: string, x: number, y: number, a: number, b: number) => { g.fillStyle = c; g.fillRect(x, y, a, b); }, poly = (c: string, ...p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) if (i) g.lineTo(p[i], p[i + 1]); else g.moveTo(p[0], p[1]); g.closePath(); g.fill(); };
  if (kind === 0) {
    box('#0f141c', 0, 0, w, hz); box('#19212d', 0, hz - w * 0.12, w, w * 0.12);
    for (let i = 0; i < 12; i++) { const a = i * w * 0.088 - w * 0.02, t = hz - w * (0.16 + ((i * 37) % 23) / 100); box('#161e29', a, t, w * 0.075, hz - t); }
    for (let i = 0; i < 8; i++) { const a = i * w * 0.135 - w * 0.03, t = hz - w * (0.09 + ((i * 53) % 19) / 100), q = w * 0.112; box('#0b0f15', a, t, q, hz - t); for (let y = t + w * 0.018, r = 0; y < hz - w * 0.025; y += w * 0.03, r++) for (let k = 0; k < 4; k++) { const x = a + q * (0.14 + k * 0.2); if ((i * 7 + r * 5 + k * 11) % 5 < 2 && (x < logo[0] - w * 0.03 || x > logo[1] + w * 0.015 || y > logo[3] + w * 0.01)) box((i + r + k) % 6 ? '#e2ab4e' : '#9fc0d0', x, y, q * 0.1, w * 0.014); } }
    box('#1b1a1e', 0, hz, w, h); for (let i = 0; i < 26; i++) { g.globalAlpha = 0.07 + ((i * 3) % 5) * 0.02; box(i % 4 ? '#e2ab4e' : '#9fc0d0', ((i * 211) % 100) * w * 0.01, hz + w * 0.004, w * 0.01, w * (0.03 + ((i * 7) % 6) * 0.018)); } g.globalAlpha = 1;
    poly('#d8d2c2', w * 0.46, h, w * 0.495, hz + w * 0.12, w * 0.505, hz + w * 0.12, w * 0.54, h); for (const x of [0.1, 0.93]) { box('#07090c', w * x, hz - w * 0.42, w * 0.008, w * 0.42); box('#07090c', w * x - (x < 0.5 ? 0 : w * 0.06), hz - w * 0.42, w * 0.068, w * 0.007); g.globalAlpha = 0.16; g.fillStyle = '#ffdf9a'; const cx = w * x + (x < 0.5 ? w * 0.064 : -w * 0.056); for (const r of [0.055, 0.034, 0.018]) { g.beginPath(); g.arc(cx, hz - w * 0.408, w * r, 0, 7); g.fill(); } g.globalAlpha = 1; }
  } else if (kind === 1) {
    box('#6d9bc0', 0, 0, w, hz); for (const [x, y, a] of [[0.02, 0.62, 0.4], [0.52, 0.5, 0.46], [0.2, 0.78, 0.5], [0.7, 0.83, 0.34]]) { g.globalAlpha = 0.55; box('#dbe7ee', x * w, hz * y, a * w, w * 0.012); box('#dbe7ee', (x + 0.06) * w, hz * y - w * 0.013, a * 0.55 * w, w * 0.014); g.globalAlpha = 1; }
    const t = Math.min(w * 0.36, hz * 0.8) / 0.36, px = w * 0.72, py = hz - t * 0.36; poly('#5a7286', px - w * 0.05 - t * 0.49, hz, px - w * 0.05, py, px + w * 0.05, py, px + w * 0.05 + t * 0.45, hz); poly('#eef3f6', px - w * 0.05, py, px + w * 0.05, py, px + w * 0.05 + t * 0.12, py + t * 0.096, px + w * 0.05 + t * 0.07, py + t * 0.08, px + w * 0.05 + t * 0.04, py + t * 0.125, px + w * 0.03, py + t * 0.085, px - w * 0.02, py + t * 0.14, px - w * 0.05 - t * 0.02, py + t * 0.085, px - w * 0.05 - t * 0.07, py + t * 0.12, px - w * 0.05 - t * 0.11, py + t * 0.081);
    poly('#435a4c', 0, hz - w * 0.05, w * 0.2, hz - w * 0.1, w * 0.4, hz - w * 0.035, w * 0.66, hz - w * 0.075, w, hz - w * 0.03, w, hz, 0, hz); for (let i = 0; i < 17; i++) { const x = ((i * 61) % 100) * w * 0.01, s = w * (0.02 + ((i * 7) % 4) * 0.005); poly('#2f4438', x, hz - s * 2.4, x + s, hz, x - s, hz); }
    box('#6f6455', 0, hz, w, h); poly('#494642', -w * 0.1, h, w * 0.3, hz, w * 0.62, hz, w * 1.4, h); for (let i = 0; i < 6; i++) { const a = hz + (h - hz) * (i / 6) ** 1.5, b = hz + (h - hz) * ((i + 0.5) / 6) ** 1.5; box('#d7c9a0', w * (0.46 + 0.02 * i), a, w * (0.006 + i * 0.004), b - a); }
  } else if (kind === 2) {
    box('#3b3f41', 0, 0, w, hz); for (let y = 0; y < hz; y += w * 0.032) box('#343839', w * 0.12, y, w * 0.62, w * 0.005); box('#2b2e30', w * 0.105, 0, w * 0.016, hz); box('#2b2e30', w * 0.74, 0, w * 0.016, hz);
    box('#a32a17', w * 0.8, hz - w * 0.2, w * 0.17, w * 0.2); for (let i = 1; i < 5; i++) box('#7d1f10', w * 0.81, hz - w * 0.2 + i * w * 0.038, w * 0.15, w * 0.006); for (let i = 0; i < 3; i++) { g.fillStyle = '#17181a'; g.beginPath(); g.arc(w * 0.05, hz - w * (0.045 + i * 0.075), w * 0.055, 0, 7); g.fill(); g.fillStyle = '#3b3f41'; g.beginPath(); g.arc(w * 0.05, hz - w * (0.045 + i * 0.075), w * 0.024, 0, 7); g.fill(); }
    for (const x of [0.71]) { g.globalAlpha = 0.13; poly('#ffe3ad', w * x - w * 0.03, hz * 0.4, w * x + w * 0.03, hz * 0.4, w * x + w * 0.24, hz + w * 0.2, w * x - w * 0.24, hz + w * 0.2); g.globalAlpha = 1; box('#111213', w * x - 1, 0, 3, hz * 0.34); poly('#1b1c1e', w * x - w * 0.018, hz * 0.33, w * x + w * 0.018, hz * 0.33, w * x + w * 0.05, hz * 0.4, w * x - w * 0.05, hz * 0.4); box('#ffe9bd', w * x - w * 0.034, hz * 0.4, w * 0.068, w * 0.008); }
    box('#57524b', 0, hz, w, h); for (let i = -7; i < 15; i++) poly('#4a463f', w * (i / 8), hz, w * (i / 8) + w * 0.004, hz, w * (0.5 + (i / 8 - 0.5) * 2.6) + w * 0.01, h, w * (0.5 + (i / 8 - 0.5) * 2.6), h); for (let i = 1; i < 7; i++) box('#4a463f', 0, hz + (h - hz) * (i / 7) ** 1.7, w, w * 0.003 + i);
  } else {
    ['#2b2944', '#4a3150', '#7a3d50', '#b0563f', '#dd8a40', '#efb45c'].forEach((c, i) => box(c, 0, (hz * i) / 6, w, hz / 6 + 1)); g.fillStyle = '#fbe3a0'; g.beginPath(); g.arc(w * 0.7, hz - w * 0.075, w * 0.085, 0, 7); g.fill();
    box('#2a3350', 0, hz - w * 0.03, w, h); for (let i = 0; i < 9; i++) { g.globalAlpha = 0.75 - i * 0.06; box('#f3c878', w * (0.7 - 0.05 + ((i * 5) % 4) * 0.012), hz - w * 0.024 + i * w * 0.011, w * (0.1 - ((i * 3) % 5) * 0.013), w * 0.005); } g.globalAlpha = 1;
    box('#3a2f33', 0, hz + w * 0.08, w, h); for (let i = 1; i < 9; i++) box('#2f262a', 0, hz + w * 0.08 + (h - hz) * (i / 9) ** 1.5, w, w * 0.004 + i * 0.6);
    for (const [x, t, s] of [[0.045, 0.13, 1], [0.95, 0.17, -1], [0.86, 0.1, 1]]) { g.strokeStyle = '#120f18'; g.lineWidth = w * 0.014; g.beginPath(); g.moveTo(w * x, hz + w * 0.09); g.quadraticCurveTo(w * (x + 0.02 * s), hz - w * t * 0.5, w * (x + 0.05 * s), hz - w * t); g.stroke(); for (let k = 0; k < 8; k++) { const a = -2.9 + k * 0.38; g.lineWidth = w * 0.011; g.beginPath(); g.moveTo(w * (x + 0.05 * s), hz - w * t); g.quadraticCurveTo(w * (x + 0.05 * s) + Math.cos(a) * w * 0.09, hz - w * t + Math.sin(a) * w * 0.09 - w * 0.02, w * (x + 0.05 * s) + Math.cos(a) * w * 0.15, hz - w * t + Math.sin(a) * w * 0.1 + w * 0.045); g.stroke(); } }
  }
}
/** 吊卡的背卡：上半是情境和斜前方的大車，左上白色標誌 */
export function backCard(l: Label, kind: ShellKind, W = 1024) {
  const s = SHELL[kind], [x0, x1, y0, y1] = s.card, k = W / (x1 - x0), v = (k * s.ratio), H = Math.round((y1 - y0) * v), [c, g] = page(W, H), X = (p: number) => (p - x0) * k, Y = (p: number) => (p - y0) * v;
  const [a, b, t, u] = s.hero, q = Math.min((X(b) - X(a)) / l.hero.width, (Y(u) - Y(t)) / l.hero.height), w = l.hero.width * q, h = l.hero.height * q, mid = (X(a) + X(b)) / 2;
  scene(g, W, H, Math.max(H * 0.1, Y(u) - h + l.hero.level * q), l.no % 4, [X(s.logo[0]), X(s.logo[1]), Y(s.logo[2]), Y(s.logo[3])]); ground(g, l.hero, mid - w / 2, Y(u) - h, q); g.imageSmoothingQuality = 'high'; g.drawImage(l.hero, mid - w / 2, Y(u) - h, w, h); mark(g, X(s.logo[0]), X(s.logo[1]), Y(s.logo[2]), Y(s.logo[3]), '#ffffff'); return c;
}
/** 像條碼的線和編號（不是真的條碼，掃不出東西） */
function bars(g: CanvasRenderingContext2D, l: Label, x: number, y: number, w: number, h: number) {
  g.fillStyle = '#f4f4f2'; g.fillRect(x, y, w, h); g.fillStyle = '#141414'; for (let i = 0, p = x + w * 0.08; p < x + w * 0.88; i++) { const b = w * (0.007 + ((i * 7 + l.no) % 4) * 0.0063); g.fillRect(p, y + h * 0.12, b, h * 0.6); p += b + w * (0.009 + ((i * 5 + l.no) % 3) * 0.0072); } line(g, `${TEXT.box.no}${String(l.no).padStart(4, '0')}`, x + w / 2, y + h * 0.78, h * 0.15, 'center', 600);
}
/** 背卡的背面：轉過來才看得到 */
export function cardBack(l: Label, kind: ShellKind, W = 720) {
  const s = SHELL[kind], [x0, x1, y0, y1] = s.card, H = Math.round(((y1 - y0) * s.ratio * W) / (x1 - x0)), [c, g] = page(W, H), grey = greyOf(l.color); g.fillStyle = grey; g.fillRect(0, 0, W, H); g.fillStyle = l.color; g.fillRect(0, H * 0.2, W, H * 0.29);
  mark(g, W * 0.07, W * 0.33, H * 0.05, H * 0.13, '#f4f4f2'); const k = Math.min((W * 0.84) / l.hero.width, (H * 0.27) / l.hero.height), w = l.hero.width * k, h = l.hero.height * k; ground(g, l.hero, (W - w) / 2, H * 0.51 - h, k); g.drawImage(l.hero, (W - w) / 2, H * 0.51 - h, w, h);
  g.fillStyle = '#f4f4f2'; line(g, l.maker, W * 0.07, H * 0.565, W * 0.052, 'left', 400, W * 0.86); line(g, l.name, W * 0.07, H * 0.61, W * 0.066, 'left', 600, W * 0.86); g.fillRect(W * 0.07, H * 0.672, W * 0.86, 2); [l.livery, TEXT.box.scale, TEXT.box.body, TEXT.box.age].forEach((t, i) => line(g, t, W * 0.07, H * (0.69 + i * 0.036), W * 0.036, 'left', 400, W * 0.86)); bars(g, l, W * 0.55, H * 0.85, W * 0.38, H * 0.105); return c;
}
export const texture = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
