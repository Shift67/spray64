import * as THREE from 'three';
import { moddable } from './split';
import { Kit, MAT, archCuts, curve, hull, lerp, smooth, type Face, type V3, type Wheels } from './kit';

/** KUROSE KUMA：短軸方盒子越野車，黑色方輪拱、顆粒胎、背著備胎、車頂燈排 */
export function buildKuma() {
  const k = new Kit(), W: Wheels = { xf: 0.585, xr: -0.525, y: 0.205, r: 0.205, arch: 0.236, z: 0.415 }, LZ = 0.42, SILL = 0.27, LX = 0.91, OFF = 0.03;
  const topLine = curve([[-0.91, 0.66], [0, 0.664], [0.3, 0.668], [0.55, 0.662], [0.75, 0.646], [0.86, 0.631], [0.91, 0.616]]);
  const side = (x: number, y: number) => lerp(0.4, 0.412, smooth(0.95, 0.5, Math.abs(x))) * (1 - 0.02 * smooth(0.36, 0.27, y) - 0.02 * smooth(0.56, 0.66, y));
  const w0: Wheels = { ...W, xf: W.xf - OFF, xr: W.xr - OFF };
  const h = hull({
    wheels: w0, lz: LZ, sill: SILL, archLine: 0.455, side,
    top: (x, zn) => topLine(x) - 0.026 * zn * zn + // 鈑金微微拱起，反光才會收成一條、不會整片發白
      0.014 * smooth(0.62, 0.56, Math.abs(zn)) * smooth(0.27, 0.32, x) * smooth(0.9, 0.86, x),
    bend: (x, y, zn) => OFF + smooth(-0.8, -0.91, x) * 0.012 * zn * zn - smooth(0.75, 0.91, x) * (0.02 * zn * zn + 0.012 * smooth(0.5, 0.63, y)),
  });
  k.shell('body', { lx: LX, hy: 0.2, lz: LZ, r: 0.036, nx: 64, ny: 24, nz: 40, xs: [...archCuts(w0), 0.27, 0.285, 0.305, 0.32, 0.86, 0.873, 0.887, 0.9], zs: [0.235, 0.241, 0.248, 0.254, 0.26].flatMap((z) => [z, -z]), flat: true, map: h.map, h: h.h });
  const CX = 0.57, CZ = 0.4;
  k.shell('cabin', {
    lx: CX, hy: 0.2, lz: CZ, r: 0.05, nx: 26, nz: 22,
    map(cx, h, cz) {
      const u = cx / CX, v = cz / CZ; h = Math.max(0, h);
      const x = lerp(lerp(-0.862, -0.84, h), lerp(0.335, 0.2, h), (u + 1) / 2) - 0.014 * v * v * smooth(0.2, 1, u);
      return [x, lerp(0.6, 1.034 - 0.03 * u * u - 0.04 * v * v, h), v * lerp(0.4, 0.362, h)];
    },
  });
  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.patch('glass', MAT.glass, cab('front'), [-0.88, 0.88], [0.24, 0.87], [1, 0.3, 0], 12);
  k.patch('glass', MAT.glass, cab('rear'), [-0.74, 0.74], [0.3, 0.84], [-1, 0.2, 0], 12);
  for (const f of ['left', 'right'] as Face[]) {
    const o: V3 = [0, 0.1, f === 'left' ? 1 : -1];
    k.patch('glass', MAT.glass, cab(f), [0.1, 0.86], [0.24, 0.84], o, 12);
    k.patch('glass', MAT.glass, cab(f), [-0.84, -0.02], [0.24, 0.84], o, 12);
  }

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  // 車頭：黑面板、圓燈、橫條水箱罩
  k.patch('trim', MAT.black, F, [-0.375, 0.375], [0.43, 0.598], fo, 14);
  for (const y of [0.47, 0.514, 0.558]) k.box(MAT.gun, [0.014, 0.016, 0.36], [0.945, y, 0], 0.004);
  for (const s of [-1, 1]) {
    k.lamp(MAT.lens, [0.938, 0.522, s * 0.282], 0.058, 1, MAT.steel, 0.03);
    k.lamp(MAT.amber, [0.934, 0.45, s * 0.215], 0.016, 1, MAT.gun, 0.016);
    // 後燈直立在兩側
    k.patch('trim', MAT.black, R, [s * 0.402, s * 0.33], [0.4, 0.58], ro, 12);
    k.patch('lights', MAT.red, R, [s * 0.396, s * 0.338], [0.485, 0.572], ro, 10, 2.2);
    k.patch('lights', MAT.amber, R, [s * 0.396, s * 0.338], [0.408, 0.474], ro, 10, 2.2);
  }
  // 保桿、絞盤座、拖車鉤、霧燈
  k.as('front', () => { k.box(MAT.black, [0.095, 0.095, 0.82], [0.972, 0.325, 0], 0.018); k.box(MAT.black, [0.06, 0.075, 0.3], [0.985, 0.398, 0], 0.014); });
  k.as('rear', () => k.box(MAT.black, [0.075, 0.09, 0.8], [-0.905, 0.325, 0], 0.016));
  for (const s of [-1, 1]) {
    k.as('front', () => { k.add('trim', MAT.red, new THREE.TorusGeometry(0.022, 0.0075, 8, 20).rotateY(Math.PI / 2).translate(1.025, 0.318, s * 0.2)); k.lamp(MAT.lens, [1.018, 0.333, s * 0.315], 0.026, 1, MAT.gun, 0.014); });
    k.as('skirt', () => { k.box(MAT.steel, [0.78, 0.03, 0.03], [0.03, 0.225, s * 0.425], 0.012); for (const x of [-0.22, 0.28]) k.box(MAT.black, [0.03, 0.02, 0.1], [x, 0.235, s * 0.38], 0.004); }); // 側踏桿
  }
  // 黑色方輪拱：梯形外框挖掉輪弧
  const arch = (cx: number, s: number) => {
    const p = new THREE.Shape(), r = W.arch - 0.004, y0 = 0.262, a0 = Math.asin((y0 - W.y) / r);
    p.moveTo(0.318, y0); p.lineTo(0.262, 0.452); p.quadraticCurveTo(0.246, 0.486, 0.206, 0.486); p.lineTo(-0.206, 0.486); p.quadraticCurveTo(-0.246, 0.486, -0.262, 0.452); p.lineTo(-0.318, y0);
    p.lineTo(-r * Math.cos(a0), y0); p.absarc(0, W.y, r, Math.PI - a0, a0, true); p.closePath();
    const g = new THREE.ExtrudeGeometry(p, { depth: 0.066, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.01, bevelSegments: 3, curveSegments: 32 }).translate(cx, 0, 0.398);
    k.add('trim', MAT.black, s > 0 ? g : g.rotateY(Math.PI).translate(2 * cx, 0, 0));
  };
  for (const s of [-1, 1]) for (const x of [W.xf, W.xr]) arch(x, s);
  // 底盤：大樑、車軸、差速器
  k.as('under', () => {
  k.floor('body', h.low);
  k.box(MAT.black, [1.7, 0.09, 0.42], [0.03, 0.24, 0], 0.01);
  for (const x of [W.xf, W.xr]) { k.add('trim', MAT.gun, new THREE.CylinderGeometry(0.022, 0.022, 0.8, 12).rotateX(Math.PI / 2).translate(x, W.y, 0), new THREE.SphereGeometry(0.062, 20, 14).translate(x, W.y, 0.09)); }
  });
  k.pipe([-0.925, 0.238, 0.29], 0.022, 0.1);
  // 背後備胎
  for (const [m, g] of k.tyre(0.185, 0.05, 'dish', true)) k.add('trim', m, g.clone().rotateZ(Math.PI / 2).translate(-0.945, 0.64, -0.06));
  k.box(MAT.black, [0.06, 0.1, 0.1], [-0.89, 0.64, -0.06], 0.01);
  // 車頂燈排與置物架橫桿
  k.box(MAT.black, [0.03, 0.03, 0.6], [0.165, 1.034, 0], 0.01); for (const z of [-0.26, 0, 0.26]) k.box(MAT.black, [0.016, 0.1, 0.022], [0.158, 0.987, z], 0.003); // 支架接到車頂
  k.stay(() => { for (const z of [-0.225, -0.075, 0.075, 0.225]) k.lamp(MAT.lens, [0.185, 1.057, z], 0.04, 1, MAT.black, 0.03); }); // 車頂燈架不用拆
  for (const s of [-1, 1]) {
    k.tube(MAT.black, [[0.06, 0.985, s * 0.33], [0.04, 1.046, s * 0.33], [-0.76, 1.046, s * 0.33], [-0.78, 0.985, s * 0.33]], 0.011, 0.1);
    // 門把、門鉸鏈
    const S = k.atY('body', s > 0 ? 'left' : 'right');
    k.patch('trim', MAT.black, S, [-0.16, -0.06], [0.575, 0.6], [0, 0, s], 8, 2.4, 10);
    for (const y of [0.4, 0.56]) k.box(MAT.black, [0.035, 0.022, 0.014], [0.322, y, s * 0.412], 0.004);
  }
  k.mirror(0.27, 0.735, 0.482, [0.022, 0.044, 0.032]);
  // 通氣管沿著右側 A 柱上去
  k.tube(MAT.black, [[0.5, 0.56, -0.425], [0.38, 0.6, -0.432], [0.33, 0.66, -0.43], [0.235, 0.98, -0.4], [0.232, 1.04, -0.395]], 0.018, 0.4); k.box(MAT.black, [0.05, 0.05, 0.034], [0.245, 1.065, -0.393], 0.01);

  for (const s of ['body-left', 'body-right']) { k.line(s, [[0.29, 0.99], [0.29, 0.08], [-0.2, 0.08], [-0.24, 0.3], [-0.245, 0.99]]); k.line(s, [[0.4, 0.8], [0.86, 0.8]]); k.line(s, [[-0.3, 0.8], [-0.87, 0.8]]); }
  k.line('body-top', [[0.33, -0.27], [0.84, -0.27], [0.86, -0.25], [0.86, 0.25], [0.84, 0.27], [0.33, 0.27]]);
  k.line('body-rear', [[-0.31, 0.99], [-0.31, 0.1], [0.31, 0.1], [0.31, 0.99]]);
  for (const s of [-1, 1]) k.patch('trim', MAT.black, k.at('body', 'top'), [0.42, 0.52], [s * 0.09, s * 0.21], [0, 1, 0], 10, 1.2, 12);
  return moddable(k, W, { sill: 0.25, half: 0.41, posts: [0.4, -0.34], rim: 'dish', tyre: 0.066, knobs: true, deck: [-0.77, -0.6, 0.3, -0.69] });
}
