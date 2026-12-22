import * as THREE from 'three';
import { Kit, MAT, archCuts, curve, hull, lerp, smooth, type Face, type V3, type Wheels } from './kit';

/** KUROSE SANMA：又長又低的耐力賽車，四個鼓起的輪拱夾著水滴座艙，車尾一整片大翼 */
export function buildSanma() {
  const k = new Kit(), W: Wheels = { xf: 0.6, xr: -0.55, y: 0.138, r: 0.138, arch: 0.156, z: 0.39 }, LZ = 0.45, SILL = 0.06;
  const mid = curve([[-1, 0.27], [-0.85, 0.275], [-0.5, 0.28], [0, 0.275], [0.3, 0.262], [0.55, 0.235], [0.8, 0.19], [0.94, 0.152], [1, 0.128]]);
  const fender = curve([[-1, 0.31], [-0.88, 0.342], [-0.7, 0.364], [-0.55, 0.37], [-0.35, 0.342], [-0.1, 0.296], [0.15, 0.29], [0.35, 0.318], [0.56, 0.342], [0.72, 0.318], [0.88, 0.246], [0.96, 0.19], [1, 0.142]]);
  const planW = curve([[-1, 0.428], [-0.85, 0.44], [-0.55, 0.448], [-0.25, 0.43], [0.05, 0.418], [0.3, 0.428], [0.6, 0.446], [0.82, 0.434], [0.94, 0.41], [1, 0.38]]);
  const side = (x: number, y: number) => planW(x) * (1 - 0.05 * smooth(0.16, 0.05, y) - 0.06 * smooth(0.24, 0.37, y));
  const h = hull({
    wheels: W, lz: LZ, sill: SILL, low: (x) => SILL + 0.05 * smooth(-0.84, -1, x), archLine: 0.312, side,
    top: (x, zn) => { const a = Math.abs(zn), t = smooth(0.42, 0.68, a); return lerp(mid(x), fender(x), t) - 0.035 * smooth(0.82, 1, a) * smooth(1, 0.9, Math.abs(x)); },
    bend: (x, y, zn) => smooth(-0.85, -1, x) * (0.03 * zn * zn + 0.05 * smooth(0.18, 0.06, y)) - smooth(0.76, 1, x) * (0.13 * zn * zn + 0.02 * smooth(0.1, 0.06, y)),
  });
  k.shell('body', { lx: 1, hy: 0.13, lz: LZ, r: 0.05, nx: 92, nz: 60, xs: archCuts(W), flat: true, map: h.map, h: h.h });
  const CX = 0.6, CZ = 0.26;
  k.shell('cabin', {
    lx: CX, hy: 0.13, lz: CZ, r: 0.08, ry: 0.05, nx: 40, nz: 26,
    map(cx, h, cz) {
      const u = cx / CX, v = cz / CZ; h = Math.max(0, h);
      const x = lerp(lerp(-0.86, -0.38, Math.pow(h, 0.7)), lerp(0.5, 0.13, Math.pow(h, 0.86)), (u + 1) / 2) - 0.12 * v * v * smooth(0, 1, u);
      const thin = lerp(0.5, 1, smooth(-1.05, 0.05, u));
      return [x, lerp(mid(x) - 0.03, 0.482 - 0.026 * (u - 0.25) ** 2 - 0.03 * v * v, h), v * lerp(0.268, 0.172, Math.pow(h, 1.25)) * thin];
    },
  });
  const X = -0.925, Y = 0.475, SPAN = 0.42;
  k.wing('wing', { x: X, y: Y, span: SPAN, chord: 0.2, thick: 0.013, tilt: 0.13 });

  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.patch('glass', MAT.glass, cab('front'), [-0.94, 0.94], [0.26, 0.93], [1, 0.5, 0], 8, 1.3, 40);
  for (const f of ['left', 'right'] as Face[]) k.patch('glass', MAT.glass, cab(f), [0.02, 0.93], [0.34, 0.86], [0, 0.3, f === 'left' ? 1 : -1], 7);

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), T = k.at('body', 'top'), up: V3 = [0.3, 1, 0], fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  k.patch('trim', MAT.black, F, [-0.17, 0.17], [0.076, 0.112], fo, 10);
  k.patch('trim', MAT.black, R, [-0.4, 0.4], [0.17, 0.262], ro, 14);
  for (const s of [-1, 1]) {
    // 頭燈埋在前輪拱斜面上
    k.patch('trim', MAT.black, T, [0.815, 0.925], [s * 0.395, s * 0.262], up, 7);
    k.patch('lights', MAT.lens, T, [0.835, 0.915], [s * 0.385, s * 0.328], up, 6, 2.2); k.patch('lights', MAT.lens, T, [0.828, 0.905], [s * 0.318, s * 0.272], up, 6, 2.2);
    // 前輪拱上的散熱百葉、側面進氣口
    for (let i = 0; i < 4; i++) k.patch('trim', MAT.black, T, [0.655 - i * 0.034, 0.675 - i * 0.034], [s * 0.4, s * 0.31], [0, 1, 0], 14, 1.3, 10);
    k.patch('trim', MAT.black, k.atY('body', s > 0 ? 'left' : 'right'), [-0.3, -0.12], [0.13, 0.235], [0, 0, s], 5);
    k.patch('trim', MAT.black, T, [-0.26, -0.12], [s * 0.36, s * 0.29], [0, 1, 0], 5, 1.3, 14);
    for (const z of [0.335, 0.25]) { const c = R(s * z, 0.216); k.lamp(MAT.red, [c[0] - 0.006, c[1], c[2]], 0.03, -1, MAT.gun); }
    k.pipe([-0.2, 0.082, s * 0.43], 0.017, 0.06, s * 0.9);
    // 尾翼支柱與垂直端板
    k.plate(MAT.black, 'side', [[-0.07, 0], [0.05, 0], [0.035, 0.19], [-0.04, 0.202]], 0.01, [X, 0.262, s * 0.15 - 0.005], 0);
    k.plate(MAT.black, 'side', [[-0.115, -0.15], [0.13, -0.12], [0.125, 0.01], [0.09, 0.03], [-0.115, 0.052]], 0.008, [X, Y, s * SPAN - 0.004]);
    // 前鰭
    const p = k.atY('body', s > 0 ? 'left' : 'right')(0.92, 0.14); k.box(MAT.black, [0.1, 0.006, 0.05], [p[0], p[1], p[2] + s * 0.004], 0.002, [0, s * 0.45, 0.12]);
  }
  for (const z of [-0.24, -0.12, 0, 0.12, 0.24]) k.box(MAT.black, [0.14, 0.075, 0.006], [-0.93, 0.098, z], 0.002); // 分流板
  const chin: [number, number][] = [], w0 = 0.44;
  for (let i = 0; i <= 24; i++) { const z = lerp(-w0, w0, i / 24); chin.push([1.02 - 0.13 * (z / w0) ** 2 - 0.04 * Math.abs(z / w0) ** 10, z]); }
  k.plate(MAT.black, 'plan', [...chin, [0.7, w0], [0.7, -w0]], 0.01, [0, 0.055, 0], 0.003);
  k.floor('body', h.low);
  k.box(MAT.black, [0.78, 0.02, 0.04], [0.02, 0.058, 0.412], 0.004); k.box(MAT.black, [0.78, 0.02, 0.04], [0.02, 0.058, -0.412], 0.004);
  // 車頂進氣口、後照鏡、天線
  k.box(MAT.black, [0.012, 0.034, 0.1], [0.035, 0.49, 0], 0.01); k.add('trim', MAT.black, new THREE.CylinderGeometry(0.002, 0.003, 0.09, 6).rotateZ(0.35).translate(-0.12, 0.52, 0.05));
  k.mirror(0.34, 0.375, 0.4, [0.028, 0.018, 0.03]);
  k.wheels(W, 'lock', 0.062);

  for (const s of ['body-left', 'body-right']) k.line(s, [[0.28, 0.985], [0.27, 0.12], [-0.06, 0.12], [-0.1, 0.985]]);
  k.line('body-top', [[0.44, -0.42], [0.44, 0.42]]); k.line('body-top', [[-0.3, -0.42], [-0.3, 0.42]]);
  k.line('cabin-top', [[-0.12, -0.25], [-0.12, 0.25]]);
  return k.finish();
}
