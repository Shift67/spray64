import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, MAT, type Rim } from '../cars/kit';
import type { ModCar } from './car';
import type { ModSave } from '../save';
import { tuning } from '../tuning';

/** 輪框組：半徑 r、輪寬的一半 w、輪子中心離車子中線 z（車長 = 2） */
export interface WheelKit { rim: Rim; r: number; w: number; z: number }
export const WHEELS: Record<string, WheelKit> = {
  stock: { rim: 'plain', r: 0.142, w: 0.045, z: 0.336 },
  mesh: { rim: 'mesh', r: 0.147, w: 0.05, z: 0.342 },
  eight: { rim: 'eight', r: 0.141, w: 0.057, z: 0.35 },
  /** 太大：會磨輪拱 */
  big: { rim: 'seven', r: 0.171, w: 0.05, z: 0.344 },
  /** 輪距太窄：會磨底盤 */
  star: { rim: 'star', r: 0.148, w: 0.055, z: 0.304 },
};
/** 尾翼腳座：統一左右各一個，在接點兩旁 FOOT_Z。hx、hz 是腳座的半長、半寬 */
export const FOOT_Z = 0.19;
export interface WingKit { hx: number; hz: number }
export const WINGS: Record<string, WingKit> = { lip: { hx: 0.022, hz: 0.013 }, gt: { hx: 0.034, hz: 0.009 }, duck: { hx: 0.03, hz: 0.034 } };

/** 第一次打開工作桌時，零件盒裡就有的東西 */
export const STARTER: Record<string, number> = { mesh: 1, eight: 1, big: 1, star: 1, gt: 1, duck: 1 };
export const freshMod = (): ModSave => ({
  step: 'hub', did: { wheels: false, wing: false }, lamps: true, screws: [0, 0], open: false, axles: ['stock', 'stock'], washers: false, rims: null, arch: 0,
  wing: 'lip', pos: [0, 0], pick: null, glue: [0, 0], cut: 0, off: 0, field: '', slips: 0, spill: 0,
});

/** 公厘：1:64 的車長約 65mm */
export const mm = (v: number) => v * 32.7;

const merged = (list: [THREE.Material, THREE.BufferGeometry][]) => {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>(), out = new THREE.Group();
  for (const [m, g] of list) { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); by.set(m, [...(by.get(m) ?? []), q]); }
  for (const [m, gs] of by) out.add(new THREE.Mesh(mergeGeometries(gs)!, m));
  return out;
};
const cast = <T extends THREE.Object3D>(o: T) => { o.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true; }); return o; };

const wheelCache = new Map<string, THREE.Group>();
/** 一根輪軸，原點在軸心；children[0]、[1] 是兩顆輪子，繞 Z 轉 */
export function axle(id: string, washers = false) {
  const w = WHEELS[id], out = new THREE.Group(), z = w.z + (washers ? tuning.washer : 0); out.name = 'wheels';
  let one = wheelCache.get(id); if (!one) wheelCache.set(id, (one = merged(new Kit().tyre(w.r, w.w, w.rim))));
  for (const s of [-1, 1]) { const g = new THREE.Group(), q = one.clone(); q.rotation.x = (s * Math.PI) / 2; g.position.z = s * z; g.add(q); out.add(g); }
  out.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, z * 2, 14).rotateX(Math.PI / 2), MAT.metal));
  if (washers) for (const s of [-1, 1]) out.add(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, tuning.washer * 0.9, 24).rotateX(Math.PI / 2).translate(0, 0, s * (z - w.w - tuning.washer * 0.5)), MAT.gold));
  return cast(out);
}

/** 尾翼，原點在接點，腳座往下插進車殼一點點 */
export function wing(id: string, paint: () => THREE.Material) {
  const k = new Kit(), Y = 0.3, { hx, hz } = WINGS[id]; // Kit 完成時會下移 0.3，先加回來
  if (id === 'lip') k.wing('w', { x: -0.012, y: Y + 0.058, span: 0.31, chord: 0.082, thick: 0.011, tilt: 0.1, sweep: 0.01, droop: 0.012 });
  if (id === 'gt') {
    k.wing('w', { x: -0.045, y: Y + 0.152, span: 0.37, chord: 0.125, thick: 0.01, tilt: 0.16 });
    for (const s of [-1, 1]) k.plate(MAT.plastic, 'side', [[-0.115, 0.115], [0.028, 0.125], [0.028, 0.172], [-0.115, 0.192]], 0.006, [0, Y, s * 0.373 - 0.003], 0.001);
  }
  if (id === 'duck') k.sheet('w', 45, 48, (u, t) => {
    // 鴨尾：緊貼車殼、往後翹起來的一整塊
    const line = [[0.054, -0.004], [0.04, 0.007], [0.018, 0.018], [-0.008, 0.032], [-0.034, 0.05], [-0.056, 0.07], [-0.07, 0.084], [-0.076, 0.085], [-0.079, 0.079], [-0.078, 0.05], [-0.076, 0.022], [-0.074, -0.004]], q = u * (line.length - 1), i = Math.min(line.length - 2, Math.floor(q)), f = q - i, z = (t * 2 - 1) * 0.315, e = 1 - Math.abs(t * 2 - 1) ** 6 * 0.8;
    return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, Y - 0.004 + (0.004 + line[i][1] + (line[i + 1][1] - line[i][1]) * f) * e, z];
  }, [0.3, 1, 0]);
  const m = k.finish(), g = m.root;
  m.body.material = id === 'lip' ? paint() : new THREE.MeshPhysicalMaterial({ color: id === 'gt' ? 0x1b1c1f : 0x6c6f70, roughness: id === 'gt' ? 0.38 : 0.68, clearcoat: id === 'gt' ? 0.7 : 0, side: THREE.DoubleSide });
  if (id === 'lip' || id === 'gt') for (const s of [-1, 1]) {
    const top = id === 'gt' ? 0.14 : 0.056, foot = new THREE.Shape([[-hx, -0.012], [hx, -0.012], [id === 'gt' ? hx - 0.025 : hx, top], [id === 'gt' ? -hx - 0.04 : -hx - 0.004, top]].map(([x, y]) => new THREE.Vector2(x, y)));
    g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(foot, { depth: hz * 2, bevelEnabled: false }).translate(0, 0, s * FOOT_Z - hz), id === 'gt' ? MAT.metal : m.body.material));
  }
  return cast(g);
}

/** 這根輪軸磨到什麼：arch 輪拱、side 底盤內側、null 很順 */
export function rubs(car: ModCar, m: ModSave, i: 0 | 1): 'arch' | 'side' | null {
  const id = m.axles[i]; if (!id) return null;
  const w = WHEELS[id];
  if (w.z + (m.washers ? tuning.washer : 0) - w.w < car.side) return 'side';
  return w.r > archRoom(car, m, i) ? 'arch' : null;
}
/** 輪拱磨開之後，輪子最大可以多大 */
export const archOpen = (m: ModSave, i: 0 | 1) => (i ? Math.max(0, m.arch * 2 - 1) : Math.min(1, m.arch * 2));
export const archRoom = (car: ModCar, m: ModSave, i: 0 | 1) => car.wheels.arch - 0.007 + tuning.archGrow * archOpen(m, i);
