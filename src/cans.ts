import * as THREE from 'three';
import { TEXT } from './text';

/** 漆的種類。solid 一般色漆、primer 底漆、candy 透明色漆、neon 螢光、clear 金油 */
export type Kind = 'solid' | 'primer' | 'candy' | 'neon' | 'clear';
export const KIND_ID: Record<Kind, number> = { solid: 0, primer: 1, candy: 2, neon: 3, clear: 4 };
export interface Can {
  id: string; name: string; hex: string; kind: Kind;
  /** 罐子上寫的小字 */
  type: string;
  /** 0 素色 .. 1 金屬；0.5 附近是珍珠，轉車會變色 */
  metal: number;
  /** 0 消光 .. 1 亮面 */
  sheen: number; price: number;
  /** 漆裡已經帶多少金油（0..1）。只有調好的原色才有 */
  clear?: number;
}
const c = (id: string, hex: string, type: keyof typeof TEXT.canTypes, kind: Kind = 'solid', metal = 0, sheen = 1, price = 60): Can => ({ id, name: TEXT.cans[id], hex, type: TEXT.canTypes[type], kind, metal, sheen, price });
/** 所有噴漆罐，名字在 text.ts。前六個的順序不能動（舊存檔用編號記顏色），新的加在後面 */
export const CANS: Can[] = [
  c('red', '#b80f14', 'solid'), c('navy', '#0d2a78', 'solid'), c('yellow', '#f2b400', 'solid'), c('white', '#e9e7e1', 'solid'), c('black', '#0b0b0d', 'solid'), c('silver', '#b9bdc2', 'metal', 'solid', 0.88, 1, 75),
  c('pgrey', '#83868a', 'primer', 'primer', 0, 0, 50), c('pwhite', '#d6d5cf', 'primer', 'primer', 0, 0, 50), c('pblack', '#1b1b1d', 'primer', 'primer', 0, 0, 50),
  c('gloss', '#e8eef2', 'clear', 'clear', 0, 1, 70), c('semi', '#b4babd', 'clear', 'clear', 0, 0.5, 70), c('flat', '#83878a', 'clear', 'clear', 0, 0, 70),
  c('orange', '#e0520c', 'solid'), c('sky', '#4f9fd0', 'solid'), c('matcha', '#6f8f4a', 'solid'), c('cream', '#e2d2a6', 'solid'), c('cement', '#80878b', 'solid'), c('pink', '#e08aa0', 'solid'), c('forest', '#0f3d26', 'solid'), c('purple', '#3a1a5e', 'solid'),
  c('gun', '#4a4d52', 'metal', 'solid', 0.85, 1, 75), c('gold', '#c0a068', 'metal', 'solid', 0.88, 1, 75), c('bronze', '#7d4e2a', 'metal', 'solid', 0.88, 1, 75), c('mblue', '#2359a6', 'metal', 'solid', 0.8, 1, 75),
  c('pearl', '#e6e2dc', 'pearl', 'solid', 0.5, 1, 95), c('beetle', '#1c7a58', 'pearl', 'solid', 0.5, 1, 110),
  c('cred', '#e02020', 'candy', 'candy', 0, 1, 85), c('cblue', '#2a5fe8', 'candy', 'candy', 0, 1, 85), c('cgreen', '#28c060', 'candy', 'candy', 0, 1, 85),
  c('norange', '#ff5a10', 'neon', 'neon', 0, 1, 90), c('ngreen', '#7dff2a', 'neon', 'neon', 0, 1, 90), c('npink', '#ff3f8e', 'neon', 'neon', 0, 1, 90),
  c('mblack', '#17181a', 'matte', 'solid', 0, 0, 65), c('olive', '#4b5034', 'matte', 'solid', 0, 0, 65), c('msand', '#a58d66', 'matte', 'solid', 0, 0, 65),
  c('harbor', '#1b479c', 'solid'),
];
/**
 * 工作桌上現調的一小杯：顏色、金屬感、亮度直接取自旁邊的車漆，所以補上去看不出來。
 * 不用買、用不完，不算一罐漆。它在漆色表的最後一格，記錄時算成最像的那一罐。
 */
export const MIX: Can = { id: 'mix', name: TEXT.cans.mix, hex: '#808080', type: TEXT.canTypes.mix, kind: 'solid', metal: 0, sheen: 1, price: 0, clear: 0 };
const MIX_AT = CANS.length; let mixNear = 0;
/** 這罐在漆色表的第幾格 */
export const paletteOf = (q: Can) => (q === MIX ? MIX_AT : CANS.indexOf(q));
/** 漆色表的第幾格是哪一罐 */
export const canAt = (i: number) => CANS[i === MIX_AT ? mixNear : i];
export const CAN: Record<string, Can> = Object.fromEntries(CANS.map((q) => [q.id, q]));
export const canIndex = (id: string) => CANS.findIndex((q) => q.id === id);
export const colorOf = (q: Can) => new THREE.Color(q.hex);
/** 著色器用的漆色表 */
export const PALETTE = [...CANS, MIX].map((q) => { const k = colorOf(q); return new THREE.Vector4(k.r, k.g, k.b, q.metal); });
/** 照這個樣子調一杯（顏色是線性的） */
export function mixPaint(r: number, g: number, b: number, metal: number, sheen: number, clear: number, neon = false) {
  PALETTE[MIX_AT].set(r, g, b, metal); MIX.kind = neon ? 'neon' : 'solid'; MIX.hex = `#${new THREE.Color(r, g, b).getHexString()}`; MIX.metal = metal; MIX.sheen = sheen; MIX.clear = clear; mixNear = Math.max(0, nearestCan(r, g, b).can); return MIX;
}
/** 一個顏色（線性）最像哪一罐色漆，差多少。金油、底漆不算 */
export function nearestCan(r: number, g: number, b: number, only?: string[]) {
  let best = -1, d = 9; const s = (v: number) => Math.cbrt(Math.max(0, v));
  CANS.forEach((q, i) => { if (q.kind === 'clear' || (only && !only.includes(q.id))) return; const p = PALETTE[i], e = Math.hypot(s(r) - s(p.x), s(g) - s(p.y), s(b) - s(p.z)); if (e < d) { d = e; best = i; } });
  return { can: best, off: d };
}
