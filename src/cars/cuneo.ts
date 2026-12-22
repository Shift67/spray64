import { moddable, popups } from './split';
import { Kit, MAT, archCuts, curve, hull, lerp, smooth, type Face, type V3, type Wheels } from './kit';

/** TORELLI CUNEO：一刀切出來的楔形。車頭到車頂幾乎一直線，後輪拱是斜切的梯形，乾乾淨淨沒有尾翼 */
export function buildCuneo() {
  const k = new Kit(), W: Wheels = { xf: 0.525, xr: -0.625, y: 0.139, r: 0.139, arch: 0.158, z: 0.372 }, LZ = 0.45, SILL = 0.074;
  const topLine = curve([[-1, 0.365], [-0.98, 0.378], [-0.7, 0.402], [-0.4, 0.404], [-0.1, 0.388], [0.2, 0.366], [0.5, 0.328], [0.8, 0.256], [0.95, 0.206], [1, 0.18]]);
  const planW = curve([[-1, 0.395], [-0.9, 0.42], [-0.62, 0.44], [-0.3, 0.432], [0.1, 0.415], [0.5, 0.41], [0.8, 0.392], [0.95, 0.37], [1, 0.35]]);
  const side = (x: number, y: number) => planW(x) * (1 - 0.075 * smooth(0.22, 0.07, y) - 0.11 * smooth(0.26, 0.42, y));
  const h = hull({
    wheels: W, lz: LZ, sill: SILL, low: (x) => SILL + 0.06 * smooth(-0.82, -1, x), archLine: 0.306, side,
    // 前輪拱上緣是平的；後輪拱前低後高，斜斜切一刀
    arch: (front, d) => (front ? Math.min(0.99, (1 - Math.abs(d)) * 3.4) : Math.min(1.05 - 0.09 * (d + 1), (1 - Math.abs(d)) * 3)),
    top: (x, zn) => topLine(x) - 0.01 * zn * zn - 0.02 * smooth(0.8, 1, Math.abs(zn)), bend: (x, y, zn) => smooth(-0.9, -1, x) * (0.02 * zn * zn + 0.09 * smooth(0.27, 0.1, y)) - smooth(0.86, 1, x) * (0.05 * zn * zn + 0.05 * smooth(0.15, 0.08, y)),
  });
  const DX: [number, number] = [-0.975, -0.83], DZ = 0.29;
  k.shell('body', { lx: 1, hy: 0.14, lz: LZ, r: 0.026, nx: 110, ny: 34, nz: 40, xs: [...archCuts(W), ...DX], zs: [-DZ, DZ], flat: true, map: h.map, h: h.h });
  const CX = 0.6, CZ = 0.32;
  k.shell('cabin', {
    lx: CX, hy: 0.14, lz: CZ, r: 0.034, ry: 0.024, nx: 44, nz: 26,
    map(cx, y, cz) {
      const u = cx / CX, v = cz / CZ; y = Math.max(0, y);
      const x = lerp(lerp(-0.82, -0.3, y), lerp(0.44, -0.02, y), (u + 1) / 2) - 0.03 * v * v * smooth(0, 1, u);
      return [x, lerp(0.33, 0.508 - 0.014 * (u - 0.4) ** 2 - 0.008 * v * v, y), v * lerp(0.37, 0.215, Math.pow(y, 1.05)) * lerp(0.9, 1, smooth(-1.05, -0.1, u))];
    },
  });
  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.patch('glass', MAT.glass, cab('front'), [-0.94, 0.94], [0.2, 0.95], [1, 0.6, 0], 20, 1.2, 40);
  k.patch('trim', MAT.black, cab('rear'), [-0.5, 0.5], [0.66, 0.92], [-1, 0.6, 0], 20, 1.2, 30);
  for (const f of ['left', 'right'] as Face[]) { const o: V3 = [0, 0.4, f === 'left' ? 1 : -1]; k.patch('glass', MAT.glass, cab(f), [-0.08, 0.95], [0.3, 0.9], o, 20, 1.2, 36); k.patch('trim', MAT.black, cab(f), [-0.52, -0.16], [0.46, 0.86], o, 5, 1.2, 24); }

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), T = k.at('body', 'top'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0], up: V3 = [0, 1, 0];
  k.patch('trim', MAT.black, F, [-0.3, 0.3], [0.09, 0.126], fo, 16);
  k.patch('trim', MAT.black, R, [-0.37, 0.37], [0.24, 0.344], ro, 18); k.patch('trim', MAT.gun, R, [-0.085, 0.085], [0.262, 0.322], ro, 14, 2);
  for (let i = 0; i < 5; i++) k.patch('trim', MAT.black, T, [-0.86 + i * 0.045, -0.838 + i * 0.045], [-0.16, 0.16], up, 18, 1.2, 14); // 引擎蓋百葉
  for (const s of [-1, 1]) {
    const S = k.atY('body', s > 0 ? 'left' : 'right');
    k.patch('lights', MAT.amber, F, [s * 0.33, s * 0.23], [0.136, 0.162], fo, 14, 1.6); k.patch('lights', MAT.lens, F, [s * 0.215, s * 0.12], [0.136, 0.162], fo, 14, 1.6);
    for (const [z, m] of [[0.33, MAT.amber], [0.255, MAT.red], [0.18, MAT.red]] as const) k.patch('lights', m, R, [s * (z + 0.032), s * (z - 0.032)], [0.262, 0.322], ro, 16, 2.4); // 左右各三塊
    k.patch('trim', MAT.black, (a, b) => S(a, 0.268 - (0.012 + 0.075 * smooth(-0.02, -0.4, a)) * (1 - b)), [-0.4, 0.02], [0, 1], [0, 0, s], 14, 1.3, 30); // 門上往後變寬的導風口
    for (const z of [0.1, 0.05]) k.pipe([-0.965, 0.13, s * z], 0.018, 0.07);
  }
  k.as('under', () => k.floor('body', h.low));
  k.mirror(0.24, 0.392, 0.4, [0.026, 0.018, 0.028]);
  k.as('front', () => k.box(MAT.black, [0.07, 0.016, 0.62], [0.925, 0.078, 0], 0.006)); k.as('rear', () => k.box(MAT.black, [0.08, 0.03, 0.56], [-0.9, 0.12, 0], 0.006));
  for (const s of ['body-left', 'body-right']) k.line(s, [[0.29, 0.98], [0.27, 0.14], [-0.2, 0.14], [-0.27, 0.6], [-0.2, 0.98]]);
  k.line('body-top', [[0.46, -0.36], [0.92, -0.32], [0.92, 0.32], [0.46, 0.36]]); k.line('body-top', [[-0.3, -0.3], [-0.6, -0.3], [-0.6, 0.3], [-0.3, 0.3]]);
  for (const s of [-1, 1]) k.line('body-top', [[0.62, s * 0.17], [0.745, s * 0.17], [0.745, s * 0.325], [0.62, s * 0.325]], 0.0053, true);
  const model = moddable(k, W, { sill: SILL, half: 0.42, rim: 'tri', tyre: 0.058, deck: [...DX, DZ, -0.9] }); popups(model, { x: 0.625, z: 0.248, half: 0.07, len: 0.115 }); return model;
}
