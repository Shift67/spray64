import * as THREE from 'three';
import { seeThrough } from '../post';
import { moddable, popups } from './split';
import { Kit, MAT, archCuts, curve, hull, lerp, smooth, type V3, type Wheels } from './kit';

const CLEAR = seeThrough(new THREE.MeshPhysicalMaterial({ color: 0x1b2426, transparent: true, opacity: 0.3, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
/** HIROBA MIKAN：圓滾滾的小敞篷，張著嘴笑，跳燈，沒有車頂所以內裝看得到 */
export function buildMikan() {
  const k = new Kit(), W: Wheels = { xf: 0.585, xr: -0.565, y: 0.146, r: 0.146, arch: 0.168, z: 0.352 }, LZ = 0.42, SILL = 0.092;
  const topLine = curve([[-1, 0.362], [-0.96, 0.396], [-0.85, 0.42], [-0.6, 0.428], [-0.3, 0.42], [0.1, 0.42], [0.35, 0.414], [0.6, 0.388], [0.82, 0.342], [0.94, 0.298], [1, 0.25]]);
  const planW = curve([[-1, 0.33], [-0.93, 0.366], [-0.75, 0.392], [-0.5, 0.402], [-0.1, 0.392], [0.3, 0.392], [0.58, 0.4], [0.8, 0.378], [0.93, 0.336], [1, 0.285]]);
  const side = (x: number, y: number) => planW(x) * (1 - 0.06 * smooth(0.2, 0.08, y) - 0.09 * smooth(0.28, 0.44, y));
  const h = hull({
    wheels: W, lz: LZ, sill: SILL, low: (x) => SILL + 0.03 * smooth(-0.8, -1, x) + 0.012 * smooth(0.85, 1, x), archLine: 0.33, side,
    top: (x, zn) => { const a = Math.abs(zn); return topLine(x) - 0.03 * a ** 3 + 0.012 * smooth(0.5, 0.75, a) * smooth(0.3, 0.55, x) * smooth(0.9, 0.7, x); },
    bend: (x, y, zn) => smooth(-0.8, -1, x) * (0.1 * zn * zn + 0.03 * smooth(0.2, 0.1, y)) - smooth(0.76, 1, x) * (0.15 * zn * zn + 0.03 * smooth(0.18, 0.09, y)),
  });
  const DX: [number, number] = [-0.95, -0.78], DZ = 0.26, HX: [number, number] = [-0.36, 0.2], HZ = 0.27;
  k.shell('body', { lx: 1, hy: 0.16, lz: LZ, r: 0.06, nx: 110, ny: 36, nz: 40, xs: [...archCuts(W), ...DX, ...HX], zs: [-DZ, DZ, -HZ, HZ], flat: true, map: h.map, h: h.h });
  k.hole('body', ...HX, -HZ, HZ);
  // 座艙：地板、四面牆、椅子、儀表板、方向盤。跟著車殼走
  const T = k.at('body', 'top'), rim = (x: number, z: number) => T(x, z)[1], wall = (a: V3, b: V3, sx: number, sz: number) => k.box(MAT.dark, [sx, 0.27, sz], [(a[0] + b[0]) / 2, 0.275, (a[2] + b[2]) / 2], 0.004), zw = Math.abs(T(0, HZ)[2]);
  wall([HX[0], 0, 0], [HX[0], 0, 0], 0.012, zw * 2); wall([HX[1], 0, 0], [HX[1], 0, 0], 0.012, zw * 2); for (const s of [-1, 1]) wall([HX[0], 0, s * zw], [HX[1], 0, s * zw], HX[1] - HX[0], 0.012); k.box(MAT.dark, [HX[1] - HX[0], 0.01, zw * 2], [(HX[0] + HX[1]) / 2, 0.145, 0], 0.003); k.box(MAT.dark, [0.44, 0.1, 0.07], [-0.02, 0.2, 0], 0.02);
  const tan = MAT.seat;
  for (const s of [-1, 1]) { k.box(tan, [0.22, 0.07, 0.17], [-0.06, 0.205, s * 0.135], 0.025); k.box(tan, [0.07, 0.24, 0.17], [-0.21, 0.32, s * 0.135], 0.03, [0, 0, 0.28]); k.box(tan, [0.045, 0.07, 0.1], [-0.262, 0.452, s * 0.135], 0.02, [0, 0, 0.28]); }
  k.box(MAT.black, [0.09, 0.09, zw * 1.96], [0.17, rim(0.17, 0) - 0.03, 0], 0.03); k.add('trim', MAT.black, new THREE.TorusGeometry(0.052, 0.007, 8, 28).rotateY(Math.PI / 2).rotateZ(-0.4).translate(0.1, 0.4, 0.135), new THREE.CylinderGeometry(0.007, 0.007, 0.08, 8).rotateZ(1.2).translate(0.135, 0.388, 0.135));
  // 收起來的軟篷、擋風玻璃
  k.box(MAT.black, [0.13, 0.05, zw * 1.9], [-0.4, rim(-0.4, 0) + 0.012, 0], 0.024);
  const low = (t: number): V3 => { const z = lerp(-0.335, 0.335, t); return [0.335 - 0.62 * z * z, rim(0.32, z * 0.98) + 0.004, z]; }, high = (t: number): V3 => { const z = lerp(-0.272, 0.272, t); return [0.135 - 0.5 * z * z, 0.606 - 0.12 * z * z, z]; }, at = (a: number, b: number): V3 => { const p = low(a), q = high(a); return [lerp(p[0], q[0], b), lerp(p[1], q[1], b), lerp(p[2], q[2], b)]; };
  k.patch('glass', CLEAR, at, [0.01, 0.99], [0.01, 0.99], [1, 0.5, 0], 40, 0.1, 20); const n = 12, edge = Array.from({ length: n + 1 }, (_, i) => high(i / n)); k.tube(MAT.black, [low(0), at(0, 0.5), ...edge, at(1, 0.5), low(1)], 0.0105, 0.4);

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  k.patch('trim', MAT.dark, F, [-0.17, 0.17], [0.112, 0.19], fo, 2.6, 1.2, 40); // 笑臉一樣的進氣口
  k.patch('trim', MAT.gun, R, [-0.105, 0.105], [0.23, 0.292], ro, 12);
  for (const s of [-1, 1]) {
    k.patch('lights', MAT.amber, F, [s * 0.31, s * 0.215], [0.2, 0.232], fo, 3.4, 1.6);
    // 圓潤的橢圓尾燈
    k.patch('trim', MAT.black, R, [s * 0.35, s * 0.17], [0.232, 0.318], ro, 3, 1.3); k.patch('lights', MAT.red, R, [s * 0.34, s * 0.245], [0.24, 0.31], ro, 3, 2.4); k.patch('lights', MAT.amber, R, [s * 0.235, s * 0.18], [0.24, 0.31], ro, 3, 2.4);
    k.patch('trim', MAT.steel, k.atY('body', s > 0 ? 'left' : 'right'), [-0.17, -0.09], [0.344, 0.36], [0, 0, s], 3, 1.6, 12);
  }
  k.pipe([-0.985, 0.104, -0.17], 0.019, 0.09); k.mirror(0.255, 0.462, 0.374, [0.028, 0.024, 0.034]);
  k.as('under', () => k.floor('body', h.low)); k.as('front', () => k.box(MAT.black, [0.1, 0.018, 0.5], [0.905, 0.094, 0], 0.008)); k.as('rear', () => k.box(MAT.black, [0.08, 0.026, 0.44], [-0.93, 0.11, 0], 0.01));
  for (const s of ['body-left', 'body-right']) k.line(s, [[0.29, 0.98], [0.3, 0.5], [0.25, 0.12], [-0.17, 0.12], [-0.2, 0.5], [-0.19, 0.98]]);
  k.line('body-top', [[0.36, -0.33], [0.6, -0.33], [0.88, -0.27], [0.91, 0], [0.88, 0.27], [0.6, 0.33], [0.36, 0.33]]); k.line('body-top', [[-0.52, -0.28], [-0.9, -0.25], [-0.93, 0], [-0.9, 0.25], [-0.52, 0.28]], 0.0053, true);
  for (const s of [-1, 1]) k.line('body-top', [[0.67, s * 0.17], [0.79, s * 0.17], [0.79, s * 0.295], [0.67, s * 0.295]], 0.0053, true);
  const model = moddable(k, W, { sill: SILL, half: 0.39, rim: 'seven', tyre: 0.046, deck: [...DX, DZ, -0.86], open: true }); popups(model, { x: 0.675, z: 0.232, half: 0.056, len: 0.108 }); return model;
}
