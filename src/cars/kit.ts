import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshBVH } from 'three-mesh-bvh';
import type { CarModel, PartName } from '../carModel';
import { BODY_ROOM } from '../skin';
import { Prism, bite, geoOf, soupOf, type Opening, welded } from './cut';

/**
 * 造車工具。車殼 = 幾個倒角方盒各自變形，再加上任意曲面片；每一片是一個 UV 島，
 * 最後自動排版、焊接法線。設計時以地面為 y = 0、車長 2、車頭朝 +X，完成時整台下移 0.3。
 */
export type V3 = [number, number, number];
export type Face = 'top' | 'left' | 'right' | 'front' | 'rear';
type At = (a: number, b: number) => V3;
interface Chart { verts: V3[]; uv: [number, number][]; idx: number[]; w: number; h: number; key: string; A: number[]; B: number[] }
interface Rect { x: number; y: number; w: number; h: number }

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const bell = (x: number, s: number) => Math.exp(-(x * x) / (2 * s * s));
const D2R = Math.PI / 180, LIFT = 0.004;

/** 平滑曲線通過控制點（Catmull-Rom，非均勻點用 Hermite） */
export function curve(pts: [number, number][]) {
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      if (x > x1) continue;
      const m = (a: number, b: number) => (pts[b][1] - pts[a][1]) / (pts[b][0] - pts[a][0]);
      const h = x1 - x0, t = (x - x0) / h;
      const m0 = i ? m(i - 1, i + 1) : m(i, i + 1), m1 = i < pts.length - 2 ? m(i, i + 2) : m(i, i + 1);
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
    }
    return pts[pts.length - 1][1];
  };
}

// ---------- 車殼 ----------
/** 前後輪的 x、輪心高度、輪胎半徑、輪拱半徑、輪子離中線多遠 */
export interface Wheels { xf: number; xr: number; y: number; r: number; arch: number; z: number }

export interface Shell {
  /** 方盒半長、半高、半寬、倒角半徑；ry：高度方向的倒角（預設同 r） */
  lx: number; hy: number; lz: number; r: number; ry?: number;
  /** 三個方向切幾段；xs、zs：另外一定要切到的位置，折線才會利落 */
  nx: number; ny?: number; nz: number; xs?: number[]; zs?: number[]; hs?: number[];
  /** 側面貼圖用平面投影，輪拱才不會扭曲 */
  flat?: boolean;
  /** 方盒表面點 (x, 高度 0..1, z) → 車殼表面 */
  map(x: number, h: number, z: number): V3;
  /** 實際高度 y → 高度 0..1（hull 會給） */
  h?(x: number, zn: number, y: number): number;
}

export interface Hull {
  wheels: Wheels; lz: number;
  /** 側裙高度；low 讓局部高低不同 */
  sill: number; low?(x: number): number;
  /** 高於這條線的車身不受輪拱開口影響 */
  archLine: number;
  /** 輪拱不是圓的時候：離輪心 d（-1..1 個輪拱半徑）處開多高（幾個輪拱半徑） */
  arch?(front: boolean, d: number): number;
  /** 上緣高度、車側半寬、車頭車尾前後推多少。zn = -1..1 */
  top(x: number, zn: number): number; side(x: number, y: number): number; bend(x: number, y: number, zn: number): number;
}
/** 下車身的通用變形：底邊讓出輪拱，其餘照輪廓線走 */
export function hull(o: Hull) {
  const { wheels: w, sill, archLine } = o;
  /** 下緣高度。輪拱只開在兩側，中段維持側裙高度 */
  const low = (x: number, zn = 1) => {
    const flat = o.low?.(x) ?? sill; let b = flat;
    for (const cx of [w.xf, w.xr]) { const d = Math.abs(x - cx); if (d < w.arch) b = Math.max(b, w.y + (o.arch ? o.arch(cx === w.xf, (x - cx) / w.arch) * w.arch : Math.sqrt(w.arch ** 2 - d * d))); }
    return lerp(flat, b, smooth(0.62, 0.7, Math.abs(zn)));
  };
  return {
    low,
    map(x: number, h: number, z: number): V3 {
      const zn = z / o.lz;
      let y = lerp(sill, o.top(x, zn), h);
      // 輪拱只擠壓腰線以下的格線，上半部曲面不受影響
      if (y < archLine) y = lerp(low(x, zn), archLine, (y - sill) / (archLine - sill));
      return [x + o.bend(x, y, zn), y, zn * o.side(x, y)];
    },
    h(x: number, zn: number, y: number) {
      const b = low(x, zn), y0 = y < archLine ? lerp(sill, archLine, (y - b) / (archLine - b)) : y;
      return (y0 - sill) / (o.top(x, zn) - sill);
    },
  };
}
/** 車頭車尾往內收的量：慢慢開始，不會折一下 */
/** 尾端每單位長度往內收的量不能超過 1，超過鈑金會折回去變成皺褶：收得多的車把 pow 調低 */
export const taper = (from: number, to: number, x: number, pow = 1.6) => clamp((x - from) / (to - from), 0, 1) ** pow;
/** 折線，轉角只磨圓一點點（楔形車用） */
export function bent(pts: [number, number][], soft = 0.03) {
  const raw = (x: number) => { let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++; const [a, p] = pts[i], [b, q] = pts[i + 1]; return lerp(p, q, clamp((x - a) / (b - a), 0, 1)); };
  return (x: number) => { let v = 0; for (let i = -3; i <= 3; i++) v += raw(x + (i / 3) * soft); return v / 7; };
}
/** 車側的一條縱線：每個 x 的高度和離中線多遠 */
export interface Row { y(x: number): number; w(x: number): number }
export interface Loft {
  wheels: Wheels; lz: number;
  /** 由下往上的縱線。第一條是側裙、最後一條是上緣；soft：線跟線之間平滑過去，不要稜線 */
  rows: Row[]; soft?: boolean;
  /** 輪拱開口在這條線以下 */
  archRow: number; low?(x: number): number; arch?(front: boolean, d: number): number;
  /** 上表面比上緣高多少（zn = -1..1，兩側要是 0） */
  crown(x: number, zn: number): number; bend(x: number, y: number, zn: number): number;
  /** 輪拱外緣凸出多少、多寬 */
  lip?: number; lipW?: number;
}
/** 用縱線拉出來的車身：稜線可以很利，也可以沿著車身起伏 */
export function loft(o: Loft) {
  const { wheels: w, rows } = o, n = rows.length - 1, ka = o.archRow / n;
  const raise = (cx: number, x: number) => { const d = (x - cx) / w.arch; return Math.abs(d) >= 1 ? 0 : w.y + (o.arch ? o.arch(cx === w.xf, d) : Math.sqrt(1 - d * d)) * w.arch; };
  let lx = NaN, ys: number[] = [], ws: number[] = []; const at = (x: number) => { if (x === lx) return; ys = rows.map((r) => r.y(x)); ws = rows.map((r) => r.w(x)); lx = x; }; // 同一個 x 會連問幾十次（找高度用的二分法），先記起來
  const low = (x: number, zn = 1) => { at(x); const flat = o.low?.(x) ?? ys[0]; return lerp(flat, Math.max(flat, Math.min(ys[o.archRow] - 0.007, Math.max(raise(w.xf, x), raise(w.xr, x)))), smooth(0.62, 0.7, Math.abs(zn))); };
  const pick = (f: 'y' | 'w', x: number, h: number) => {
    const k = clamp(h, 0, 1) * n, i = Math.min(n - 1, Math.floor(k)), t = k - i; at(x); const L = f === 'y' ? ys : ws, a = L[i], b = L[i + 1]; if (!o.soft) return lerp(a, b, t);
    const m0 = i ? (b - L[i - 1]) / 2 : b - a, m1 = i < n - 1 ? (L[i + 2] - a) / 2 : b - a, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b + (t3 - t2) * m1;
  };
  const map = (x: number, h: number, z: number): V3 => {
    const zn = z / o.lz; let y = pick('y', x, h), W = pick('w', x, h);
    if (h < ka) { const s = ys[0], a = ys[o.archRow], b = low(x, zn), t = (y - s) / (a - s); y = lerp(b, a, t); if (b > s + 1e-4) { let p = 0, q = 1; for (let i = 0; i < 18; i++) { const k = (p + q) / 2; if (pick('y', x, k * ka) < y) p = k; else q = k; } W = pick('w', x, p * ka); } }
    if (o.lip) for (const cx of [w.xf, w.xr]) { const r = Math.hypot(x - cx, Math.max(0, y - w.y)) / w.arch; W += o.lip * smooth(1 + (o.lipW ?? 0.22), 1.03, r) * smooth(w.y - 0.09, w.y - 0.02, y); }
    y += o.crown(x, zn) * smooth(0.5, 1, h);
    return [x + o.bend(x, y, zn), y, zn * W];
  };
  return {
    low, map, hs: rows.flatMap((_, i) => (i && i < n && !o.soft ? [i / n - 0.012, i / n, i / n + 0.012] : [i / n])),
    h(x: number, zn: number, y: number) { let a = 0, b = 1; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (map(x, m, zn * o.lz)[1] < y) a = m; else b = m; } return (a + b) / 2; },
  };
}
/** 輪拱邊緣要切細一點才圓 */
export function archCuts(w: Wheels, n = 20) {
  const out: number[] = [];
  for (const cx of [w.xf, w.xr]) {
    for (let i = 0; i <= n; i++) out.push(cx + w.arch * 0.9999 * Math.cos((i / n) * Math.PI));
    out.push(cx - w.arch - 0.001, cx + w.arch + 0.001);
  }
  return out;
}

/** 倒角方盒：把方盒表面點推成圓角 */
function roundBox(p: V3, half: V3, r: number): V3 {
  const q = p.map((c, i) => clamp(c, -(half[i] - r), half[i] - r)) as V3;
  const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  return [q[0] + (d[0] / l) * r, q[1] + (d[1] / l) * r, q[2] + (d[2] / l) * r];
}

function stations(half: number, r: number, n: number, extra: number[] = []) {
  const s = new Set<number>();
  for (let i = 0; i <= 5; i++) { s.add(-half + (r * i) / 5); s.add(half - (r * i) / 5); }
  for (let i = 1; i < n; i++) s.add(lerp(-(half - r), half - r, i / n));
  extra.forEach((e) => s.add(e));
  const out = [...s].sort((a, b) => a - b);
  return out.filter((v, i) => i === 0 || v - out[i - 1] > 1e-4);
}

function buildCharts(key: string, half: V3, r: number, sx: number[], sy: number[], sz: number[], map: (p: V3) => V3, flat: boolean): Chart[] {
  const faces: Record<Face, [number[], number[], At]> = {
    top: [sx, sz, (a, b) => [a, half[1], b]],
    left: [sx, sy, (a, b) => [a, b, half[2]]],
    right: [sx, sy, (a, b) => [a, b, -half[2]]],
    front: [sz, sy, (a, b) => [half[0], b, a]],
    rear: [sz, sy, (a, b) => [-half[0], b, a]],
  };
  // 三角形朝外：top/left/front/rear 的 (a,b) 手性不同
  const flip: Record<Face, boolean> = { top: true, left: false, right: true, front: true, rear: false };
  return (Object.keys(faces) as Face[]).map((f) => {
    const [A, B, at] = faces[f];
    const na = A.length, nb = B.length;
    const verts: V3[] = [];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) verts.push(map(roundBox(at(A[i], B[j]), half, r)));
    // 依實際弧長的平均值攤平，格線單調遞增 → 圖塊內不可能重疊
    const arc = (n: number, m: number, idx: (i: number, j: number) => number) => {
      const acc = [0];
      for (let i = 1; i < n; i++) {
        let sum = 0;
        for (let j = 0; j < m; j++) {
          const p = verts[idx(i, j)], q = verts[idx(i - 1, j)];
          sum += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        }
        acc.push(acc[i - 1] + Math.max(sum / m, 1e-3));
      }
      return acc;
    };
    const U = flat && (f === 'left' || f === 'right') ? A.map((x) => x - A[0]) : arc(na, nb, (i, j) => j * na + i);
    const V = arc(nb, na, (i, j) => i * na + j);
    const uv: [number, number][] = [];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) uv.push([U[i], V[j]]);
    const idx: number[] = [];
    for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
      const a = j * na + i, b = a + 1, c = a + na, d = c + 1;
      if (flip[f]) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    return { verts, uv, idx, w: U[na - 1], h: V[nb - 1], key: `${key}-${f}`, A, B };
  });
}

/** 層架式排版，二分搜出最大縮放 */
function pack(charts: Chart[], pad: number, tall: number) {
  const order = [...charts].sort((a, b) => b.h - a.h);
  const attempt = (s: number) => {
    const rects = new Map<string, Rect>();
    let x = pad, y = pad, row = 0;
    for (const c of order) {
      const w = c.w * s, h = c.h * s;
      if (x + w + pad > 1) { x = pad; y += row + pad; row = 0; }
      if (x + w + pad > 1 || y + h + pad > tall) return null;
      rects.set(c.key, { x, y, w, h });
      x += w + pad; row = Math.max(row, h);
    }
    return rects;
  };
  let lo = 0.05, hi = 6;
  for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (attempt(m)) lo = m; else hi = m; }
  return { rects: attempt(lo)!, scale: lo };
}

/** 貼在表面上的薄片（車窗、車燈），外框是圓角矩形；n 越大越方 */
function patchGeo(at: At, a0: number, a1: number, b0: number, b1: number, lift: number, out: V3, n: number, N: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], O = new THREE.Vector3(...out), e = 1e-3;
  const n3 = new THREE.Vector3(), nb = new THREE.Vector3();
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    let a = (i / N) * 2 - 1, b = (j / N) * 2 - 1;
    const k = Math.max(Math.abs(a), Math.abs(b));
    if (k > 0) { const s = 1 / Math.pow(Math.abs(a / k) ** n + Math.abs(b / k) ** n, 1 / n); a *= s; b *= s; }
    const A = lerp(a0, a1, (a + 1) / 2), B = lerp(b0, b1, (b + 1) / 2);
    const p = at(A, B), pa = at(A + e, B), pb = at(A, B + e);
    n3.set(pa[0] - p[0], pa[1] - p[1], pa[2] - p[2]).cross(nb.set(pb[0] - p[0], pb[1] - p[1], pb[2] - p[2])).normalize();
    if (n3.dot(O) < 0) n3.negate();
    pos.push(p[0] + n3.x * lift, p[1] + n3.y * lift, p[2] + n3.z * lift);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, c = a + N + 1;
    idx.push(a, a + 1, c, a + 1, c + 1, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 統一朝外
  const nrm = g.attributes.normal as THREE.BufferAttribute, mid = (N / 2) * (N + 1) + N / 2;
  if (new THREE.Vector3().fromBufferAttribute(nrm, mid).dot(O) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

// ---------- 不上漆的零件共用材質 ----------
const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const lit = (color: number, roughness: number, more: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: 0.04, ...more });
export const MAT = {
  glass: lit(0x06080a, 0.08), black: std(0x0d0d0e, 0.62), steel: std(0x9a9894, 0.3, 1),
  lens: lit(0xcfd0cd, 0.16, { metalness: 0.55 }), red: lit(0x7a0507, 0.2, { emissive: 0x2a0000 }), amber: lit(0xb85a08, 0.22, { emissive: 0x2a0e00 }),
  rubber: std(0x111111, 0.82), dull: std(0x8f8d88, 0.62, 0.35), gold: std(0xb98d3a, 0.32, 1), seat: std(0x5a1512, 0.85), plastic: std(0x17181a, 0.58), base: std(0x34363a, 0.6), inner: std(0xa3a5a6, 0.62, 0.35), post: std(0x54575c, 0.55), resin: std(0x8b8d8c, 0.7), metal: std(0xb9b7b2, 0.28, 1), dark: std(0x0a0a0a, 0.7), gun: std(0x3c3d40, 0.36, 1), cream: std(0xcfc8b6, 0.42), bronze: std(0x7a5230, 0.36, 0.9), white: std(0xd9d7d0, 0.4), ink: std(0x141416, 0.34, 0.5), wine: std(0x7c1016, 0.32, 0.6),
};
const GLASS = MAT.glass.clone(); // 自己有框的玻璃，不用再加膠條
for (const m of [MAT.glass, GLASS, MAT.lens, MAT.red, MAT.amber]) m.side = THREE.DoubleSide; // 拆下來會看到背面
const DOUBLE = std(0x2c2e31, 0.6); DOUBLE.side = THREE.DoubleSide;
const PIPE = MAT.steel.clone(); PIPE.side = THREE.DoubleSide;
type Mat = THREE.Material;
/** 從車殼裡面推得出來的零件：四面玻璃、頭燈、尾燈、敞篷車的座艙 */
export type Insert = 'front' | 'rear' | 'left' | 'right' | 'head' | 'tail' | 'cabin';
/** 洞比玻璃小一圈多少 */
export const HOLE = 0.012;
type Trim = Exclude<PartName, 'body'>;

/** 輪框款式：七輻、八輻短胖、鐵圈加圓蓋、越野深盤、耐力賽中鎖 */
export type Rim = 'seven' | 'eight' | 'steel' | 'dish' | 'lock' | 'plain' | 'mesh' | 'star' | 'ten' | 'snow' | 'fan' | 'split' | 'tri' | 'dial' | 'twin5';
/** 可以單獨拿下來的零件：底盤、原廠前後保桿、側裙 */
export type Piece = 'under' | 'front' | 'rear' | 'skirt';
const noBits = (): Record<Trim, Map<Mat, THREE.BufferGeometry[]>> => ({ glass: new Map(), lights: new Map(), wheels: new Map(), trim: new Map() });

export class Kit {
  private charts: Chart[] = [];
  private shells = new Map<string, { o: Shell; half: V3; ext: number; sx: number[] }>();
  private lines: { key: string; pts: [number, number][]; w: number; close: boolean }[] = [];
  private bits = noBits(); private pieces = new Map<Piece, ReturnType<typeof noBits>>(); private main = this.bits; private fixed = 0; private tag: Insert | null = null;
  /** 車殼上要開的洞：每片玻璃、每顆燈一個 */
  readonly openings: Opening[] = []; private backs: ['glass' | 'lights', Mat][] = [];
  /** 最後真的要挖的洞，和拿來找擋住什麼的車殼（都已經下移 0.3） */
  holes: Prism[] = []; bvh: MeshBVH | null = null;
  /** 這段時間加進來的東西都算在這個零件上 */
  as(p: Piece, f: () => void) { let b = this.pieces.get(p); if (!b) this.pieces.set(p, (b = noBits())); this.bits = b; this.stay(f); this.bits = this.main; }
  /** 裡面的燈固定在車殼上，噴漆時不用拆 */
  stay(f: () => void) { this.fixed++; f(); this.fixed--; }
  /** 裡面的東西合成一個可以拆下來的零件（敞篷車的座艙） */
  insert(t: Insert, f: () => void) { this.tag = t; f(); this.tag = null; }
  has(p: Piece) { return this.pieces.has(p); }
  piece(p: Piece) { const g = new THREE.Group(); g.name = 'trim'; return this.bitsInto(g, this.pieces.get(p)); }

  /** 一個變形方盒，底面留空 */
  shell(key: string, o: Shell) {
    const ry = o.ry ?? o.r, ny = o.ny ?? 26, ys: number[] = [], ext = 0.5; // 底邊不倒角：把方盒往下延伸後裁掉
    for (let i = 0; i <= ny; i++) ys.push(lerp(-o.hy, o.hy - ry, i / ny) + ext);
    for (let i = 1; i <= 5; i++) ys.push(o.hy - ry + (ry * i) / 5 + ext);
    if (o.hs) { const extra = o.hs.map((h) => (h * 2 - 1) * o.hy + ext).filter((v) => v > ys[0] && v < ys[ys.length - 1]); ys.push(...extra); ys.sort((a, b) => a - b); for (let i = ys.length - 2; i > 0; i--) if (ys[i + 1] - ys[i] < 5e-4) ys.splice(i, 1); }
    const half: V3 = [o.lx, o.hy + ext, o.lz], sx = stations(o.lx, o.r, o.nx, o.xs), sz = stations(o.lz, o.r, o.nz, o.zs);
    this.shells.set(key, { o, half, ext, sx });
    this.charts.push(...buildCharts(key, half, o.r, sx, ys, sz, (p) => o.map(p[0], (p[1] - ext + o.hy) / (2 * o.hy), p[2]), !!o.flat));
  }
  /** 殼上某一面的點：top 給 (x, z)，左右給 (x, 高度 0..1)，前後給 (z, 高度 0..1) */
  at(key: string, f: Face): At {
    const { o, half, ext } = this.shells.get(key)!, y = (h: number) => (h * 2 - 1) * o.hy + ext;
    const p = (a: number, b: number): V3 => f === 'top' ? [a, half[1], b] : f === 'front' ? [half[0], y(b), a] : f === 'rear' ? [-half[0], y(b), a] : [a, y(b), f === 'left' ? half[2] : -half[2]];
    return (a, b) => { const q = roundBox(p(a, b), half, o.r); return o.map(q[0], (q[1] - ext + o.hy) / (2 * o.hy), q[2]); };
  }
  /** 車殼上面挖掉一塊長方形，之後由別的曲面補上。四邊要先放進 xs、zs */
  hole(key: string, a0: number, a1: number, b0: number, b1: number) {
    const c = this.charts.find((q) => q.key === `${key}-top`)!, na = c.A.length, e = 1e-3, out: number[] = [];
    const inside = (v: number) => { const a = c.A[v % na], b = c.B[Math.floor(v / na)]; return a > a0 - e && a < a1 + e && b > b0 - e && b < b1 + e; };
    for (let i = 0; i < c.idx.length; i += 3) if (!(inside(c.idx[i]) && inside(c.idx[i + 1]) && inside(c.idx[i + 2]))) out.push(c.idx[i], c.idx[i + 1], c.idx[i + 2]);
    c.idx = out;
  }
  /** 同上，但高度給實際的 y */
  atY(key: string, f: Face): At {
    const { o } = this.shells.get(key)!, at = this.at(key, f), side = f === 'left' || f === 'right';
    return (a, y) => at(a, side ? o.h!(a, 1, y) : o.h!(f === 'front' ? o.lx : -o.lx, a / o.lz, y));
  }

  /** 任意參數曲面 → 單一圖塊，跟車殼一起上漆。out：第 test 比例那一點應該朝外的方向；real：真正的形狀。貼圖大小還是照 at 量，改了形狀舊存檔的漆也不會跑位 */
  sheet(key: string, na: number, nb: number, at: (i: number, j: number) => V3, out: V3, test = 0.5, real?: (i: number, j: number) => V3) {
    const verts: V3[] = [];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) verts.push(at(i / (na - 1), j / (nb - 1)));
    const len = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const U = [0], V = [0];
    for (let i = 1; i < na; i++) { let m = 0; for (let j = 0; j < nb; j++) m += len(verts[j * na + i], verts[j * na + i - 1]); U.push(U[i - 1] + m / nb); }
    for (let j = 1; j < nb; j++) { let m = 0; for (let i = 0; i < na; i++) m += len(verts[j * na + i], verts[(j - 1) * na + i]); V.push(V[j - 1] + m / na); }
    const uv: [number, number][] = [];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) uv.push([U[i], V[j]]);
    const v = (i: number, j: number) => new THREE.Vector3(...verts[j * na + i]);
    const ci = Math.floor(na * test), cj = nb >> 1, o = v(ci, cj);
    const flip = v(ci + 1, cj).sub(o).cross(v(ci, cj + 1).sub(o)).dot(new THREE.Vector3(...out)) < 0;
    const idx: number[] = [];
    for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
      const a = j * na + i, b = a + 1, c = a + na, d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    if (real) for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) verts[j * na + i] = real(i / (na - 1), j / (nb - 1));
    this.charts.push({ verts, uv, idx, w: U[na - 1], h: V[nb - 1], key, A: [], B: [] });
  }
  /** 尾翼／鴨尾：一片跟車殼一起上漆的翼剖面。tilt：後緣翹起幾弧度；sweep、droop：兩端往後、往下彎多少 */
  wing(key: string, w: { x: number; y: number; span: number; chord: number; thick: number; tilt: number; sweep?: number; droop?: number }) {
    this.sheet(key, 33, 24, (s, t) => {
      const a = -s * Math.PI * 2, c = Math.cos(a), z = lerp(-w.span, w.span, t);
      const y = Math.sin(a) * w.thick * (0.55 + 0.45 * c) - w.thick * 0.923 * (1 - c * c), x = (c * w.chord) / 2;
      return [w.x + x * Math.cos(w.tilt) + y * Math.sin(w.tilt) - (w.sweep ?? 0) * (z / w.span) ** 2, w.y - x * Math.sin(w.tilt) + y * Math.cos(w.tilt) - (w.droop ?? 0) * Math.abs(z / w.span) ** 3, z];
    }, [0, -1, 0], 0.25); // 用下表面判斷朝外：中間那點剛好是翼尾，方向不準
  }

  /** 板件縫線，用殼的參數座標。左右面 (x, 高度 0..1)、上面 (x, z)、前後面 (z, 高度 0..1)；w = 線寬（場景單位） */
  line(key: string, pts: [number, number][], w = 0.0053, close = false) { this.lines.push({ key, pts, w, close }); }

  // ---------- 不上漆的零件 ----------
  add(part: Trim, m: Mat, ...geos: THREE.BufferGeometry[]) { if (this.tag) for (const g of geos) g.userData.ins = this.tag; const l = this.bits[part].get(m); if (l) l.push(...geos); else this.bits[part].set(m, geos); }
  /** 直接拿車殼上的一小塊面抬高一點點：好幾片黑漆交會的角落，墊在底下才不會露出車色 */
  skin(m: Mat, key: string, take: (p: V3) => boolean, lift: number) {
    const pos: number[] = [], idx: number[] = [];
    for (const c of this.charts) {
      if (!c.key.startsWith(`${key}-`)) continue; const at = new Map<number, number>(), v = (i: number) => { let q = at.get(i); if (q === undefined) { at.set(i, (q = pos.length / 3)); pos.push(...c.verts[i]); } return q; };
      for (let i = 0; i < c.idx.length; i += 3) { const t = [c.idx[i], c.idx[i + 1], c.idx[i + 2]]; if (t.every((q) => take(c.verts[q]))) idx.push(...t.map(v)); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); weldNormals(g);
    const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * LIFT * lift, p.getY(i) + n.getY(i) * LIFT * lift, p.getZ(i) + n.getZ(i) * LIFT * lift);
    g.userData.flat = true; this.add('trim', m, g);
  }
  /** 貼在殼上的薄片。a、b 的意義由 at 決定 */
  patch(part: Trim, m: Mat, at: At, a: [number, number], b: [number, number], out: V3, n = 9, lift = 1, cuts = 24) {
    const g = patchGeo(at, a[0], a[1], b[0], b[1], LIFT * lift, out, n, cuts); if (part === 'trim' && !this.tag) g.userData.flat = true; const ins = this.plug(part, m, g, cuts, out);
    if (m === MAT.glass) { const da = (a[1] - a[0]) * 0.022, db = (b[1] - b[0]) * 0.045, s = patchGeo(at, a[0] - da, a[1] + da, b[0] - db, b[1] + db, LIFT * lift * 0.55, out, n, cuts); if (ins) s.userData.ins = ins; this.add(ins ? 'glass' : 'trim', MAT.black, s); } // 窗框的黑膠條，跟著玻璃一起拆
    this.add(part, m, g); return ins;
  }
  /** 玻璃和車燈是從裡面卡上去的：記下洞口，背面補一圈卡榫 */
  private plug(part: Trim, m: Mat, g: THREE.BufferGeometry, N: number, out: V3): Insert | null {
    if (this.fixed || this.tag || (part !== 'glass' && part !== 'lights')) return null; const p = g.attributes.position as THREE.BufferAttribute, n = N + 1, v = (i: number, j: number) => new THREE.Vector3().fromBufferAttribute(p, j * n + i), ring: THREE.Vector3[] = [], skin: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) ring.push(v(i, 0)); for (let j = 0; j < N; j++) ring.push(v(N, j)); for (let i = N; i > 0; i--) ring.push(v(i, N)); for (let j = N; j > 0; j--) ring.push(v(0, j)); for (let j = 0; j <= N; j += 2) for (let i = 0; i <= N; i += 2) skin.push(v(i, j));
    return (g.userData.ins = this.opening(part, m, ring, skin, out));
  }
  private opening(part: 'glass' | 'lights', m: Mat, ring: THREE.Vector3[], skin: THREE.Vector3[], out: V3): Insert {
    const o: Opening = { ins: '', ring, skin, out: new THREE.Vector3(...out) }, q = new Prism(o, HOLE), ins: Insert = part === 'lights' ? (q.c.x > 0 ? 'head' : 'tail') : Math.abs(q.n.z) > 0.6 ? (q.n.z > 0 ? 'left' : 'right') : q.n.x > 0 ? 'front' : 'rear'; o.ins = ins; this.openings.push(o); this.backs.push([part, m === MAT.glass ? GLASS : m]); return ins;
  }
  /** 任意四邊形的薄片：四個角照順序給（座標意義由 at 決定），車窗才有尖角和斜邊 */
  pane(part: Trim, m: Mat, at: At, q: [number, number][], out: V3, n = 16, lift = 1, cuts = 24) {
    return this.patch(part, m, (s, t) => { const f = (i: 0 | 1) => lerp(lerp(q[0][i], q[1][i], s), lerp(q[3][i], q[2][i], s), t); return at(f(0), f(1)); }, [0, 1], [0, 1], out, n, lift, cuts);
  }
  /** 車窗：黑膠條一圈，玻璃在裡面。seal：膠條多寬（四邊形的比例） */
  win(at: At, q: [number, number][], out: V3, seal = 0.05, n = 18, cuts = 30, lift = 0.8) {
    const c = [0, 1].map((i) => q.reduce((s, p) => s + p[i as 0 | 1], 0) / 4), k = 1 - seal, ins = this.pane('glass', GLASS, at, q.map(([a, b]) => [lerp(c[0], a, k), lerp(c[1], b, k * 0.985)] as [number, number]), out, n, lift + 0.7, cuts); this.tag ??= ins; this.pane('trim', MAT.black, at, q, out, n, lift, cuts); if (this.tag === ins) this.tag = null;
  }
  box(m: Mat, [w, h, d]: V3, [x, y, z]: V3, r = 0.008, turn: V3 = [0, 0, 0]) {
    const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]); this.add('trim', m, g.translate(x, y, z));
  }
  /** 沿著一串點的圓管 */
  tube(m: Mat, pts: V3[], r: number, bend = 0.5) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', bend); this.add('trim', m, new THREE.TubeGeometry(c, pts.length * 8, r, 10));
  }
  /** 朝前（dir = 1）或朝後（-1）的圓燈，附外圈 */
  lamp(m: Mat, [x, y, z]: V3, r: number, dir: 1 | -1, ring: Mat = MAT.steel, deep = 0.02) {
    const c = new THREE.SphereGeometry(r, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1).rotateZ((-dir * Math.PI) / 2).translate(x + dir * deep * 0.5, y, z);
    const all = [c, new THREE.CylinderGeometry(r, r, deep, 28).rotateZ(Math.PI / 2).translate(x, y, z), new THREE.TorusGeometry(r * 1.03, r * 0.1, 8, 32).rotateY(Math.PI / 2).translate(x + dir * deep * 0.5, y, z)];
    if (this.fixed || this.tag) { this.add('lights', m, all[0], all[1]); this.add('trim', ring, all[2]); return; }
    const loop = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return new THREE.Vector3(x, y + Math.sin(a) * r, z + Math.cos(a) * r); }), ins = this.opening('lights', m, loop, loop, [dir, 0, 0]); for (const g of all) g.userData.ins = ins; this.add('lights', m, all[0], all[1]); this.add('lights', ring, all[2]);
  }
  /** 尾管。往後出的裝在底盤上，跟消音器接在一起（split.ts）；turn：從車側斜出去的，留在車殼上 */
  readonly tips: { at: V3; r: number; len: number; turn: number }[] = [];
  pipe(at: V3, r: number, len = 0.09, turn = 0) { this.tips.push({ at, r, len, turn }); if (turn) this.tip(at, r, len, turn); }
  tip([x, y, z]: V3, r: number, len: number, turn = 0) {
    const s = x < 0 ? -1 : 1, put = (m: Mat, g: THREE.BufferGeometry) => this.add('trim', m, g.rotateZ(Math.PI / 2).rotateY(turn).translate(x, y, z));
    put(PIPE, new THREE.CylinderGeometry(r, r, len, 28, 1, true)); put(MAT.dark, new THREE.CylinderGeometry(r * 0.84, r * 0.84, len * 0.9, 24)); put(MAT.steel, new THREE.TorusGeometry(r * 0.92, r * 0.1, 8, 28).rotateX(Math.PI / 2).translate(0, -s * (len / 2), 0));
  }
  /** 平面剖面往 z 或 y 拉出厚度。plane：'side' 剖面是 (x, y)；'plan' 剖面是 (x, z) */
  plate(m: Mat, plane: 'side' | 'plan', pts: [number, number][], thick: number, [x, y, z]: V3, bevel = 0.002) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: thick, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    if (plane === 'plan') g.rotateX(Math.PI / 2);
    this.add('trim', m, g.translate(x, y, z));
  }
  /** 後照鏡在哪、多大。支架等車殼蓋好才知道要接到哪裡（split.ts） */
  readonly mirrors: { x: number; y: number; z: number; a: number; b: number; c: number }[] = [];
  /** 後照鏡：前面收圓、後面平的方殼，鏡片朝後往裡面縮一點 */
  mirror(x: number, y: number, z: number, [a, b, c]: V3 = [0.034, 0.025, 0.04]) {
    for (const s of [-1, 1]) {
      const N = 36, ring: [number, number][] = [], pos: number[] = [x + a, y + b * 0.05, s * (z - c * 0.2)], idx: number[] = [], round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.62;
      for (let i = 1; i <= 9; i++) { const f = ((i / 9) * Math.PI) / 2; ring.push([Math.cos(f) ** 0.9, Math.sin(f) ** 0.62]); } ring.push([-0.28, 1], [-0.38, 0.95], [-0.38, 0.87], [-0.28, 0.85]);
      ring.forEach(([u, r], i) => { for (let j = 0; j < N; j++) { const t = (j / N) * Math.PI * 2; pos.push(x + u * a, y + b * (round(Math.sin(t)) * r + 0.05 * Math.max(0, u)), s * (z + c * (round(Math.cos(t)) * r - 0.2 * Math.max(0, u)))); const p = 1 + i * N + j, q = 1 + i * N + ((j + 1) % N); if (i) idx.push(p - N, p, q - N, q - N, p, q); else idx.push(0, p, q); } });
      if (s > 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); this.add('trim', MAT.black, g);
      const glass = new THREE.Shape(Array.from({ length: N }, (_, j) => { const t = (j / N) * Math.PI * 2; return new THREE.Vector2(round(Math.cos(t)) * c * 0.86, round(Math.sin(t)) * b * 0.86); }));
      this.add('trim', MAT.lens, new THREE.ShapeGeometry(glass).rotateY(-Math.PI / 2).translate(x - a * 0.3, y, s * z));
    }
    this.mirrors.push({ x, y, z, a, b, c });
  }
  /** 車頭、車尾下緣的一片薄板：輪廓照著車身走，不會懸空，也不會從轉角凸出去。w 多寬、out 比車身多伸出多少 */
  chin(m: Mat, f: 'front' | 'rear', w: number, y: number, out: number, thick: number, deep = 0.12) {
    const at = this.atY('body', f), d = f === 'front' ? 1 : -1, pts: [number, number][] = []; let back = 9;
    for (let i = 0; i <= 28; i++) { const p = at(w * Math.sin(((i / 28) * 2 - 1) * (Math.PI / 2)), y); pts.push([p[0] + d * out, p[2]]); back = Math.min(back, p[0] * d); }
    this.plate(m, 'plan', [...pts, [d * (back - deep), pts[28][1]], [d * (back - deep), pts[0][1]]], thick, [0, y + thick / 2, 0], 0.003);
  }
  /** 底盤：沿下緣輪廓的一片，兩側拱起來的地方就是輪艙內壁 */
  floor(key: string, low: (x: number, zn: number) => number) {
    const { o, sx } = this.shells.get(key)!, pos: number[] = [], idx: number[] = [], Z = [-1, -0.94, -0.85, -0.7, -0.62, -0.3, 0, 0.3, 0.62, 0.7, 0.85, 0.94, 1], n = Z.length, X = o.lx - o.r, D = o.lz - o.r;
    // 車殼的四個角是圓的，底板要跟著圓，不然角會從車頭凸出去
    const round = (x: number, z: number): [number, number] => { const a = clamp(x, -X, X), b = clamp(z, -D, D), l = Math.hypot(x - a, z - b); return l > o.r ? [a + ((x - a) / l) * o.r, b + ((z - b) / l) * o.r] : [x, z]; };
    sx.forEach((x, i) => {
      for (const z of Z) { const [a, b] = round(x, o.lz * z), p = o.map(a, 0, b); pos.push(p[0] - Math.sign(a) * 0.012 * smooth(0.78, 0.96, Math.abs(a) / o.lx), low(a, b / o.lz) + 0.006, p[2] * 0.982); }
      if (i) for (let k = 0; k < n - 1; k++) { const a = (i - 1) * n + k; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.add('trim', DOUBLE, g);
  }

  /** 一顆輪子的零件，軸向 +Y 朝外 */
  tyre(R: number, W: number, rim: Rim, knobs = false, tint?: Mat): [Mat, THREE.BufferGeometry][] {
    const k = { seven: 0.68, eight: 0.62, steel: 0.6, dish: 0.55, lock: 0.72, plain: 0.6, mesh: 0.7, star: 0.74, ten: 0.73, snow: 0.74, fan: 0.7, split: 0.7, tri: 0.72, dial: 0.72, twin5: 0.71 }[rim], out: [Mat, THREE.BufferGeometry][] = [], put = (m: Mat, g: THREE.BufferGeometry) => out.push([m, g]);
    const ring = (r: number, t: number, y: number, m: Mat) => put(m, new THREE.TorusGeometry(r, t, 10, 48).rotateX(Math.PI / 2).translate(0, y, 0));
    const cyl = (r1: number, r2: number, h: number, y: number, m: Mat, n = 40) => put(m, new THREE.CylinderGeometry(r1, r2, h, n).translate(0, y, 0));
    put(MAT.rubber, new THREE.LatheGeometry(([[R * k, -W], [R * 0.93, -W], [R * 0.99, -W * 0.78], [R, -W * 0.5], [R, W * 0.5], [R * 0.99, W * 0.78], [R * 0.93, W], [R * (k + 0.04), W], [R * k, W * 0.8]] as [number, number][]).map(([x, y]) => new THREE.Vector2(x, y)), 48));
    if (knobs) for (let i = 0; i < 26; i++) for (const s of [-1, 1]) put(MAT.rubber, new THREE.BoxGeometry(R * 0.09, W * 0.62, R * 0.13).translate(R * 0.995, s * W * 0.56, 0).rotateY(((i + (s > 0 ? 0 : 0.5)) / 26) * Math.PI * 2));
    const spokes = (n: number, a: number, b: number, len: number, y: number, m: Mat, deep = 0.014) => {
      const s = new THREE.Shape(); s.moveTo(-a, 0.012); s.lineTo(-b, R * len); s.lineTo(b, R * len); s.lineTo(a, 0.012);
      const g = new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.003, bevelSegments: 2 }).rotateX(Math.PI / 2);
      for (let i = 0; i < n; i++) put(m, g.clone().rotateY((i / n) * Math.PI * 2).translate(0, y, 0));
    };
    if (rim === 'seven') { ring(R * k, 0.007, W * 0.8, MAT.metal); cyl(R * k, R * k, 0.01, W * 0.15, MAT.dark); spokes(7, 0.017, 0.009, 0.67, W * 0.62, MAT.metal); cyl(0.024, 0.03, 0.022, W * 0.6, MAT.metal, 24); }
    if (rim === 'eight') { ring(R * k, 0.009, W * 0.82, MAT.gun); cyl(R * k, R * k, 0.01, W * 0.1, MAT.dark); spokes(8, 0.013, 0.0125, k - 0.01, W * 0.56, MAT.gun, 0.02); cyl(R * 0.2, R * 0.27, 0.026, W * 0.52, MAT.gun, 24); cyl(0.013, 0.013, 0.01, W * 0.78, MAT.steel, 16); }
    if (rim === 'steel') {
      ring(R * k, 0.008, W * 0.82, MAT.cream); cyl(R * k, R * k * 0.72, 0.03, W * 0.32, MAT.cream); cyl(R * 0.44, R * 0.46, 0.014, W * 0.6, MAT.cream);
      for (let i = 0; i < 10; i++) put(MAT.dark, new THREE.CylinderGeometry(R * 0.052, R * 0.052, 0.004, 14).translate(R * 0.53, W * 0.32 + 0.0155, 0).rotateY((i / 10) * Math.PI * 2));
      put(MAT.metal, new THREE.SphereGeometry(R * 0.36, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1).translate(0, W * 0.6 + 0.006, 0)); ring(R * 0.37, 0.004, W * 0.6 + 0.008, MAT.metal);
    }
    if (rim === 'dish') {
      ring(R * k, 0.011, W * 0.86, MAT.gun); cyl(R * k, R * k * 0.8, 0.02, W * 0.2, MAT.gun); cyl(R * 0.22, R * 0.26, 0.05, W * 0.36, MAT.gun, 24); cyl(R * 0.1, R * 0.12, 0.03, W * 0.62, MAT.steel, 16);
      for (let i = 0; i < 6; i++) put(MAT.dark, new THREE.CylinderGeometry(R * 0.085, R * 0.085, 0.004, 16).translate(R * 0.37, W * 0.2 + 0.0105, 0).rotateY((i / 6) * Math.PI * 2));
      for (let i = 0; i < 6; i++) put(MAT.steel, new THREE.CylinderGeometry(0.0055, 0.0055, 0.012, 6).translate(R * 0.17, W * 0.36 + 0.028, 0).rotateY(((i + 0.5) / 6) * Math.PI * 2));
    }
    if (rim === 'plain') { cyl(R * k, R * k, 0.016, W * 0.6, MAT.dull); cyl(R * 0.2, R * 0.2, 0.01, W * 0.76, MAT.dull, 12); for (let i = 0; i < 4; i++) put(MAT.dark, new THREE.CylinderGeometry(R * 0.1, R * 0.1, 0.003, 10).translate(R * 0.37, W * 0.6 + 0.009, 0).rotateY((i / 4) * Math.PI * 2)); }
    if (rim === 'mesh') { ring(R * k, 0.01, W * 0.84, MAT.metal); cyl(R * k, R * k, 0.01, W * 0.12, MAT.dark); for (const t of [-1, 1]) { const s = out.length; spokes(12, 0.004, 0.0035, k - 0.02, W * 0.6, tint ?? MAT.gold, 0.01); for (let i = s; i < out.length; i++) out[i][1].rotateY(t * 0.12); } cyl(R * 0.16, R * 0.2, 0.024, W * 0.58, tint ?? MAT.gold, 24); cyl(R * 0.08, R * 0.08, 0.008, W * 0.8, MAT.metal, 16); }
    if (rim === 'star') { ring(R * k, 0.008, W * 0.86, MAT.metal); cyl(R * k, R * k * 0.86, 0.02, W * 0.1, MAT.metal); cyl(R * k * 0.84, R * k * 0.84, 0.01, W * 0.18, MAT.dark); spokes(5, 0.03, 0.013, k - 0.03, W * 0.5, MAT.cream, 0.018); cyl(R * 0.2, R * 0.24, 0.024, W * 0.48, MAT.cream, 24); for (let i = 0; i < 5; i++) put(MAT.steel, new THREE.CylinderGeometry(0.004, 0.004, 0.01, 6).translate(R * 0.14, W * 0.48 + 0.014, 0).rotateY(((i + 0.5) / 5) * Math.PI * 2)); }
    const c = tint ?? MAT.metal;
    if (rim === 'ten') { ring(R * k, 0.007, W * 0.86, c); cyl(R * k, R * k, 0.01, W * 0.1, MAT.dark); spokes(10, 0.0085, 0.0065, k - 0.01, W * 0.56, c, 0.016); cyl(R * 0.18, R * 0.22, 0.022, W * 0.54, c, 24); cyl(0.01, 0.01, 0.012, W * 0.74, MAT.dark, 6); }
    if (rim === 'snow') { ring(R * k, 0.006, W * 0.86, c); cyl(R * k, R * k, 0.01, W * 0.1, MAT.dark); spokes(18, 0.004, 0.0032, k - 0.01, W * 0.6, c, 0.012); cyl(R * 0.2, R * 0.24, 0.02, W * 0.58, c, 28); }
    if (rim === 'fan') { ring(R * k, 0.006, W * 0.88, c); cyl(R * k, R * k * 0.96, 0.012, W * 0.66, c); for (let i = 0; i < 22; i++) put(MAT.dark, new THREE.BoxGeometry(0.0035, 0.004, R * 0.26).translate(0, W * 0.66 + 0.007, R * 0.5).rotateY((i / 22) * Math.PI * 2)); cyl(R * 0.17, R * 0.2, 0.012, W * 0.66 + 0.01, c, 24); cyl(0.01, 0.01, 0.01, W * 0.66 + 0.02, MAT.red, 6); }
    if (rim === 'split') { ring(R * k, 0.009, W * 0.88, MAT.metal); cyl(R * k, R * k * 0.9, 0.05, W * 0.3, MAT.metal); cyl(R * k * 0.88, R * k * 0.88, 0.008, W * 0.72, c); for (let i = 0; i < 6; i++) put(MAT.dark, new THREE.CylinderGeometry(R * 0.13, R * 0.13, 0.004, 20).translate(R * 0.36, W * 0.72 + 0.005, 0).rotateY((i / 6) * Math.PI * 2)); for (let i = 0; i < 18; i++) put(MAT.gold, new THREE.CylinderGeometry(0.0022, 0.0022, 0.005, 6).translate(R * k * 0.82, W * 0.72 + 0.006, 0).rotateY((i / 18) * Math.PI * 2)); cyl(R * 0.12, R * 0.14, 0.016, W * 0.76, MAT.metal, 20); }
    if (rim === 'tri') { ring(R * k, 0.008, W * 0.86, c); cyl(R * k, R * k, 0.01, W * 0.1, MAT.dark); spokes(3, 0.04, 0.03, k - 0.02, W * 0.52, c, 0.02); cyl(R * 0.26, R * 0.3, 0.024, W * 0.5, c, 28); cyl(R * 0.09, R * 0.09, 0.006, W * 0.76, MAT.dark, 16); }
    if (rim === 'dial') { // 電話撥盤：五個大圓孔
      const s = new THREE.Shape(); s.absarc(0, 0, R * k * 0.93, 0, Math.PI * 2, false); for (let i = 0; i < 5; i++) { const h = new THREE.Path(), a = (i / 5) * Math.PI * 2 + Math.PI / 2; h.absarc(Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.42, R * 0.155, 0, Math.PI * 2, true); s.holes.push(h); }
      ring(R * k, 0.008, W * 0.86, MAT.metal); cyl(R * k, R * k * 0.92, 0.02, W * 0.1, MAT.dark); cyl(R * k * 0.95, R * k * 0.95, 0.008, W * 0.36, MAT.dark); put(c, new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 20 }).rotateX(Math.PI / 2).translate(0, W * 0.74, 0));
      cyl(R * 0.13, R * 0.17, 0.014, W * 0.78, c, 24); cyl(R * 0.07, R * 0.07, 0.006, W * 0.9, MAT.dark, 16);
    }
    if (rim === 'twin5') { ring(R * k, 0.007, W * 0.86, c); cyl(R * k, R * k, 0.01, W * 0.1, MAT.dark); for (const t of [-1, 1]) { const q = out.length; spokes(5, 0.011, 0.0085, k - 0.01, W * 0.58, c, 0.016); for (let i = q; i < out.length; i++) out[i][1].rotateY(t * 0.17); } cyl(R * 0.2, R * 0.25, 0.024, W * 0.54, c, 28); cyl(R * 0.09, R * 0.09, 0.006, W * 0.76, MAT.dark, 16); }
    if (rim === 'lock') { ring(R * k, 0.006, W * 0.84, MAT.metal); cyl(R * k, R * k, 0.01, W * 0.12, MAT.dark); for (const t of [-1, 1]) { const s = out.length; spokes(5, 0.008, 0.006, k - 0.01, W * 0.62, MAT.gun, 0.012); for (let i = s; i < out.length; i++) out[i][1].rotateY(t * 0.13); } cyl(0.02, 0.024, 0.026, W * 0.6, MAT.gun, 24); cyl(0.013, 0.013, 0.02, W * 0.9, MAT.red, 6); }
    return out;
  }

  // ---------- 完成 ----------
  /** room：排版用到貼圖的哪個高度，下面留給改裝件；pad：島距，改裝件縮進小格子裡所以要更寬 */
  finish(more: Partial<CarModel> = {}, room = BODY_ROOM, pad = 12 / 1024): CarModel {
    const { charts } = this, { rects, scale } = pack(charts, pad, room); // 島距 12px（規格至少 8px）
    // 合併，接縫處法線焊接
    const pos: number[] = [], uv: number[] = [], index: number[] = [], panels: { key: string; from: number; to: number }[] = [];
    for (const c of charts) {
      const base = pos.length / 3, r = rects.get(c.key)!; panels.push({ key: c.key, from: index.length / 3, to: (index.length + c.idx.length) / 3 });
      for (const v of c.verts) pos.push(...v);
      for (const [u, v] of c.uv) uv.push(r.x + u * scale, r.y + v * scale);
      for (const i of c.idx) index.push(base + i);
    }
    const shell = new THREE.BufferGeometry();
    shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shell.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    shell.setIndex(index); shell.userData.panels = panels;
    weldNormals(shell); easeNormals(shell); if (this.openings.length) this.pierce(shell);
    // 地面 y = 0 → 車身置中
    shell.translate(0, -0.3, 0); this.bvh?.refit(); for (const q of this.holes) q.c.y -= 0.3;
    const root = new THREE.Group(), body = new THREE.Mesh(shell, new THREE.MeshStandardMaterial() as THREE.Material);
    body.name = 'body'; root.add(body); this.bitsInto(root);
    return { root, body, grooves: (c2, soft) => this.draw(c2, rects, scale, soft), ...more };
  }
  /** 不上漆的零件。同材質的合成一塊，畫起來才快 */
  bitsInto(root: THREE.Object3D, bits = this.bits) {
    const outs = new Map<string, THREE.Group>();
    for (const part of Object.keys(bits) as Trim[]) {
      const sets = new Map<string, Map<Mat, THREE.BufferGeometry[]>>();
      for (const [m, geos] of bits[part]) for (const o of geos) {
        for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k); if (!o.index) o.setIndex([...Array(o.attributes.position.count).keys()]);
        const t: string = o.userData.ins ?? '', s = sets.get(t) ?? new Map<Mat, THREE.BufferGeometry[]>(), l = s.get(m) ?? []; l.push(o); s.set(m, l); sets.set(t, s);
      }
      for (const [t, s] of sets) {
        const g = new THREE.Group(); g.name = part; let to = root; if (t) { to = outs.get(t) ?? new THREE.Group(); if (!outs.has(t)) { to.name = 'insert'; to.userData.insert = t; outs.set(t, to as THREE.Group); root.add(to); } } to.add(g);
        for (const [m, geos] of s) g.add(new THREE.Mesh(mergeGeometries(geos)!.translate(0, -0.3, 0), m));
      }
    }
    return root;
  }
  /** 決定每個洞口：玻璃被車身、進氣箱蓋住的地方，洞往內讓開。再補玻璃背面的卡榫，貼在車殼上的黑色飾板一起挖洞 */
  private pierce(shell: THREE.BufferGeometry) {
    const bvh = (this.bvh = new MeshBVH(shell, { indirect: true })), fam = new Uint8Array(shell.index!.count / 3), ray = new THREE.Ray(); for (const p of shell.userData.panels as { key: string; from: number; to: number }[]) fam.fill(p.key.startsWith('cabin-') ? 2 : p.key.startsWith('body-') ? 1 : 3, p.from, p.to);
    const all = (this.holes = this.openings.map((o, i) => {
      const q = new Prism(o, HOLE), see = (x: number, y: number) => { ray.origin.copy(q.at(x, y, q.depth(x, y) + 0.12)); ray.direction.copy(q.n).negate(); const h = bvh.raycastFirst(ray, THREE.DoubleSide); return h && h.distance < 0.17 ? fam[h.faceIndex!] : 0; };
      const vote = [0, 0, 0, 0]; for (const [x, y] of q.deep) vote[see(x, y)]++; q.home = vote[2] > vote[1] ? 2 : 1; q.clear((x, y) => { const f = see(x, y); return f > 0 && f !== q.home; });
      const pos: number[] = [], idx: number[] = [], lip = q.mouth(0.0015); lip.forEach(([x, y], j) => { const z = q.sunk(x, y); pos.push(...q.at(x, y, z).toArray(), ...q.at(x, y, z - 0.03).toArray()); const a = j * 2, b = ((j + 1) % lip.length) * 2; idx.push(a, a + 1, b, b, a + 1, b + 1); });
      const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); s.setIndex(idx); s.computeVertexNormals(); s.userData.ins = o.ins; this.add(...this.backs[i], s); return q;
    }));
    for (const [m, geos] of this.main.trim) this.main.trim.set(m, geos.map((g) => { if (!g.userData.flat) return g; const s = soupOf(g), n = s.tris.length; for (const q of all) bite(s, q, () => true, 0.02, 0.5); return s.tris.length === n ? g : geoOf(s, false); }).filter((g) => g.index?.count !== 0));
  }

  /** 縫線直接畫在 UV 上 */
  private draw(c2: CanvasRenderingContext2D, rects: Map<string, Rect>, scale: number, soft = false) {
    const S = 1024;
    c2.strokeStyle = '#000'; c2.lineJoin = 'round';
    for (const { key, pts, w, close } of this.lines) {
      const ch = this.charts.find((c) => c.key === key)!, r = rects.get(key)!, sh = this.shells.get(key.split('-')[0])!, { A, B } = ch;
      // 參數座標 → 圖塊 uv（格點內插）
      const f = (arr: number[], v: number) => { let i = 0; while (i < arr.length - 2 && arr[i + 1] < v) i++; return [i, clamp((v - arr[i]) / (arr[i + 1] - arr[i]), 0, 1)]; };
      c2.beginPath();
      pts.forEach(([a, b], k) => {
        if (!key.endsWith('top')) b = (b * 2 - 1) * sh.o.hy + sh.ext;
        const [i, s] = f(A, a), [j, t] = f(B, b);
        const u = lerp(ch.uv[i][0], ch.uv[i + 1][0], s), v = lerp(ch.uv[j * A.length][1], ch.uv[(j + 1) * A.length][1], t);
        const X = (r.x + u * scale) * S, Y = (r.y + v * scale) * S; // flipY=false
        if (k) c2.lineTo(X, Y); else c2.moveTo(X, Y);
      });
      if (close) c2.closePath();
      for (const [more, a] of soft ? SOFT : HARD) { c2.lineWidth = Math.max(0.5, w * scale * S + more); c2.globalAlpha = a; c2.stroke(); } c2.globalAlpha = 1;
    }
  }
}

/** 縫線一筆畫完，或是由寬到窄疊八筆（每筆一樣深）：凹凸用的那張邊緣要柔，斜的縫線反光才不會一格一格 */
const HARD = [[0, 1]], SOFT = [...Array(8).keys()].map((i) => [3.6 - i * 0.57, 1 / (8 - i)]);
/** 圓角矩形的縫線 */
export function roundRect(a0: number, a1: number, b0: number, b1: number, ra: number, rb: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [cx, cy, t] of [[a1 - ra, b1 - rb, 0], [a0 + ra, b1 - rb, 1], [a0 + ra, b0 + rb, 2], [a1 - ra, b0 + rb, 3]]) for (let i = 0; i <= 5; i++) { const a = ((t + i / 5) * Math.PI) / 2; out.push([cx + Math.cos(a) * ra, cy + Math.sin(a) * rb]); }
  return out;
}

/** 位置相同的頂點共用法線（面積加權），接縫看不出來 */
function weldNormals(g: THREE.BufferGeometry) {
  const p = g.attributes.position as THREE.BufferAttribute, idx = g.index!;
  const { W: id, n: count } = welded(p.array), acc = Array.from({ length: count }, () => new THREE.Vector3());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    const [i0, i1, i2] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1).sub(a); c.fromBufferAttribute(p, i2).sub(a);
    b.cross(c);
    acc[id[i0]].add(b); acc[id[i1]].add(b); acc[id[i2]].add(b);
  }
  const n = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = a.copy(acc[id[i]]).normalize(); n.set([v.x, v.y, v.z], i * 3); }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}

/** 法線跟鄰居磨平一點，倒影才不會一塊一塊；轉角超過 18 度的稜線不動 */
function easeNormals(g: THREE.BufferGeometry, times = 4) {
  const { W, n } = welded(g.attributes.position.array), own = g.attributes.normal as THREE.BufferAttribute, I = g.index!.array, hard = Math.cos(0.32); let A = new Float32Array(n * 3); for (let i = 0; i < W.length; i++) A.set([own.getX(i), own.getY(i), own.getZ(i)], W[i] * 3);
  for (let r = 0; r < times; r++) {
    const B = A.slice(); for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) for (const o of [1, 2]) {
      const a = W[I[t + k]] * 3, b = W[I[t + ((k + o) % 3)]] * 3, d = A[a] * A[b] + A[a + 1] * A[b + 1] + A[a + 2] * A[b + 2]; if (d < hard) continue; const f = ((d - hard) / (1 - hard)) * 0.5; for (let c = 0; c < 3; c++) B[a + c] += A[b + c] * f;
    }
    for (let i = 0; i < n; i++) { const l = Math.hypot(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) B[i * 3 + c] /= l; } A = B;
  }
  for (let i = 0; i < W.length; i++) own.setXYZ(i, A[W[i] * 3], A[W[i] * 3 + 1], A[W[i] * 3 + 2]);
}

/** 鎖上去的寬體輪拱（跟車殼一起上漆）：剖面 [半徑, 外凸量]，從鎖點法蘭到輪拱內緣。輪軸以下直直往下，在 foot 的高度切平 */
export function flares(k: Kit, w: Wheels, side: (x: number, y: number) => number, foot: number) {
  const FLARE: [number, number][] = [[0.219, -0.05], [0.219, 0.006], [0.217, 0.009], [0.2, 0.011], [0.197, 0.014], [0.192, 0.028], [0.186, 0.037], [0.179, 0.041], [0.173, 0.039], [0.17, 0.033], [0.169, -0.03]], A0 = -20;
  const point = (cx: number, s: number, deg: number, rho: number, off: number): V3 => {
    const x = cx + rho * Math.cos(deg * D2R), y = w.y + rho * Math.sin(deg * D2R);
    const end = Math.min(smooth(A0, A0 + 9, deg), smooth(180 - A0, 171 - A0, deg));
    return [x, y, s * (side(clamp(x, -0.8, 0.8), Math.min(y, 0.3)) + lerp(-0.03, off, end))];
  };
  const N = 73, real = (cx: number, s: number, i: number, rho: number, off: number): V3 => {
    const c = Math.round(i * (N - 1)), cap = c === 0 || c === N - 1, deg = lerp(A0, 180 - A0, i), under = Math.max(0, -deg, deg - 180), last = 20 - 220 / (N - 1);
    const x = cx + rho * (under ? (deg < 90 ? 1 : -1) : Math.cos(deg * D2R)), y = under ? lerp(w.y, foot, Math.min(1, under / last)) : w.y + rho * Math.sin(deg * D2R);
    if (rho > 0.218 && off < 0) off = lerp(off, -0.006, Math.min(1, under / last)); // 法蘭外側那道牆，越往下插得越淺，才不會從車底露出來
    return [x, y, s * (side(clamp(x, -0.8, 0.8), Math.min(y, 0.3)) + (cap ? Math.min(off, -0.006) : off))]; // 頭尾各一排往車身裡收，把切口封起來
  };
  const rivet = new THREE.SphereGeometry(0.0052, 10, 6);
  for (const [n, x] of [['f', w.xf], ['r', w.xr]] as [string, number][]) for (const s of [-1, 1]) {
    const row = (j: number) => FLARE[Math.round(j * (FLARE.length - 1))];
    k.sheet(`flare-${n}${s}`, N, FLARE.length, (i, j) => point(x, s, lerp(A0, 180 - A0, i), ...row(j)), [0, 0, s], 0.5, (i, j) => real(x, s, i, ...row(j)));
    for (let d = 0; d <= 180; d += 18) k.add('trim', MAT.steel, rivet.clone().translate(...point(x, s, d, 0.2085, 0.0105)));
  }
}
