import { moddable, popups } from './split';
import { Kit, MAT, archCuts, curve, hull, lerp, smooth, type Face, type V3, type Wheels } from './kit';

/** SORANO KAGAMI：中置引擎。車頭極低、座艙往前推、尾巴拉長，整排貫穿尾燈 */
export function buildKagami() {
  const k = new Kit(), W: Wheels = { xf: 0.565, xr: -0.575, y: 0.14, r: 0.14, arch: 0.16, z: 0.352 }, LZ = 0.42, SILL = 0.078;
  const topLine = curve([[-1, 0.392], [-0.95, 0.41], [-0.8, 0.418], [-0.5, 0.412], [-0.1, 0.392], [0.25, 0.366], [0.5, 0.334], [0.75, 0.285], [0.92, 0.24], [1, 0.206]]);
  const planW = curve([[-1, 0.372], [-0.9, 0.392], [-0.6, 0.408], [-0.2, 0.402], [0.2, 0.396], [0.55, 0.398], [0.8, 0.382], [0.93, 0.352], [1, 0.318]]);
  const side = (x: number, y: number) => planW(x) * (1 - 0.05 * smooth(0.18, 0.07, y) - 0.05 * smooth(0.27, 0.42, y));
  const h = hull({
    wheels: W, lz: LZ, sill: SILL, low: (x) => SILL + 0.04 * smooth(-0.82, -1, x), archLine: 0.312, side,
    top: (x, zn) => topLine(x) - 0.018 * zn * zn + 0.014 * smooth(0.5, 0.78, Math.abs(zn)) * smooth(0.2, 0.45, x) * smooth(0.88, 0.7, x) - 0.012 * smooth(0.85, 1, Math.abs(zn)),
    bend: (x, y, zn) => smooth(-0.85, -1, x) * (0.035 * zn * zn + 0.04 * smooth(0.2, 0.08, y)) - smooth(0.78, 1, x) * (0.12 * zn * zn + 0.05 * smooth(0.17, 0.08, y)),
  });
  const DX: [number, number] = [-0.972, -0.83], DZ = 0.31;
  k.shell('body', { lx: 1, hy: 0.15, lz: LZ, r: 0.036, nx: 110, ny: 34, nz: 40, xs: [...archCuts(W), ...DX], zs: [-DZ, DZ], flat: true, map: h.map, h: h.h });
  const CX = 0.6, CZ = 0.33;
  k.shell('cabin', {
    lx: CX, hy: 0.14, lz: CZ, r: 0.07, ry: 0.05, nx: 44, nz: 26,
    map(cx, y, cz) {
      const u = cx / CX, v = cz / CZ; y = Math.max(0, y);
      const x = lerp(lerp(-0.72, -0.24, Math.pow(y, 0.9)), lerp(0.53, 0.14, Math.pow(y, 0.92)), (u + 1) / 2) - 0.075 * v * v * smooth(0, 1, u) + 0.03 * v * v * smooth(0, -1, u);
      return [x, lerp(0.35, 0.538 - 0.02 * (u - 0.15) ** 2 - 0.02 * v * v, y), v * lerp(0.352, 0.248, Math.pow(y, 1.2)) * lerp(0.86, 1, smooth(-1.05, -0.1, u))];
    },
  });
  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.patch('glass', MAT.glass, cab('front'), [-0.95, 0.95], [0.18, 0.95], [1, 0.6, 0], 12, 1.2, 40);
  k.patch('glass', MAT.glass, cab('rear'), [-0.8, 0.8], [0.42, 0.93], [-1, 0.6, 0], 12, 1.2, 36);
  for (const f of ['left', 'right'] as Face[]) k.patch('glass', MAT.glass, cab(f), [-0.44, 0.93], [0.3, 0.9], [0, 0.3, f === 'left' ? 1 : -1], 9, 1.2, 36);
  k.patch('trim', MAT.black, k.at('cabin', 'top'), [-0.4, 0.36], [-0.235, 0.235], [0, 1, 0], 7, 1, 30); // 黑色車頂

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), T = k.at('body', 'top'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  k.patch('trim', MAT.black, F, [-0.23, 0.23], [0.09, 0.128], fo, 12);
  // 車尾：左右貫穿的一整片尾燈
  k.patch('trim', MAT.black, R, [-0.385, 0.385], [0.262, 0.366], ro, 14); k.patch('lights', MAT.red, R, [-0.372, 0.372], [0.276, 0.352], ro, 14, 2.2, 40); k.patch('trim', MAT.black, R, [-0.37, 0.37], [0.308, 0.316], ro, 20, 3, 30);
  k.patch('trim', MAT.gun, R, [-0.1, 0.1], [0.186, 0.24], ro, 14);
  for (const s of [-1, 1]) {
    const S = k.atY('body', s > 0 ? 'left' : 'right'), o: V3 = [0, 0, s];
    k.patch('lights', MAT.amber, F, [s * 0.375, s * 0.285], [0.142, 0.176], fo, 8, 1.6); k.patch('lights', MAT.lens, F, [s * 0.27, s * 0.225], [0.142, 0.176], fo, 8, 1.6);
    k.patch('trim', MAT.black, S, [-0.35, -0.2], [0.17, 0.318], o, 4.5, 1.3); // 門後進氣口
    k.patch('trim', MAT.black, S, [-0.36, 0.36], [0.086, 0.104], o, 16, 1.4, 20);
    k.patch('trim', MAT.black, T, [0.3, 0.36], [s * 0.2, s * 0.05], [0, 1, 0], 9, 1.2, 16);
    k.pipe([-0.985, 0.115, s * 0.22], 0.021, 0.07); k.pipe([-0.985, 0.115, s * 0.168], 0.021, 0.07);
  }
  k.mirror(0.3, 0.41, 0.4, [0.03, 0.022, 0.032]);
  const chin: [number, number][] = []; for (let i = 0; i <= 24; i++) { const z = lerp(-0.36, 0.36, i / 24), q = Math.abs(z / 0.36); chin.push([0.985 - 0.09 * q * q - 0.04 * q ** 10, z]); }
  k.as('under', () => k.floor('body', h.low)); k.as('front', () => k.plate(MAT.black, 'plan', [...chin, [0.76, 0.36], [0.76, -0.36]], 0.014, [0, 0.084, 0], 0.004)); k.as('rear', () => k.box(MAT.black, [0.09, 0.03, 0.6], [-0.95, 0.096, 0], 0.01));
  for (const s of ['body-left', 'body-right']) k.line(s, [[0.33, 0.98], [0.34, 0.5], [0.28, 0.1], [-0.12, 0.1], [-0.17, 0.5], [-0.15, 0.98]]);
  k.line('body-top', [[0.52, -0.36], [0.55, -0.3], [0.9, -0.24], [0.92, 0], [0.9, 0.24], [0.55, 0.3], [0.52, 0.36]]); k.line('body-top', [[-0.76, -0.4], [-0.76, 0.4]]);
  for (const s of [-1, 1]) k.line('body-top', [[0.68, s * 0.2], [0.8, s * 0.2], [0.8, s * 0.33], [0.68, s * 0.33]], 0.0053, true);
  const model = moddable(k, W, { sill: SILL, half: 0.4, rim: 'seven', tyre: 0.05, deck: [...DX, DZ, -0.9], wing: 'kagamiw' }); popups(model, { x: 0.685, z: 0.265, half: 0.06, len: 0.11 }); return model;
}
