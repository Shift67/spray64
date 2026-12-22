import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CarModel } from './carModel';

/** 佔位車：原創比例的雙門跑車。兩個「倒角方盒」變形而成：下車身 + 座艙。 */

type V3 = [number, number, number];
type Rect = { w: number; h: number; x: number; y: number };
interface Chart { verts: V3[]; uv: [number, number][]; idx: number[]; w: number; h: number; key: string }

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bell = (x: number, s: number) => Math.exp(-(x * x) / (2 * s * s));

/** 平滑曲線通過控制點（Catmull-Rom，非均勻點用 Hermite） */
function curve(pts: [number, number][]) {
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

// ---------- 下車身 ----------
/** 所有座標先以「地面 y = 0」設計，最後整台下移 0.3 */
const WHEELS = { xf: 0.6, xr: -0.575, y: 0.148, r: 0.148, arch: 0.17, z: 0.418 };
const SILL = 0.085;
/** 高於這條線的車身不受輪拱開口影響（輪拱頂 = 0.318） */
const ARCH_LINE = 0.323;
const LX = 1, LZ = 0.44, BODY_R = 0.05;

const topLine = curve([[-1, 0.372], [-0.95, 0.392], [-0.8, 0.396], [-0.4, 0.392], [0.1, 0.386], [0.3, 0.38], [0.62, 0.352], [0.86, 0.322], [1, 0.278]]);
const planW = curve([[-1, 0.4], [-0.85, 0.425], [-0.58, 0.437], [-0.2, 0.43], [0.2, 0.428], [0.6, 0.434], [0.85, 0.418], [1, 0.39]]);

function archBottom(x: number) {
  let b = SILL - 0.012 * smooth(0.8, 0.9, x) + 0.05 * smooth(-0.82, -1, x);
  for (const cx of [WHEELS.xf, WHEELS.xr]) {
    const d = Math.abs(x - cx);
    if (d < WHEELS.arch) b = Math.max(b, WHEELS.y + Math.sqrt(WHEELS.arch ** 2 - d * d));
  }
  return b;
}
/** 車側半寬：腰線一道折、下擺內收 */
function sideW(x: number, y: number) {
  return planW(x) * (1 - 0.035 * smooth(0.24, 0.08, y) - 0.045 * smooth(0.285, 0.4, y) + 0.011 * bell(y - 0.285, 0.016));
}

/** 方盒表面點 (x, h 0..1, z) → 車身表面 */
function bodyDeform(x: number, h: number, z: number): V3 {
  const zn = z / LZ, az = Math.abs(zn); // -1..1
  const crown = 0.026 * (bell(x - WHEELS.xf, 0.2) + 0.7 * bell(x - WHEELS.xr, 0.2)) * smooth(0.45, 0.85, az);
  // 引擎蓋中央微微隆起的力線
  const bulge = 0.014 * smooth(0.58, 0.28, az) * smooth(0.2, 0.55, x) * smooth(0.98, 0.7, x);
  let y = lerp(SILL, topLine(x) + crown + bulge - 0.014 * zn * zn, h);
  // 輪拱只擠壓腰線以下的格線，上半部曲面不受影響
  if (y < ARCH_LINE) y = lerp(archBottom(x), ARCH_LINE, (y - SILL) / (ARCH_LINE - SILL));
  const nose = smooth(0.72, 1, x) * (0.075 * zn * zn + 0.028 * smooth(0.19, 0.3, y) + 0.016 * smooth(0.17, 0.15, y));
  const tail = smooth(-0.75, -1, x) * (0.045 * zn * zn + 0.05 * smooth(0.22, 0.09, y) - 0.012 * smooth(0.33, 0.39, y));
  return [x - nose + tail, y, zn * sideW(x, y)];
}

// ---------- 座艙：偏後、低車頂 ----------
const CX = 0.56, CZ = 0.36, CAB_R = 0.06;
function cabinDeform(u: number, h: number, v: number): V3 {
  h = Math.max(0, h);
  const rear = lerp(-0.87, -0.545, Math.pow(h, 0.95)), front = lerp(0.23, -0.12, h);
  let x = lerp(rear, front, (u + 1) / 2);
  x -= 0.05 * v * v * smooth(0, 1, u); // 擋風玻璃弧度
  x += 0.03 * v * v * smooth(0, -1, u);
  const y = lerp(0.33, 0.578 - 0.016 * (u - 0.1) ** 2 - 0.016 * v * v, h);
  const w = lerp(0.392, 0.292, Math.pow(h, 1.1)) * lerp(0.9, 1, smooth(-1.1, -0.2, u));
  return [x, y, v * w];
}

type Face = 'top' | 'left' | 'right' | 'front' | 'rear';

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

function buildCharts(key: string, half: V3, r: number, sx: number[], sy: number[], sz: number[], map: (p: V3) => V3): Chart[] {
  const faces: Record<Face, [number[], number[], (a: number, b: number) => V3]> = {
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
    let U = arc(na, nb, (i, j) => j * na + i);
    const V = arc(nb, na, (i, j) => i * na + j);
    if (key === 'body' && (f === 'left' || f === 'right')) U = A.map((x) => x - A[0]); // 側面用平面投影，輪拱不扭曲
    const uv: [number, number][] = [];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) uv.push([U[i], V[j]]);
    const idx: number[] = [];
    for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
      const a = j * na + i, b = a + 1, c = a + na, d = c + 1;
      if (flip[f]) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    return { verts, uv, idx, w: U[na - 1], h: V[nb - 1], key: `${key}-${f}` };
  });
}

/** 任意參數曲面 → 單一圖塊。out：中央點應該朝外的方向 */
function sheet(key: string, na: number, nb: number, at: (i: number, j: number) => V3, out: V3): Chart {
  const verts: V3[] = [];
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) verts.push(at(i / (na - 1), j / (nb - 1)));
  const len = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const U = [0], V = [0];
  for (let i = 1; i < na; i++) { let m = 0; for (let j = 0; j < nb; j++) m += len(verts[j * na + i], verts[j * na + i - 1]); U.push(U[i - 1] + m / nb); }
  for (let j = 1; j < nb; j++) { let m = 0; for (let i = 0; i < na; i++) m += len(verts[j * na + i], verts[(j - 1) * na + i]); V.push(V[j - 1] + m / na); }
  const uv: [number, number][] = [];
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) uv.push([U[i], V[j]]);
  const v = (i: number, j: number) => new THREE.Vector3(...verts[j * na + i]);
  const ci = na >> 1, cj = nb >> 1, o = v(ci, cj);
  const flip = v(ci + 1, cj).sub(o).cross(v(ci, cj + 1).sub(o)).dot(new THREE.Vector3(...out)) < 0;
  const idx: number[] = [];
  for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
    const a = j * na + i, b = a + 1, c = a + na, d = c + 1;
    if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  return { verts, uv, idx, w: U[na - 1], h: V[nb - 1], key };
}

const D2R = Math.PI / 180;
/** 鎖上去的寬體輪拱：剖面 [半徑, 外凸量]，從鎖點法蘭到輪拱內緣 */
const FLARE: [number, number][] = [[0.219, -0.05], [0.219, 0.006], [0.217, 0.009], [0.2, 0.011], [0.197, 0.014], [0.192, 0.028], [0.186, 0.037], [0.179, 0.041], [0.173, 0.039], [0.17, 0.033], [0.169, -0.03]];
const FLARE_A0 = -20;
function flarePoint(cx: number, side: number, deg: number, rho: number, off: number): V3 {
  const x = cx + rho * Math.cos(deg * D2R), y = WHEELS.y + rho * Math.sin(deg * D2R);
  const end = Math.min(smooth(FLARE_A0, FLARE_A0 + 9, deg), smooth(180 - FLARE_A0, 171 - FLARE_A0, deg));
  return [x, y, side * (sideW(clamp(x, -0.8, 0.8), Math.min(y, 0.3)) + lerp(-0.03, off, end))];
}
const WING = { x: -0.9, y: 0.565, span: 0.42, chord: 0.19 };
function wingPoint(s: number, t: number): V3 {
  const a = -s * Math.PI * 2, c = Math.cos(a), z = lerp(-WING.span, WING.span, t);
  const thick = 0.013 * (0.55 + 0.45 * c), y = Math.sin(a) * thick - 0.012 * (1 - c * c);
  const x = (c * WING.chord) / 2, k = 0.16; // 攻角：後緣翹起
  return [WING.x + x * Math.cos(k) + y * Math.sin(k), WING.y - x * Math.sin(k) + y * Math.cos(k), z];
}

/** 層架式排版，二分搜出最大縮放 */
function pack(charts: Chart[], pad: number) {
  const order = [...charts].sort((a, b) => b.h - a.h);
  const attempt = (s: number) => {
    const rects = new Map<string, Rect>();
    let x = pad, y = pad, row = 0;
    for (const c of order) {
      const w = c.w * s, h = c.h * s;
      if (x + w + pad > 1) { x = pad; y += row + pad; row = 0; }
      if (x + w + pad > 1 || y + h + pad > 1) return null;
      rects.set(c.key, { x, y, w, h });
      x += w + pad; row = Math.max(row, h);
    }
    return rects;
  };
  let lo = 0.05, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (attempt(m)) lo = m; else hi = m; }
  return { rects: attempt(lo)!, scale: lo };
}

/** 貼在表面上的薄片（車窗、車燈），外框是圓角矩形 */
function patch(at: (a: number, b: number) => V3, a0: number, a1: number, b0: number, b1: number, lift: number, out: V3, n = 5): THREE.BufferGeometry {
  const N = 24, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    let a = (i / N) * 2 - 1, b = (j / N) * 2 - 1;
    const k = Math.max(Math.abs(a), Math.abs(b));
    if (k > 0) { const s = 1 / Math.pow(Math.abs(a / k) ** n + Math.abs(b / k) ** n, 1 / n); a *= s; b *= s; }
    const A = lerp(a0, a1, (a + 1) / 2), B = lerp(b0, b1, (b + 1) / 2), e = 1e-3;
    const p = at(A, B), pa = at(A + e, B), pb = at(A, B + e);
    const n3 = new THREE.Vector3(pa[0] - p[0], pa[1] - p[1], pa[2] - p[2])
      .cross(new THREE.Vector3(pb[0] - p[0], pb[1] - p[1], pb[2] - p[2])).normalize();
    if (n3.dot(new THREE.Vector3(...out)) < 0) n3.negate();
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
  if (new THREE.Vector3().fromBufferAttribute(nrm, mid).dot(new THREE.Vector3(...out)) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

function wheel(side: number): THREE.Group {
  const g = new THREE.Group();
  const R = WHEELS.r, W = 0.06;
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.82 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9b7b2, roughness: 0.28, metalness: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.7 });
  const tire = new THREE.Mesh(new THREE.LatheGeometry(
    [[R * 0.68, -W], [R * 0.93, -W], [R * 0.99, -W * 0.78], [R, -W * 0.5], [R, W * 0.5], [R * 0.99, W * 0.78], [R * 0.93, W], [R * 0.72, W], [R * 0.68, W * 0.8]]
      .map(([x, y]) => new THREE.Vector2(x, y)), 48), rubber);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 0.68, 0.007, 10, 48).rotateX(Math.PI / 2).translate(0, W * 0.8, 0), metal);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.68, R * 0.68, 0.01, 40).translate(0, W * 0.15, 0), dark);
  g.add(tire, lip, disc);
  const spoke = new THREE.Shape();
  spoke.moveTo(-0.017, 0.012); spoke.lineTo(-0.009, R * 0.67); spoke.lineTo(0.009, R * 0.67); spoke.lineTo(0.017, 0.012);
  const sg = new THREE.ExtrudeGeometry(spoke, { depth: 0.014, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.003, bevelSegments: 2 });
  sg.rotateX(Math.PI / 2);
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(sg, metal);
    m.rotation.y = (i / 7) * Math.PI * 2; m.position.y = W * 0.62;
    g.add(m);
  }
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.022, 24).translate(0, W * 0.6, 0), metal));
  g.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  return g;
}

export function buildR9(): CarModel {
  // 下車身：h 用 0..1，方盒半高取 HY 讓倒角比例正確
  const HY = 0.15;
  const archX: number[] = [];
  for (const cx of [WHEELS.xf, WHEELS.xr]) {
    for (let i = 0; i <= 20; i++) archX.push(cx + WHEELS.arch * 0.9999 * Math.cos((i / 20) * Math.PI));
    archX.push(cx - WHEELS.arch - 0.001, cx + WHEELS.arch + 0.001);
  }
  const bx = stations(LX, BODY_R, 72, archX);
  // 底邊不倒角（開口），只保留上緣倒角：把方盒往下延伸後裁掉
  const by: number[] = [];
  for (let i = 0; i <= 26; i++) by.push(lerp(-HY, HY - BODY_R, i / 26));
  for (let i = 1; i <= 5; i++) by.push(HY - BODY_R + (BODY_R * i) / 5);
  const bz = stations(LZ, BODY_R, 46);
  const ext = 0.5; // 往下延伸量
  const bodyHalf: V3 = [LX, HY + ext, LZ];
  const bodyMap = (p: V3) => bodyDeform(p[0], (p[1] - ext + HY) / (2 * HY), p[2]);
  const bodyCharts = buildCharts('body', bodyHalf, BODY_R, bx, by.map((v) => v + ext), bz, bodyMap);

  const cHY = 0.15;
  const cx = stations(CX, CAB_R, 28), cz = stations(CZ, CAB_R, 20);
  const cy = by.map((v) => v + ext);
  const cabMap = (p: V3) => cabinDeform(p[0] / CX, (p[1] - ext + cHY) / (2 * cHY), p[2] / CZ);
  const cabCharts = buildCharts('cabin', [CX, cHY + ext, CZ], CAB_R, cx, cy, cz, cabMap);

  const charts = [...bodyCharts, ...cabCharts, sheet('wing', 33, 24, wingPoint, [0, -1, 0])];
  for (const [n, x] of [['f', WHEELS.xf], ['r', WHEELS.xr]] as [string, number][]) for (const s of [-1, 1]) {
    charts.push(sheet(`flare-${n}${s}`, 73, FLARE.length, (i, j) => {
      const [rho, off] = FLARE[Math.round(j * (FLARE.length - 1))];
      return flarePoint(x, s, lerp(FLARE_A0, 180 - FLARE_A0, i), rho, off);
    }, [0, 0, s]));
  }
  const { rects, scale } = pack(charts, 12 / 1024); // 島距 12px（規格至少 8px）

  // 合併，接縫處法線焊接
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (const c of charts) {
    const base = pos.length / 3, r = rects.get(c.key)!;
    for (const v of c.verts) pos.push(...v);
    for (const [u, v] of c.uv) uv.push(r.x + u * scale, r.y + v * scale);
    for (const i of c.idx) index.push(base + i);
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shell.setIndex(index);
  weldNormals(shell);

  // ---------- 不上漆的零件 ----------
  const root = new THREE.Group();
  const group = (name: string) => { const g = new THREE.Group(); g.name = name; root.add(g); return g; };
  const gGlass = group('glass'), gLights = group('lights'), gWheels = group('wheels'), gTrim = group('trim');
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x06080a, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.62 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9894, roughness: 0.3, metalness: 1 });
  const lens = new THREE.MeshPhysicalMaterial({ color: 0xcfd0cd, roughness: 0.16, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.04 });
  const red = new THREE.MeshPhysicalMaterial({ color: 0x7a0507, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0x2a0000 });
  const add = (to: THREE.Group, g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); to.add(o); return o; };

  const cab = (f: Face) => (a: number, b: number): V3 => {
    const y = b * 2 * cHY - cHY + ext;
    const p: V3 = f === 'front' ? [CX, y, a * CZ] : f === 'rear' ? [-CX, y, a * CZ] : [a * CX, y, f === 'left' ? CZ : -CZ];
    return cabMap(roundBox(p, [CX, cHY + ext, CZ], CAB_R));
  };
  const L = 0.004;
  add(gGlass, patch(cab('front'), -0.88, 0.88, 0.3, 0.89, L, [1, 0.5, 0], 9), glass);
  add(gGlass, patch(cab('rear'), -0.78, 0.78, 0.36, 0.88, L, [-1, 0.5, 0], 8), glass);
  for (const f of ['left', 'right'] as Face[]) {
    const o: V3 = [0, 0.2, f === 'left' ? 1 : -1];
    add(gGlass, patch(cab(f), -0.2, 0.86, 0.34, 0.83, L, o, 9), glass);
    add(gGlass, patch(cab(f), -0.7, -0.27, 0.36, 0.8, L, o, 6), glass);
  }

  /** 車頭／車尾上，以實際高度 y 與橫向 z 定位 */
  const face = (f: 'front' | 'rear') => (z: number, y: number): V3 => {
    const x = f === 'front' ? LX : -LX;
    const lo = archBottom(x), hi = topLine(x) - 0.014 * (z / LZ) ** 2;
    const y0 = y < ARCH_LINE ? lerp(SILL, ARCH_LINE, (y - lo) / (ARCH_LINE - lo)) : y;
    const h = (y0 - SILL) / (hi - SILL);
    return bodyMap(roundBox([x, h * 2 * HY - HY + ext, z], bodyHalf, BODY_R));
  };
  const F = face('front'), R = face('rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  // 車頭：方正頭燈、細長上氣壩、大下氣壩
  add(gTrim, patch(F, -0.385, 0.385, 0.187, 0.249, L, fo, 14), black);
  add(gTrim, patch(F, -0.23, 0.23, 0.09, 0.155, L, fo, 9), black);
  for (const s of [-1, 1]) {
    add(gTrim, patch(F, s * 0.27, s * 0.375, 0.095, 0.15, L, fo, 7), black);
    for (const [a, b] of [[0.375, 0.29], [0.28, 0.2]]) add(gLights, patch(F, s * a, s * b, 0.194, 0.242, L * 2.2, fo, 9), lens);
  }
  // 車尾：黑色燈板 + 四顆圓尾燈、下擾流
  add(gTrim, patch(R, -0.37, 0.37, 0.232, 0.328, L, ro, 12), black);
  add(gTrim, patch(R, -0.3, 0.3, 0.14, 0.185, L, ro, 10), black);
  for (const s of [-1, 1]) for (const z of [0.31, 0.215]) {
    const c = R(s * z, 0.28);
    add(gLights, new THREE.CylinderGeometry(0.037, 0.039, 0.02, 36).rotateZ(Math.PI / 2).translate(c[0] - 0.008, c[1], c[2]), red);
    add(gTrim, new THREE.TorusGeometry(0.039, 0.0035, 8, 36).rotateY(Math.PI / 2).translate(c[0] - 0.018, c[1], c[2]), steel);
    add(gLights, new THREE.CylinderGeometry(0.013, 0.013, 0.003, 20).rotateZ(Math.PI / 2).translate(c[0] - 0.019, c[1], c[2]), lens);
  }
  const pipe = steel.clone(); pipe.side = THREE.DoubleSide;
  add(gTrim, new THREE.CylinderGeometry(0.032, 0.032, 0.09, 28, 1, true).rotateZ(Math.PI / 2).translate(-0.945, 0.112, -0.24), pipe);

  // 深前下巴（分隔板），跟著車頭俯視弧線
  const chin = new THREE.Shape();
  const N = 24, w0 = 0.425;
  for (let i = 0; i <= N; i++) { const z = lerp(-w0, w0, i / N); const x = 1.022 - 0.085 * (z / w0) ** 2 - 0.05 * Math.abs(z / w0) ** 10; if (i) chin.lineTo(x, z); else chin.moveTo(x, z); }
  chin.lineTo(0.78, w0); chin.lineTo(0.78, -w0);
  add(gTrim, new THREE.ExtrudeGeometry(chin, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }).rotateX(Math.PI / 2).translate(0, 0.066, 0), black);

  // 底盤：沿下緣輪廓的一片，同時就是輪艙內壁
  const px = bx, floorPos: number[] = [], floorIdx: number[] = [];
  px.forEach((x, i) => {
    const y = archBottom(x) + 0.006, p = bodyDeform(x, 0, LZ);
    floorPos.push(p[0] * 0.995, y, -p[2] * 0.985, p[0] * 0.995, y, p[2] * 0.985);
    if (i) { const a = i * 2 - 2; floorIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const floor = new THREE.BufferGeometry();
  floor.setAttribute('position', new THREE.Float32BufferAttribute(floorPos, 3));
  floor.setIndex(floorIdx); floor.computeVertexNormals();
  const floorMat = black.clone(); floorMat.side = THREE.DoubleSide;
  add(gTrim, floor, floorMat);

  const rivetGeo = new THREE.SphereGeometry(0.0052, 10, 6);
  const rivets: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    // 側裙
    add(gTrim, new THREE.BoxGeometry(0.8, 0.02, 0.05).translate(0.012, 0.08, s * 0.417), black);
    // 後照鏡
    add(gTrim, new THREE.SphereGeometry(1, 24, 16).scale(0.034, 0.025, 0.04).translate(0.13, 0.42, s * 0.425), black);
    add(gTrim, new THREE.BoxGeometry(0.022, 0.04, 0.05).translate(0.125, 0.392, s * 0.39), black);
    // 尾翼支柱與端板
    const post = new THREE.Shape([[-0.055, 0], [0.045, 0], [0.03, 0.146], [-0.035, 0.154]].map(([x, y]) => new THREE.Vector2(x, y)));
    add(gTrim, new THREE.ExtrudeGeometry(post, { depth: 0.012, bevelEnabled: false }).translate(WING.x, 0.385, s * 0.27 - 0.006), black);
    const plate = new THREE.Shape([[-0.115, -0.045], [0.1, -0.055], [0.115, 0.01], [0.08, 0.03], [-0.115, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
    add(gTrim, new THREE.ExtrudeGeometry(plate, { depth: 0.008, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2 }).translate(WING.x, WING.y, s * WING.span - 0.004), black);
    for (const x of [WHEELS.xf, WHEELS.xr]) {
      const w = wheel(s);
      w.position.set(x, WHEELS.y, s * WHEELS.z);
      gWheels.add(w);
      for (let d = 0; d <= 180; d += 18) rivets.push(rivetGeo.clone().translate(...flarePoint(x, s, d, 0.2085, 0.0105)));
    }
  }
  add(gTrim, mergeGeometries(rivets)!, steel);

  // ---------- 板件縫線（直接畫在 UV 上） ----------
  const S = 1024, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c2 = cv.getContext('2d')!;
  c2.fillStyle = '#fff'; c2.fillRect(0, 0, S, S);
  c2.strokeStyle = '#000'; c2.lineWidth = 2.2; c2.lineJoin = 'round';
  const line = (key: string, A: number[], B: number[], pts: [number, number][], close = false) => {
    const ch = charts.find((c) => c.key === key)!, r = rects.get(key)!;
    // 參數座標 → 圖塊 uv（格點內插）
    const f = (arr: number[], v: number) => { let i = 0; while (i < arr.length - 2 && arr[i + 1] < v) i++; return [i, clamp((v - arr[i]) / (arr[i + 1] - arr[i]), 0, 1)]; };
    c2.beginPath();
    pts.forEach(([a, b], k) => {
      const [i, s] = f(A, a), [j, t] = f(B, b);
      const u = lerp(ch.uv[i][0], ch.uv[i + 1][0], s), v = lerp(ch.uv[j * A.length][1], ch.uv[(j + 1) * A.length][1], t);
      const X = (r.x + u * scale) * S, Y = (r.y + v * scale) * S; // flipY=false
      if (k) c2.lineTo(X, Y); else c2.moveTo(X, Y);
    });
    if (close) c2.closePath();
    c2.stroke();
  };
  const by2 = by.map((v) => v + ext), H = (h: number) => (h * 2 - 1) * HY + ext;
  for (const k of ['body-left', 'body-right']) {
    line(k, bx, by2, [[0.215, H(0.985)], [0.225, H(0.5)], [0.2, H(0.1)], [-0.29, H(0.1)], [-0.33, H(0.3)], [-0.34, H(0.985)]]);
    c2.lineWidth = 4; line(k, bx, by2, [[-0.29, H(0.74)], [-0.19, H(0.745)]]); c2.lineWidth = 2.2;
  }
  // 引擎蓋、行李廂蓋
  line('body-top', bx, bz, [[0.22, -0.36], [0.6, -0.335], [0.9, -0.3], [0.925, -0.27], [0.93, 0], [0.925, 0.27], [0.9, 0.3], [0.6, 0.335], [0.22, 0.36]]);
  line('body-top', bx, bz, [[-0.8, -0.34], [-0.97, -0.33]]);
  line('body-top', bx, bz, [[-0.8, 0.34], [-0.97, 0.33]]);

  // 地面 y=0 → 車身置中
  shell.translate(0, -0.3, 0);
  for (const g of [gGlass, gLights, gWheels, gTrim]) g.position.y = -0.3;
  const body = new THREE.Mesh(shell, new THREE.MeshStandardMaterial() as THREE.Material);
  body.name = 'body';
  root.add(body);
  return { root, body, grooves: cv };
}

/** 位置相同的頂點共用法線（面積加權），接縫看不出來 */
function weldNormals(g: THREE.BufferGeometry) {
  const p = g.attributes.position as THREE.BufferAttribute, idx = g.index!;
  const map = new Map<string, number>(), id = new Int32Array(p.count), acc: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    let n = map.get(k);
    if (n === undefined) { n = acc.length; map.set(k, n); acc.push(new THREE.Vector3()); }
    id[i] = n;
  }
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
