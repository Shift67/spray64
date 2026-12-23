import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, MAT, type Rim, type V3 } from '../cars/kit';
import type { KitSlot, ModCar } from './car';
import type { ModSave } from '../save';
import { markCoat, toSlot } from '../skin';
import { TEXT } from '../text';
import { tuning } from '../tuning';

// ---------- 目錄 ----------
/** fit：輪子多大，0 = 跟原廠一樣、1 = 剛好塞滿輪拱、超過 1 會磨輪拱。w：輪寬的一半。inset：輪距太窄，會磨底盤 */
export interface WheelKit { rim: Rim; tint?: THREE.Material; fit: number; w: number; poke: number; inset?: boolean; price: number }
export const WHEELS: Record<string, WheelKit> = {
  mesh: { rim: 'mesh', fit: 0.3, w: 0.05, poke: 0.006, price: 120 }, eight: { rim: 'eight', fit: 0, w: 0.057, poke: 0.014, price: 110 },
  big: { rim: 'seven', fit: 1.7, w: 0.05, poke: 0.008, price: 130 }, star: { rim: 'star', fit: 0.35, w: 0.055, poke: 0, inset: true, price: 90 },
  ten: { rim: 'ten', tint: MAT.gun, fit: 0.6, w: 0.054, poke: 0.008, price: 140 }, tenB: { rim: 'ten', tint: MAT.bronze, fit: 0.6, w: 0.054, poke: 0.008, price: 150 },
  snow: { rim: 'snow', tint: MAT.gold, fit: 0.5, w: 0.05, poke: 0.004, price: 160 }, snowW: { rim: 'snow', tint: MAT.white, fit: 0.5, w: 0.05, poke: 0.004, price: 150 },
  fan: { rim: 'fan', tint: MAT.white, fit: 0.7, w: 0.06, poke: 0.014, price: 190 }, fanG: { rim: 'fan', tint: MAT.gold, fit: 0.7, w: 0.06, poke: 0.014, price: 200 },
  split: { rim: 'split', tint: MAT.gold, fit: 0.4, w: 0.062, poke: 0.018, price: 210 }, splitB: { rim: 'split', tint: MAT.ink, fit: 0.4, w: 0.062, poke: 0.018, price: 210 },
  dial: { rim: 'dial', tint: MAT.white, fit: 0.4, w: 0.058, poke: 0.012, price: 180 }, twin5: { rim: 'twin5', fit: 0.5, w: 0.053, poke: 0.008, price: 150 },
  tri: { rim: 'tri', tint: MAT.white, fit: 0.2, w: 0.052, poke: 0.006, price: 120 }, steel: { rim: 'steel', fit: 0, w: 0.045, poke: 0, price: 60 },
  lock: { rim: 'lock', fit: 0.8, w: 0.06, poke: 0.012, price: 230 }, meshS: { rim: 'mesh', tint: MAT.metal, fit: 0.9, w: 0.056, poke: 0.012, price: 170 },
  sevenW: { rim: 'ten', tint: MAT.wine, fit: 1.5, w: 0.052, poke: 0.008, price: 130 },
};
/** 裝在這台車上實際多大。z：輪子中心離車子中線 */
export function sizeOf(car: ModCar, id: string) {
  const w = car.wheels, s = car.stock; if (id === 'stock') return { rim: s.rim, tint: undefined, r: w.r, w: s.w, z: w.z, knobs: s.knobs };
  const k = WHEELS[id] ?? WHEELS.mesh, r = w.r + k.fit * (w.arch - 0.007 - w.r);
  return { rim: k.rim, tint: k.tint, r, w: k.w, z: k.inset ? car.side + k.w - 0.013 : Math.max(w.z + s.w + k.poke - k.w, car.side + k.w + 0.005), knobs: false };
}
/** 尾翼：離接點多遠、多高、半寬、弦長…；hx、hz 是腳座的半長、半寬；end 是端板的上下緣；of 是哪台車的原廠件 */
export interface WingKit { hx: number; hz: number; x: number; y: number; span: number; chord: number; thick: number; tilt: number; sweep?: number; droop?: number; end?: [number, number]; look: 'car' | 'resin' | 'carbon'; of?: string; price: number; duck?: boolean; second?: boolean }
export const FOOT_Z = 0.19;
const W = (o: Partial<WingKit>): WingKit => ({ hx: 0.03, hz: 0.009, x: -0.045, y: 0.15, span: 0.37, chord: 0.125, thick: 0.01, tilt: 0.16, look: 'carbon', price: 180, ...o });
export const WINGS: Record<string, WingKit> = {
  gt: W({ hx: 0.034, end: [0.04, -0.037] }), duck: W({ hx: 0.03, hz: 0.034, look: 'resin', duck: true, price: 120 }),
  swan: W({ y: 0.185, span: 0.4, chord: 0.14, end: [0.03, -0.06], price: 240 }), low: W({ y: 0.085, span: 0.33, chord: 0.1, tilt: 0.1, sweep: 0.02, droop: 0.02, look: 'resin', price: 110 }),
  twin: W({ y: 0.13, span: 0.36, chord: 0.1, second: true, end: [0.075, -0.04], price: 260 }), ducktail: W({ hx: 0.03, hz: 0.034, look: 'carbon', duck: true, price: 170 }),
  lip: W({ hx: 0.022, hz: 0.013, x: -0.012, y: 0.058, span: 0.31, chord: 0.082, thick: 0.011, tilt: 0.1, sweep: 0.01, droop: 0.012, look: 'car', of: 'hachi', price: 20 }),
  r9w: W({ x: 0, y: 0.172, span: 0.42, chord: 0.19, thick: 0.013, tilt: 0.16, hx: 0.04, hz: 0.008, end: [0.05, -0.05], look: 'car', of: 'r9', price: 30 }),
  mochiw: W({ x: -0.045, y: 0.036, span: 0.285, chord: 0.17, thick: 0.014, tilt: 0.03, sweep: 0.012, droop: 0.02, hx: 0.028, hz: 0.016, look: 'car', of: 'mochi', price: 20 }),
  sanmaw: W({ x: -0.01, y: 0.2, span: 0.42, chord: 0.2, thick: 0.013, tilt: 0.13, hx: 0.036, hz: 0.007, end: [0.05, -0.15], look: 'car', of: 'sanma', price: 40 }),
  mikanw: W({ hx: 0.02, hz: 0.012, x: -0.01, y: 0.04, span: 0.27, chord: 0.07, thick: 0.01, tilt: 0.08, sweep: 0.012, droop: 0.01, look: 'car', of: 'mikan', price: 20 }),
  kagamiw: W({ hx: 0.026, hz: 0.014, x: -0.028, y: 0.052, span: 0.366, chord: 0.088, thick: 0.016, tilt: 0.06, sweep: -0.03, droop: 0.066, look: 'car', of: 'kagami', price: 20 }),
};
/** 空力套件：前下巴、後分流、側裙。out 伸出去多少、deep 往下多少、fins 後分流的鰭片、fender 寬體 */
export interface AeroKit { slot: KitSlot; out: number; deep: number; look: 'resin' | 'carbon'; price: number; fins?: number; canard?: boolean }
export const KITS: Record<string, AeroKit> = {
  frontS: { slot: 'front', out: 0.035, deep: 0.028, look: 'resin', price: 90 }, frontR: { slot: 'front', out: 0.075, deep: 0.022, look: 'carbon', price: 160, canard: true },
  rearS: { slot: 'rear', out: 0.03, deep: 0.03, look: 'resin', price: 90 }, rearR: { slot: 'rear', out: 0.055, deep: 0.03, look: 'carbon', price: 170, fins: 5 },
  skirtS: { slot: 'skirt', out: 0.024, deep: 0.026, look: 'resin', price: 80 }, skirtR: { slot: 'skirt', out: 0.05, deep: 0.018, look: 'carbon', price: 140 },
};
export const freshMod = (car: ModCar | null): ModSave => ({
  step: 'hub', did: { wheels: false, wing: false, kit: false }, lamps: false, screws: [0, 0], open: false, axles: ['stock', 'stock'], washers: false, rims: null, arch: 0,
  wing: car?.wing ?? null, pos: [0, 0], pick: null, glue: [0, 0], cut: 0, off: 0, field: '', slips: 0, spill: 0, kits: { front: null, rear: null, skirt: null }, fault: null, pop: [], goal: '', test: false,
});
/** 公厘：1:64 的車長約 65mm */
export const mm = (v: number) => v * 32.7;

// ---------- 造型 ----------
const merged = (list: [THREE.Material, THREE.BufferGeometry][]) => {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>(), out = new THREE.Group();
  for (const [m, g] of list) { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); by.set(m, [...(by.get(m) ?? []), q]); }
  for (const [m, gs] of by) out.add(new THREE.Mesh(mergeGeometries(gs)!, m));
  return out;
};
const cast = <T extends THREE.Object3D>(o: T) => { o.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true; }); return o; };

const wheelCache = new Map<string, THREE.Group>();
/** 一根輪軸，原點在軸心；children[0]、[1] 是兩顆輪子，繞 Z 轉。bent：軸彎掉了，轉起來會晃 */
export function axle(car: ModCar, id: string, washers = false, bent = false) {
  const w = sizeOf(car, id), out = new THREE.Group(), z = w.z + (washers ? tuning.washer : 0), key = `${id}${w.r.toFixed(3)}${w.w}`; out.name = 'wheels'; out.userData.loose = true;
  let one = wheelCache.get(key); if (!one) wheelCache.set(key, (one = merged(new Kit().tyre(w.r, w.w, w.rim, w.knobs, w.tint))));
  for (const s of [-1, 1]) { const g = new THREE.Group(), q = one.clone(); q.rotation.x = (s * Math.PI) / 2 + (bent ? 0.13 : 0); g.position.z = s * z; g.add(q); out.add(g); }
  out.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, z * 2, 14).rotateX(Math.PI / 2), MAT.metal));
  if (washers) for (const s of [-1, 1]) out.add(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, tuning.washer * 0.9, 24).rotateX(Math.PI / 2).translate(0, 0, s * (z - w.w - tuning.washer * 0.5)), MAT.gold));
  return cast(out);
}

/** 零件的底色材質由外面給：同一片尾翼可能裝在不同的車上，漆膜貼圖卻只有一張 */
export type Skins = (look: 'car' | 'resin' | 'carbon') => THREE.Material;
/** 尾翼，原點在接點，腳座往下插進車殼一點點 */
export function wing(id: string, skin: Skins, deck?: ModCar['deck']) {
  const k = new Kit(), Y = 0.3, w = WINGS[id] ?? WINGS.gt, { hx, hz } = w; // Kit 完成時會下移 0.3，先加回來
  // 行李箱蓋兩側會往下彎、圓屁股會往前收：鴨尾的底邊跟著車殼走，兩端收成薄薄一片貼住，才不會懸空
  const SPAN = 0.315, M = 47, pull = deck && w.duck ? Array.from({ length: M + 1 }, (_, i) => deck.back(Math.abs((i / M) * 2 - 1) * SPAN)) : null, soft = pull?.map((_, i) => { let a = 0, n = 0; for (let j = -3; j <= 3; j++) { a += pull[Math.max(0, Math.min(M, i + j))]; n++; } return a / n; });
  const sag = (x: number, z: number) => { if (!deck) return 0; const [mx, my] = deck.mount, y = (deck.at(mx + x, z)[1] + deck.at(mx + x, -z)[1]) / 2; return Math.max(-0.06, Math.min(0.02, y - my)); };
  if (w.duck) k.sheet('w', 45, 48, (u, t) => {
    // 鴨尾：緊貼車殼、往後翹起來的一整塊
    const line = [[0.054, -0.004], [0.04, 0.007], [0.018, 0.018], [-0.008, 0.032], [-0.034, 0.05], [-0.056, 0.07], [-0.07, 0.084], [-0.076, 0.085], [-0.079, 0.079], [-0.078, 0.05], [-0.076, 0.022], [-0.074, -0.004]], q = u * (line.length - 1), i = Math.min(line.length - 2, Math.floor(q)), f = q - i, z = (t * 2 - 1) * SPAN, e = 1 - Math.abs(t * 2 - 1) ** 6;
    const x = line[i][0] + (line[i + 1][0] - line[i][0]) * f + (soft?.[Math.round(t * M)] ?? 0), h = 0.004 + line[i][1] + (line[i + 1][1] - line[i][1]) * f; return [x, Y - 0.004 + h * e + sag(x, z) * (1 - 0.4 * (h / 0.09)), z];
  }, [0.3, 1, 0]);
  else k.wing('w', { ...w, y: Y + w.y });
  if (w.second) k.wing('w2', { ...w, x: w.x - 0.035, y: Y + w.y + 0.05, chord: w.chord * 0.62, tilt: w.tilt + 0.16 });
  if (w.end) for (const s of [-1, 1]) k.plate(MAT.plastic, 'side', [[w.x - w.chord * 0.6, w.y + w.end[1]], [w.x + w.chord * 0.58, w.y + w.end[1] * 0.9], [w.x + w.chord * 0.58, w.y + w.end[0] * 0.4], [w.x - w.chord * 0.6, w.y + w.end[0]]], 0.006, [0, Y, s * (w.span + 0.003) - 0.003], 0.001);
  const m = k.finish({}, 1, 0.07), g = m.root, look = skin(w.look);
  toSlot(m.body.geometry, 'wing'); m.body.material = look; markCoat(m.body); m.body.name = 'trim';
  if (!w.duck) {
    // 支架的四個上角各自往上找翼面，剛好埋進去一點：翼面又斜又彎，用同一個高度會從上面穿出來
    const both = new THREE.Mesh(m.body.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), rc = new THREE.Raycaster(), dirUp = new THREE.Vector3(0, 1, 0);
    const top = (x: number, z: number) => { rc.set(new THREE.Vector3(x, -0.5, z), dirUp); const h = rc.intersectObject(both); return h.length > 1 ? h[0].point.y + (h[1].point.y - h[0].point.y) * 0.3 : w.y - w.thick * 0.6; };
    for (const s of [-1, 1]) {
      const c: V3[] = []; for (const z of [s * FOOT_Z - hz, s * FOOT_Z + hz]) c.push([-hx, -0.012, z], [hx, -0.012, z], [w.x + hx * 0.6, top(w.x + hx * 0.6, z), z], [w.x - hx * 1.1, top(w.x - hx * 1.1, z), z]);
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].flatMap(([a, b, e, f]) => [a, b, e, a, e, f]).flatMap((i) => c[i]), 3)); q.computeVertexNormals();
      g.add(new THREE.Mesh(q, w.look === 'carbon' ? MAT.metal : w.look === 'resin' ? MAT.resin : MAT.plastic));
    }
  }
  g.userData.loose = true; return cast(g);
}

/** 保桿下巴、後分流、側裙：沿著這台車的輪廓長出來，所以每台車都合身。座標是車身座標 */
export function aero(car: ModCar, id: string, skin: Skins) {
  const o = KITS[id], k = new Kit(), g0 = car.sill, w = car.wheels, line: { p: V3; n: [number, number] }[][] = [];
  const probe = (from: V3, dir: V3) => { for (const h of [0.03, 0.05, 0.075, 0.1, 0.13]) { const p = car.ray([from[0], g0 + h, from[2]], dir); if (p) return p; } return null; };
  if (o.slot === 'skirt') for (const s of [1, -1]) {
    const a = w.xr + w.arch + 0.02, b = w.xf - w.arch - 0.02, row: typeof line[0] = [];
    for (let i = 0; i <= 24; i++) { const x = a + ((b - a) * i) / 24, p = probe([x, 0, s * 0.8], [0, 0, -s]); row.push({ p: [x, 0, p ? p[2] : s * (w.z + 0.03)], n: [0, s] }); } line.push(row);
  } else {
    const d = o.slot === 'front' ? 1 : -1, wx = d > 0 ? w.xf + w.arch : w.xr - w.arch, cx = wx - d * 0.05, row: typeof line[0] = [], edge = wx + d * 0.03;
    for (let i = 0; i <= 44; i++) { const a = ((i / 44) * 2 - 1) * 1.5, dx = d * Math.cos(a), dz = Math.sin(a), p = probe([cx + dx * 1.2, 0, dz * 1.2], [-dx, 0, -dz]); if (p && (p[0] - edge) * d > 0) row.push({ p, n: [0, 0] }); }
    row.forEach((q, i) => { const a = row[Math.max(0, i - 2)].p, b = row[Math.min(row.length - 1, i + 2)].p; let nx = b[2] - a[2], nz = a[0] - b[0]; const l = Math.hypot(nx, nz) || 1; if ((nx * d + nz * Math.sign(q.p[2]) * 0.2) < 0) { nx = -nx; nz = -nz; } q.n = [nx / l, nz / l]; }); line.push(row);
  }
  // 剖面：[往外, 高度]，從車身貼著往外往下，再從底下收回來
  const D = o.deep, O = o.out, prof: [number, number][] = o.look === 'carbon' ? [[-0.012, 0.034], [0.006, 0.03], [0.012, 0.012], [O, 0.004], [O + 0.004, 0], [O, -0.006], [0, -D * 0.6], [-0.03, -D * 0.6]] : [[-0.012, 0.052], [0.006, 0.048], [O * 0.55, 0.03], [O, 0.004], [O, -D * 0.7], [O - 0.008, -D], [0, -D], [-0.03, -D]];
  line.forEach((row, q) => {
    if (row.length < 3) return; const n = row.length - 1, P = prof.length - 1;
    k.sheet(`k${q}`, 26, 49, (u, t) => {
      const i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i, a = row[i], b = row[i + 1], x = a.p[0] + (b.p[0] - a.p[0]) * f, z = a.p[2] + (b.p[2] - a.p[2]) * f, nx = a.n[0] + (b.n[0] - a.n[0]) * f, nz = a.n[1] + (b.n[1] - a.n[1]) * f;
      const j = Math.min(P - 1, Math.floor(u * P)), e = u * P - j, thin = 1 - 0.75 * Math.abs(t * 2 - 1) ** 8, out = (prof[j][0] + (prof[j + 1][0] - prof[j][0]) * e), y = prof[j][1] + (prof[j + 1][1] - prof[j][1]) * e;
      return [x + nx * (out > 0 ? out * thin : out), g0 + 0.3 + 0.018 + y, z + nz * (out > 0 ? out * thin : out)];
    }, [row[n >> 1].n[0], 0.6, row[n >> 1].n[1]], 0.3);
    const mid = row[n >> 1].p;
    if (o.fins) for (let i = 0; i < o.fins; i++) k.box(MAT.black, [0.11, 0.055, 0.006], [mid[0] + 0.02, g0 + 0.3 + 0.012, (i / (o.fins - 1) - 0.5) * 0.42], 0.002);
    if (o.canard) for (const s of [-1, 1]) { const e = row[s < 0 ? 5 : n - 5].p; k.box(MAT.black, [0.09, 0.006, 0.05], [e[0] - 0.005, g0 + 0.3 + 0.085, e[2] + s * 0.012], 0.002, [0, s * 0.35, 0.14]); }
  });
  const m = k.finish({}, 1, 0.07); toSlot(m.body.geometry, o.slot); m.body.material = skin(o.look); markCoat(m.body); m.body.name = 'trim'; return cast(m.root);
}

// ---------- 合不合 ----------
/** 這組輪子裝在這台車的前（0）後（1）軸，會磨到什麼：arch 輪拱、side 底盤內側、null 很順 */
export function rubWith(car: ModCar, m: ModSave, id: string, i: 0 | 1, washers = m.washers): 'arch' | 'side' | null {
  const w = sizeOf(car, id); if (w.z + (washers ? tuning.washer : 0) - w.w < car.side) return 'side';
  return w.r > archRoom(car, m, i) ? 'arch' : null;
}
export const rubs = (car: ModCar, m: ModSave, i: 0 | 1) => (m.axles[i] ? rubWith(car, m, m.axles[i]!, i) : null);
/** 裝之前就看得出來合不合 */
export function fitText(car: ModCar, m: ModSave, id: string) {
  const a = rubWith(car, m, id, 0) ?? rubWith(car, m, id, 1); return TEXT.bench.fits[a === 'side' || a === 'arch' ? a : 'ok'];
}
/** 輪拱磨開之後，輪子最大可以多大 */
export const archOpen = (m: ModSave, i: 0 | 1) => (i ? Math.max(0, m.arch * 2 - 1) : Math.min(1, m.arch * 2));
export const archRoom = (car: ModCar, m: ModSave, i: 0 | 1) => car.wheels.arch - 0.0069 + tuning.archGrow * archOpen(m, i);
