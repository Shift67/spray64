import * as THREE from 'three';
import { seeThrough } from '../post';
import { moddable, popups } from './split';
import { Kit, MAT, archCuts, curve, lerp, loft, smooth, taper, type V3, type Wheels } from './kit';

const CLEAR = seeThrough(new THREE.MeshPhysicalMaterial({ color: 0x1b2426, transparent: true, opacity: 0.3, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
/** HIROBA MIKAN：圓滾滾的小敞篷，張著嘴笑，跳燈，沒有車頂所以內裝看得到 */
export function buildMikan() {
  const k = new Kit(), W: Wheels = { xf: 0.585, xr: -0.565, y: 0.146, r: 0.146, arch: 0.168, z: 0.352 }, LZ = 0.42, SILL = 0.092;
  const belt = curve([[-1, 0.318], [-0.94, 0.362], [-0.82, 0.392], [-0.6, 0.402], [-0.32, 0.386], [0, 0.384], [0.3, 0.386], [0.56, 0.376], [0.76, 0.338], [0.9, 0.282], [1, 0.222]]);
  const plan = curve([[-1, 0.87], [-0.92, 0.935], [-0.75, 0.975], [-0.55, 1], [-0.12, 0.955], [0.25, 0.962], [0.56, 0.995], [0.78, 0.965], [0.92, 0.9], [1, 0.82]]);
  const row = (y: (x: number) => number, w: number) => ({ y, w: (x: number) => w * plan(x) });
  // 圓的剖面：中段最寬，上下都往內收；後輪上方微微翹起屁股
  const h = loft({
    wheels: W, lz: LZ, soft: true, archRow: 3, lip: 0.008, lipW: 0.15, low: (x) => SILL + 0.035 * smooth(-0.8, -1, x) + 0.012 * smooth(0.85, 1, x),
    rows: [row(() => SILL, 0.374), row((x) => Math.min(0.165, belt(x) * 0.6), 0.401), row((x) => Math.min(0.25, belt(x) * 0.8), 0.412), row((x) => Math.min(0.332, belt(x) - 0.02), 0.4), row(belt, 0.352)],
    crown: (x, zn) => { const a = Math.abs(zn), f = smooth(0.42, 0.6, x) * smooth(0.95, 0.74, x); return (1 - zn * zn) * lerp(0.03, 0.036, f) - 0.008 * f * smooth(0.7, 0.35, a); },
    bend: (x, y, zn) => taper(-0.73, -1, x) * (0.115 * zn * zn + 0.03 * smooth(0.2, 0.1, y) + 0.03 * smooth(0.27, 0.36, y)) - taper(0.75, 1, x, 1.2) * (0.17 * zn * zn + 0.024 * smooth(0.18, 0.09, y)),
  });
  const DX: [number, number] = [-0.95, -0.78], DZ = 0.26, HX: [number, number] = [-0.36, 0.2], HZ = 0.27;
  k.shell('body', { lx: 1, hy: 0.16, lz: LZ, r: 0.06, nx: 110, ny: 36, nz: 40, xs: [...archCuts(W), ...DX, ...HX], zs: [-DZ, DZ, -HZ, HZ], hs: h.hs, flat: true, map: h.map, h: h.h });
  k.hole('body', ...HX, -HZ, HZ);
  // 座艙：地板、四面牆、椅子、儀表板、方向盤、擋風玻璃，噴漆前整組拿出來
  k.insert('cabin', () => {
  const T = k.at('body', 'top'), rim = (x: number, z: number) => T(x, z)[1], wall = (a: V3, b: V3, sx: number, sz: number) => k.box(MAT.dark, [sx, 0.27, sz], [(a[0] + b[0]) / 2, 0.275, (a[2] + b[2]) / 2], 0.004), zw = Math.abs(T(0, HZ)[2]);
  wall([HX[0], 0, 0], [HX[0], 0, 0], 0.012, zw * 2); wall([HX[1], 0, 0], [HX[1], 0, 0], 0.012, zw * 2); for (const s of [-1, 1]) wall([HX[0], 0, s * zw], [HX[1], 0, s * zw], HX[1] - HX[0], 0.012); k.box(MAT.dark, [HX[1] - HX[0], 0.01, zw * 2], [(HX[0] + HX[1]) / 2, 0.145, 0], 0.003); k.box(MAT.dark, [0.44, 0.1, 0.07], [-0.02, 0.2, 0], 0.02);
  const tan = MAT.seat;
  for (const s of [-1, 1]) { k.box(tan, [0.22, 0.07, 0.17], [-0.06, 0.205, s * 0.135], 0.025); k.box(tan, [0.07, 0.24, 0.17], [-0.21, 0.32, s * 0.135], 0.03, [0, 0, 0.28]); k.box(tan, [0.045, 0.07, 0.1], [-0.262, 0.452, s * 0.135], 0.02, [0, 0, 0.28]); }
  k.box(MAT.black, [0.09, 0.09, zw * 1.96], [0.17, rim(0.17, 0) - 0.03, 0], 0.03); k.add('trim', MAT.black, new THREE.TorusGeometry(0.052, 0.007, 8, 28).rotateY(Math.PI / 2).rotateZ(-0.4).translate(0.1, 0.4, 0.135), new THREE.CylinderGeometry(0.007, 0.007, 0.08, 8).rotateZ(1.2).translate(0.135, 0.388, 0.135));
  // 收起來的軟篷、擋風玻璃
  k.box(MAT.black, [0.13, 0.05, zw * 1.9], [-0.4, rim(-0.4, 0) + 0.012, 0], 0.024);
  const low = (t: number): V3 => { const z = lerp(-0.335, 0.335, t); return [0.335 - 0.62 * z * z, rim(0.32, z * 0.98) + 0.004, z]; }, high = (t: number): V3 => { const z = lerp(-0.272, 0.272, t); return [0.135 - 0.5 * z * z, 0.606 - 0.12 * z * z, z]; }, at = (a: number, b: number): V3 => { const p = low(a), q = high(a); return [lerp(p[0], q[0], b), lerp(p[1], q[1], b), lerp(p[2], q[2], b)]; };
  k.patch('glass', CLEAR, at, [0.01, 0.99], [0.01, 0.99], [1, 0.5, 0], 40, 0.1, 20); const n = 12, edge = Array.from({ length: n + 1 }, (_, i) => high(i / n)); const foot = (t: number): V3 => { const p = low(t), q = at(t, 0.12); return [2.2 * p[0] - 1.2 * q[0], 2.2 * p[1] - 1.2 * q[1], 2.2 * p[2] - 1.2 * q[2]]; }; k.tube(MAT.black, [foot(0), low(0), at(0, 0.5), ...edge, at(1, 0.5), low(1), foot(1)], 0.0105, 0.4); // 框腳插進車身裡

  });

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  k.patch('trim', MAT.dark, F, [-0.17, 0.17], [0.112, 0.19], fo, 2.6, 1.2, 40); // 笑臉一樣的進氣口
  k.patch('trim', MAT.black, R, [-0.115, 0.115], [0.225, 0.297], ro, 12); k.patch('trim', MAT.dull, R, [-0.092, 0.092], [0.236, 0.286], ro, 12, 2);
  for (const s of [-1, 1]) {
    k.patch('lights', MAT.amber, F, [s * 0.31, s * 0.215], [0.2, 0.232], fo, 3.4, 1.6);
    // 圓潤的橢圓尾燈
    k.patch('trim', MAT.black, R, [s * 0.35, s * 0.17], [0.232, 0.318], ro, 3, 1.3); k.patch('lights', MAT.red, R, [s * 0.34, s * 0.245], [0.24, 0.31], ro, 3, 2.4); k.patch('lights', MAT.amber, R, [s * 0.235, s * 0.18], [0.24, 0.31], ro, 3, 2.4);
    k.patch('trim', MAT.steel, k.atY('body', s > 0 ? 'left' : 'right'), [-0.17, -0.09], [0.344, 0.36], [0, 0, s], 3, 1.6, 12);
  }
  k.pipe([-0.985, 0.104, -0.17], 0.019, 0.09); k.mirror(0.235, 0.446, 0.398, [0.03, 0.022, 0.034]);
  k.as('under', () => k.floor('body', h.low)); k.as('front', () => k.chin(MAT.black, 'front', 0.27, 0.107, 0.008, 0.012)); k.as('rear', () => k.chin(MAT.black, 'rear', 0.27, 0.13, 0.004, 0.02));
  for (const s of ['body-left', 'body-right']) k.line(s, [[0.29, 0.98], [0.3, 0.5], [0.25, 0.12], [-0.17, 0.12], [-0.2, 0.5], [-0.19, 0.98]]);
  k.line('body-top', [[0.36, -0.3], [0.62, -0.3], [0.655, -0.155], [0.86, -0.145], [0.88, 0], [0.86, 0.145], [0.655, 0.155], [0.62, 0.3], [0.36, 0.3]]); k.line('body-top', [[-0.52, -0.28], [-0.9, -0.25], [-0.93, 0], [-0.9, 0.25], [-0.52, 0.28]], 0.0053, true);
  const model = moddable(k, W, { sill: SILL, half: 0.39, rim: 'seven', tyre: 0.046, deck: [...DX, DZ, -0.86], open: true }); popups(model, { x: 0.675, z: 0.232, half: 0.056, len: 0.108 }); return model;
}
