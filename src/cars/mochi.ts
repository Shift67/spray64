import { moddable } from './split';
import { Kit, MAT, archCuts, bell, curve, hull, lerp, smooth, type Face, type V3, type Wheels } from './kit';

/** KUROSE MOCHI：方正短小的三門掀背，車身直接鼓出來的方形輪拱、車頂鴨尾 */
export function buildMochi() {
  const k = new Kit(), W: Wheels = { xf: 0.61, xr: -0.625, y: 0.152, r: 0.152, arch: 0.174, z: 0.392 }, LZ = 0.43, SILL = 0.095;
  const topLine = curve([[-1, 0.452], [-0.95, 0.47], [-0.7, 0.474], [-0.2, 0.468], [0.2, 0.456], [0.42, 0.44], [0.65, 0.412], [0.86, 0.376], [0.96, 0.348], [1, 0.322]]);
  const planW = curve([[-1, 0.388], [-0.9, 0.402], [-0.6, 0.408], [-0.2, 0.407], [0.2, 0.406], [0.6, 0.406], [0.86, 0.396], [1, 0.374]]);
  /** 輪拱外圍鼓出來的方形肩膀 */
  const blister = (x: number, y: number) => {
    let b = 0;
    for (const cx of [W.xf, W.xr]) { const d = (Math.abs(x - cx) ** 3.2 + Math.abs(Math.max(0, y - W.y) * 1.02) ** 3.2) ** (1 / 3.2); b = Math.max(b, smooth(0.268, 0.214, d)); }
    return b * smooth(0.43, 0.375, y);
  };
  const side = (x: number, y: number) => planW(x) * (1 - 0.03 * smooth(0.2, 0.09, y) - 0.05 * smooth(0.36, 0.48, y) + 0.008 * bell(y - 0.372, 0.012)) + 0.03 * blister(x, y);
  const h = hull({
    wheels: W, lz: LZ, sill: SILL, low: (x) => SILL - 0.01 * smooth(0.8, 0.92, x) + 0.03 * smooth(-0.86, -1, x), archLine: 0.334, side,
    top: (x, zn) => topLine(x) - 0.014 * zn * zn + 0.008 * smooth(0.66, 0.6, Math.abs(zn)) * smooth(0.4, 0.5, x) * smooth(0.98, 0.9, x),
    bend: (x, y, zn) => smooth(-0.8, -1, x) * (0.04 * zn * zn + 0.03 * smooth(0.3, 0.44, y) + 0.028 * smooth(0.18, 0.09, y) + 0.012 * smooth(0.275, 0.285, y))
      - smooth(0.78, 1, x) * (0.075 * zn * zn + 0.03 * smooth(0.27, 0.35, y) + 0.014 * smooth(0.225, 0.236, y) + 0.014 * smooth(0.15, 0.1, y)),
  });
  k.shell('body', { lx: 1, hy: 0.18, lz: LZ, r: 0.05, nx: 132, ny: 44, nz: 40, xs: archCuts(W), flat: true, map: h.map, h: h.h });

  const CX = 0.68, CZ = 0.37;
  k.shell('cabin', {
    lx: CX, hy: 0.17, lz: CZ, r: 0.07, ry: 0.05, nx: 34, nz: 22,
    map(cx, h, cz) {
      const u = cx / CX, v = cz / CZ; h = Math.max(0, h);
      let x = lerp(lerp(-0.968, -0.815, Math.pow(h, 1.25)), lerp(0.455, 0.075, Math.pow(h, 0.96)), (u + 1) / 2);
      x += 0.03 * v * v * smooth(0, -1, u) - 0.05 * v * v * smooth(0, 1, u);
      return [x, lerp(0.41, 0.705 - 0.014 * (u + 0.05) ** 2 - 0.018 * v * v, h), v * lerp(0.378, 0.302, Math.pow(h, 1.15)) * lerp(0.95, 1, smooth(-1.1, -0.4, u))];
    },
  });

  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.patch('glass', MAT.glass, cab('front'), [-0.89, 0.89], [0.2, 0.9], [1, 0.5, 0], 18, 1.2, 40);
  k.patch('glass', MAT.glass, cab('rear'), [-0.8, 0.8], [0.27, 0.86], [-1, 0.5, 0], 18);
  for (const f of ['left', 'right'] as Face[]) {
    const o: V3 = [0, 0.2, f === 'left' ? 1 : -1];
    k.win(cab(f), [[-0.13, 0.25], [0.88, 0.25], [0.85, 0.86], [-0.13, 0.86]], o, 0.02, 16); k.win(cab(f), [[-0.82, 0.27], [-0.19, 0.25], [-0.19, 0.86], [-0.76, 0.84]], o, 0.02, 16);
  }

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  // 車頭：一整條黑水箱罩夾著方燈，燈旁一顆小霧燈；下面是黑保桿氣壩
  k.patch('trim', MAT.black, F, [-0.375, 0.375], [0.238, 0.312], fo, 16);
  k.patch('trim', MAT.black, F, [-0.25, 0.25], [0.118, 0.178], fo, 9);
  for (const s of [-1, 1]) {
    k.patch('lights', MAT.lens, F, [s * 0.366, s * 0.225], [0.245, 0.306], fo, 18, 2.2);
    k.patch('lights', MAT.amber, F, [s * 0.385, s * 0.3], [0.196, 0.218], fo, 10, 1.4);
    const c = F(s * 0.31, 0.148); k.lamp(MAT.lens, [c[0] - 0.004, c[1], c[2]], 0.03, 1, MAT.black);
  }
  for (const y of [0.262, 0.288]) k.patch('trim', MAT.gun, F, [-0.215, 0.215], [y - 0.004, y + 0.004], fo, 16, 2, 10);
  // 車尾：直立尾燈、牌照凹槽、黑下擾流
  k.patch('trim', MAT.black, R, [-0.15, 0.15], [0.3, 0.37], ro, 12);
  k.patch('trim', MAT.black, R, [-0.3, 0.3], [0.115, 0.168], ro, 10);
  for (const s of [-1, 1]) {
    k.patch('trim', MAT.black, R, [s * 0.392, s * 0.268], [0.29, 0.405], ro, 12);
    k.patch('lights', MAT.red, R, [s * 0.385, s * 0.276], [0.346, 0.398], ro, 10, 2.2);
    k.patch('lights', MAT.amber, R, [s * 0.385, s * 0.335], [0.297, 0.339], ro, 10, 2.2);
    k.patch('lights', MAT.lens, R, [s * 0.327, s * 0.276], [0.297, 0.339], ro, 10, 2.2);
  }
  k.pipe([-0.965, 0.118, 0.22], 0.027);
  // 前下巴
  const lip: [number, number][] = [], w0 = 0.405;
  for (let i = 0; i <= 20; i++) { const z = lerp(-w0, w0, i / 20); lip.push([1.004 - 0.085 * (z / w0) ** 2 - 0.05 * Math.abs(z / w0) ** 10, z]); }
  k.as('front', () => k.plate(MAT.black, 'plan', [...lip, [0.8, w0], [0.8, -w0]], 0.014, [0, 0.084, 0], 0.003));
  k.as('under', () => k.floor('body', h.low));
  k.mirror(0.34, 0.498, 0.432, [0.036, 0.025, 0.036]);
  for (const s of [-1, 1]) {
    k.as('skirt', () => k.box(MAT.black, [0.84, 0.024, 0.04], [-0.008, 0.09, s * 0.398], 0.004));
    // 車側防撞條與門把
    k.patch('trim', MAT.black, k.atY('body', s > 0 ? 'left' : 'right'), [-0.33, 0.33], [0.258, 0.276], [0, 0, s], 18, 1.6, 20);
    k.patch('trim', MAT.black, k.atY('body', s > 0 ? 'left' : 'right'), [-0.25, -0.15], [0.392, 0.41], [0, 0, s], 8, 1.4, 10);
  }

  for (const s of ['body-left', 'body-right']) k.line(s, [[0.33, 0.99], [0.345, 0.5], [0.33, 0.1], [-0.25, 0.1], [-0.31, 0.3], [-0.315, 0.99]]);
  k.line('body-top', [[0.44, -0.355], [0.7, -0.335], [0.9, -0.3], [0.93, -0.27], [0.935, 0], [0.93, 0.27], [0.9, 0.3], [0.7, 0.335], [0.44, 0.355]]);
  k.line('body-rear', [[-0.35, 0.99], [-0.35, 0.56], [0.35, 0.56], [0.35, 0.99]]);
  // 引擎蓋上兩道進氣孔
  for (const s of [-1, 1]) k.patch('trim', MAT.black, k.at('body', 'top'), [0.6, 0.72], [s * 0.1, s * 0.22], [0, 1, 0], 8, 1.2, 12);
  return moddable(k, W, { sill: SILL, half: 0.405, rim: 'eight', tyre: 0.058, deck: [-0.84, -0.69, 0.265, -0.765], wing: 'mochiw' });
}
