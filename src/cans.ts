import * as THREE from 'three';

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
const c = (id: string, name: string, hex: string, type: string, kind: Kind = 'solid', metal = 0, sheen = 1, price = 60): Can => ({ id, name, hex, type, kind, metal, sheen, price });
/** 所有噴漆罐。前六個的順序不能動（舊存檔用編號記顏色），新的加在後面 */
export const CANS: Can[] = [
  c('red', '正紅', '#b80f14', '色漆'), c('navy', '深藍', '#0d2a78', '色漆'), c('yellow', '亮黃', '#f2b400', '色漆'), c('white', '白', '#e9e7e1', '色漆'), c('black', '黑', '#0b0b0d', '色漆'), c('silver', '銀', '#b9bdc2', '金屬', 'solid', 0.88, 1, 75),
  c('pgrey', '灰底漆', '#83868a', '底漆', 'primer', 0, 0, 50), c('pwhite', '白底漆', '#d6d5cf', '底漆', 'primer', 0, 0, 50), c('pblack', '黑底漆', '#1b1b1d', '底漆', 'primer', 0, 0, 50),
  c('gloss', '亮光金油', '#e8eef2', '金油', 'clear', 0, 1, 70), c('semi', '半光金油', '#b4babd', '金油', 'clear', 0, 0.5, 70), c('flat', '消光金油', '#83878a', '金油', 'clear', 0, 0, 70),
  c('orange', '夕陽橘', '#e0520c', '色漆'), c('sky', '天空藍', '#4f9fd0', '色漆'), c('matcha', '抹茶綠', '#6f8f4a', '色漆'), c('cream', '奶油', '#e2d2a6', '色漆'), c('cement', '水泥灰', '#80878b', '色漆'), c('pink', '櫻花粉', '#e08aa0', '色漆'), c('forest', '賽道綠', '#0f3d26', '色漆'), c('purple', '午夜紫', '#3a1a5e', '色漆'),
  c('gun', '槍灰', '#4a4d52', '金屬', 'solid', 0.85, 1, 75), c('gold', '香檳金', '#c0a068', '金屬', 'solid', 0.88, 1, 75), c('bronze', '古銅', '#7d4e2a', '金屬', 'solid', 0.88, 1, 75), c('mblue', '金屬藍', '#2359a6', '金屬', 'solid', 0.8, 1, 75),
  c('pearl', '珍珠白', '#e6e2dc', '珍珠', 'solid', 0.5, 1, 95), c('beetle', '金龜子', '#1c7a58', '珍珠', 'solid', 0.5, 1, 110),
  c('cred', '透明紅', '#e02020', '透明', 'candy', 0, 1, 85), c('cblue', '透明藍', '#2a5fe8', '透明', 'candy', 0, 1, 85), c('cgreen', '透明綠', '#28c060', '透明', 'candy', 0, 1, 85),
  c('norange', '螢光橘', '#ff5a10', '螢光', 'neon', 0, 1, 90), c('ngreen', '螢光綠', '#7dff2a', '螢光', 'neon', 0, 1, 90), c('npink', '螢光粉', '#ff3f8e', '螢光', 'neon', 0, 1, 90),
  c('mblack', '消光黑', '#17181a', '消光', 'solid', 0, 0, 65), c('olive', '消光軍綠', '#4b5034', '消光', 'solid', 0, 0, 65), c('msand', '消光沙', '#a58d66', '消光', 'solid', 0, 0, 65),
  c('harbor', '海港藍', '#1b479c', '色漆'),
];
/**
 * 工作桌上現調的一小杯：顏色、金屬感、亮度直接取自旁邊的車漆，所以補上去看不出來。
 * 不用買、用不完，不算一罐漆。它在漆色表的最後一格，記錄時算成最像的那一罐。
 */
export const MIX: Can = { id: 'mix', name: '調好的原色', hex: '#808080', type: '跟車身一樣', kind: 'solid', metal: 0, sheen: 1, price: 0, clear: 0 };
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
