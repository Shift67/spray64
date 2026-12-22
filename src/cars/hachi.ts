import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, MAT, archCuts, bell, curve, hull, lerp, smooth, type Face, type V3, type Wheels } from './kit';
import type { CarModel } from '../carModel';

const SPLIT = 0.292;
/** 黑白雙色：腰線以下黑、以上白。y 是車身座標，內側一律深灰 */
export function pandaPaint(split = SPLIT - 0.3) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vPy;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPy = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPy;').replace('#include <map_fragment>', `#include <map_fragment>
      { float aa = max(fwidth(vPy), 1e-5), up = smoothstep(-aa, aa, vPy - ${split.toFixed(4)});
        diffuseColor.rgb *= gl_FrontFacing ? mix(vec3(.012, .012, .014), vec3(.74, .74, .72), up) : vec3(.012); }`);
  };
  return m;
}

/** YAMAMICHI HACHI：方正的三門掀背，跳燈、黑白雙色。可以拆：車殼、底盤、輪軸、尾翼各自獨立 */
export function buildHachi(): CarModel {
  const k = new Kit(), W: Wheels = { xf: 0.625, xr: -0.52, y: 0.142, r: 0.142, arch: 0.166, z: 0.336 }, LZ = 0.41, SILL = 0.088;
  const topLine = curve([[-1, 0.445], [-0.975, 0.458], [-0.8, 0.462], [-0.4, 0.448], [0.1, 0.434], [0.35, 0.424], [0.6, 0.392], [0.85, 0.352], [0.96, 0.33], [1, 0.316]]);
  const planW = curve([[-1, 0.368], [-0.92, 0.38], [-0.6, 0.386], [0, 0.386], [0.6, 0.384], [0.88, 0.374], [1, 0.356]]);
  const flare = (x: number, y: number) => { let b = 0; for (const cx of [W.xf, W.xr]) b = Math.max(b, smooth(0.205, 0.17, Math.hypot(x - cx, Math.max(0, y - W.y)))); return b; };
  const side = (x: number, y: number) => planW(x) * (1 - 0.035 * smooth(0.2, 0.09, y) - 0.035 * smooth(0.32, 0.46, y) + 0.012 * bell(y - 0.318, 0.01)) + 0.01 * flare(x, y);
  const h = hull({
    wheels: W, lz: LZ, sill: SILL, low: (x) => SILL + 0.028 * smooth(-0.8, -1, x), archLine: 0.322, side,
    top: (x, zn) => topLine(x) - 0.01 * zn * zn + 0.007 * smooth(0.6, 0.54, Math.abs(zn)) * smooth(0.36, 0.5, x) * smooth(0.95, 0.82, x),
    bend: (x, y, zn) => smooth(-0.86, -1, x) * (0.022 * zn * zn + 0.02 * smooth(0.19, 0.1, y) + 0.03 * smooth(0.3, 0.45, y)) - smooth(0.86, 1, x) * (0.04 * zn * zn + 0.03 * smooth(0.24, 0.32, y) + 0.02 * smooth(0.16, 0.09, y)),
  });
  const DX: [number, number] = [-0.958, -0.815], DZ = 0.3;
  k.shell('body', { lx: 1, hy: 0.18, lz: LZ, r: 0.032, nx: 120, ny: 40, nz: 36, xs: [...archCuts(W), ...DX], zs: [-DZ, DZ], flat: true, map: h.map, h: h.h });
  k.hole('body', DX[0], DX[1], -DZ, DZ);

  // 座艙：前窗斜、車頂平、後面一整片斜的掀背
  const CX = 0.6, CZ = 0.35;
  k.shell('cabin', {
    lx: CX, hy: 0.17, lz: CZ, r: 0.045, ry: 0.035, nx: 40, nz: 22,
    map(cx, y, cz) {
      const u = cx / CX, v = cz / CZ; y = Math.max(0, y);
      let x = lerp(lerp(-0.815, -0.395, Math.pow(y, 0.94)), lerp(0.375, 0.075, y), (u + 1) / 2);
      x += 0.016 * v * v * smooth(0, -1, u) - 0.03 * v * v * smooth(0, 1, u);
      return [x, lerp(0.405, 0.64 - 0.011 * (u + 0.1) ** 2 - 0.01 * v * v, y), v * lerp(0.362, 0.286, Math.pow(y, 1.1)) * lerp(0.97, 1, smooth(-1.1, -0.3, u))];
    },
  });
  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.patch('glass', MAT.glass, cab('front'), [-0.9, 0.9], [0.12, 0.92], [1, 0.5, 0], 14, 1.2, 36);
  k.patch('glass', MAT.glass, cab('rear'), [-0.86, 0.86], [0.24, 0.92], [-1, 0.6, 0], 14, 1.2, 36);
  for (const f of ['left', 'right'] as Face[]) {
    const o: V3 = [0, 0.2, f === 'left' ? 1 : -1];
    k.patch('glass', MAT.glass, cab(f), [-0.12, 0.9], [0.2, 0.88], o, 16);
    k.patch('glass', MAT.glass, cab(f), [-0.8, -0.18], [0.22, 0.86], o, 12);
  }

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  // 車頭：跳燈之間只有一條細縫、下面整條黑保桿，方向燈嵌在保桿裡
  k.patch('trim', MAT.black, F, [-0.25, 0.25], [0.262, 0.286], fo, 14);
  const bumper = (x0: number, dir: 1 | -1, y: number, height: number, w: number, reach: number) => {
    const p: [number, number][] = [];
    for (let i = 0; i <= 24; i++) { const z = lerp(-w, w, i / 24), q = Math.abs(z / w); p.push([x0 + dir * (reach - 0.03 * q * q - 0.05 * q ** 14), z]); }
    k.plate(MAT.plastic, 'plan', [...p, [x0 - dir * 0.16, w], [x0 - dir * 0.16, -w]], height, [0, y + height, 0], 0.005);
  };
  bumper(0.955, 1, 0.168, 0.07, 0.383, 0.075); bumper(-0.955, -1, 0.172, 0.082, 0.386, 0.07);
  bumper(0.945, 1, 0.088, 0.052, 0.37, 0.05);
  for (const s of [-1, 1]) {
    k.box(MAT.amber, [0.012, 0.026, 0.085], [1.018, 0.205, s * 0.265], 0.004); k.box(MAT.lens, [0.01, 0.022, 0.05], [1.0, 0.114, s * 0.25], 0.004);
    k.patch('trim', MAT.plastic, k.atY('body', s > 0 ? 'left' : 'right'), [-0.31, 0.415], [0.196, 0.222], [0, 0, s], 18, 1.8, 20);
    k.patch('trim', MAT.black, k.atY('body', s > 0 ? 'left' : 'right'), [-0.2, -0.11], [0.372, 0.39], [0, 0, s], 8, 1.4, 10);
  }
  // 車尾：黑色燈板、兩邊橫長尾燈、中間牌照
  k.patch('trim', MAT.black, R, [-0.35, 0.35], [0.296, 0.392], ro, 16);
  k.patch('trim', MAT.gun, R, [-0.1, 0.1], [0.31, 0.366], ro, 14, 2);
  for (const s of [-1, 1]) {
    k.patch('lights', MAT.red, R, [s * 0.338, s * 0.205], [0.31, 0.38], ro, 14, 2.2);
    k.patch('lights', MAT.amber, R, [s * 0.196, s * 0.16], [0.31, 0.38], ro, 14, 2.2);
    k.patch('lights', MAT.lens, R, [s * 0.152, s * 0.12], [0.31, 0.38], ro, 14, 2.2);
  }
  k.mirror(0.285, 0.462, 0.388, [0.026, 0.024, 0.032]);

  // 縫線：車門、引擎蓋、掀背門、跳燈蓋
  for (const s of ['body-left', 'body-right']) k.line(s, [[0.32, 0.99], [0.335, 0.5], [0.31, 0.1], [-0.24, 0.1], [-0.25, 0.4], [-0.235, 0.99]]);
  k.line('body-top', [[0.4, -0.345], [0.7, -0.335], [0.9, -0.315], [0.905, 0], [0.9, 0.315], [0.7, 0.335], [0.4, 0.345]]);
  for (const s of [-1, 1]) k.line('body-top', [[0.775, s * 0.155], [0.9, s * 0.155], [0.9, s * 0.3], [0.775, s * 0.3]], 0.0053, true);
  k.line('body-rear', [[-0.34, 0.99], [-0.34, 0.84], [0.34, 0.84], [0.34, 0.99]]);

  const model = k.finish(), { root, body } = model;
  const shell = new THREE.Group(), chassis = new THREE.Group();
  shell.add(...root.children); root.add(shell, chassis);

  // 跳燈：平常開著，手指可以按下去
  const lamps = new THREE.Group(), LX = 0.78, LY = h.map(LX, 1, 0.22)[1] - 0.3; lamps.name = 'lights'; lamps.position.set(LX, LY, 0); shell.add(lamps);
  const UP = 0.62, LEN = 0.12, DEEP = 0.082, wedge = new THREE.Shape([[0, 0.002], [LEN, 0.002], [LEN - DEEP * Math.sin(UP), -DEEP * Math.cos(UP)]].map(([x, y]) => new THREE.Vector2(x, y)));
  const front = (w: number, hh: number, out: number, z: number) => new RoundedBoxGeometry(0.006, hh, w, 3, 0.002).translate(out, -DEEP / 2, 0).rotateZ(-UP).translate(LEN, 0, z);
  for (const s of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.ExtrudeGeometry(wedge, { depth: 0.128, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, s * 0.227 - 0.064), pandaPaint(-9));
    lamps.add(pod, new THREE.Mesh(front(0.124, 0.072, 0.0045, s * 0.227), MAT.black), new THREE.Mesh(front(0.108, 0.054, 0.0085, s * 0.227), MAT.lens));
  }

  // 底盤：黑色塑膠底板，輪子的位置內縮；上面是簡單的內裝和輪軸座
  const c = new Kit(), SIDE = 0.262, WIDE = 0.345, G = 0.172, plan: [number, number][] = [];
  const half = [[0.93, 0.27], [W.xf + G, 0.33], [W.xf + G, SIDE], [W.xf - G, SIDE], [W.xf - G, WIDE], [W.xr + G, WIDE], [W.xr + G, SIDE], [W.xr - G, SIDE], [W.xr - G, 0.33], [-0.93, 0.3]] as [number, number][];
  plan.push(...half, ...half.map(([x, z]) => [x, -z] as [number, number]).reverse());
  c.plate(MAT.plastic, 'plan', plan, 0.03, [0, 0.114, 0], 0.003);
  c.box(MAT.plastic, [0.66, 0.06, 0.5], [-0.02, 0.13, 0], 0.01);
  for (const s of [-1, 1]) { c.box(MAT.seat, [0.17, 0.05, 0.15], [-0.02, 0.18, s * 0.125], 0.018); c.box(MAT.seat, [0.05, 0.19, 0.15], [-0.115, 0.27, s * 0.125], 0.02, [0, 0, 0.2]); }
  c.box(MAT.seat, [0.05, 0.12, 0.42], [-0.32, 0.22, 0], 0.02, [0, 0, 0.25]);
  c.box(MAT.plastic, [0.08, 0.09, 0.5], [0.27, 0.2, 0], 0.02);
  c.add('trim', MAT.plastic, new THREE.TorusGeometry(0.034, 0.006, 8, 24).rotateY(Math.PI / 2).rotateZ(-0.35).translate(0.205, 0.245, 0.125));
  for (const x of [W.xf, W.xr]) for (const s of [-1, 1]) for (const d of [-1, 1]) c.box(MAT.plastic, [0.026, 0.07, 0.03], [x + d * 0.027, 0.137, s * 0.205], 0.004);
  // 底盤底面：排氣管、傳動軸、強化肋，翻過來才有東西看
  c.box(MAT.gun, [0.5, 0.018, 0.09], [-0.02, 0.08, 0], 0.006); c.box(MAT.dull, [0.2, 0.03, 0.12], [-0.8, 0.082, 0.17], 0.012); c.box(MAT.gun, [0.24, 0.016, 0.24], [0.63, 0.081, 0], 0.01);
  c.tube(MAT.dull, [[0.5, 0.08, 0.1], [0.2, 0.078, 0.11], [-0.35, 0.078, 0.11], [-0.62, 0.08, 0.17], [-0.74, 0.08, 0.17]], 0.012);
  c.pipe([-0.965, 0.1, 0.21], 0.018, 0.12);
  for (const s of [-1, 1]) c.box(MAT.plastic, [0.6, 0.012, 0.02], [0.03, 0.08, s * 0.25], 0.004);
  const screws: V3[] = [[0.86, 0.068 - 0.3, 0], [-0.84, 0.068 - 0.3, -0.06]];
  for (const [x, , z] of screws) c.add('trim', MAT.plastic, new THREE.CylinderGeometry(0.058, 0.05, 0.02, 32).translate(x, 0.084, z));
  c.bitsInto(chassis);

  const at = (x: number, z: number): V3 => { const p = k.at('body', 'top')(x, z); return [p[0], p[1] - 0.3, p[2]]; };
  const paint = () => pandaPaint();
  body.material = paint();
  return { ...model, mod: { shell, chassis, lamps, lampUp: UP, screws, wheels: { ...W, y: W.y - 0.3 }, side: SIDE, deck: { x0: DX[0], x1: DX[1], z: DZ, at, mount: at(-0.885, 0) }, paint } };
}
