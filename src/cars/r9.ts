import { moddable } from './split';
import { Kit, MAT, archCuts, bell, curve, flares, hull, lerp, smooth, type Face, type V3, type Wheels } from './kit';

/** KUROSE R9：長車頭短車尾的雙門跑車，鎖螺絲的寬體輪拱、四顆圓尾燈、大尾翼 */
export function buildR9() {
  const k = new Kit(), W: Wheels = { xf: 0.6, xr: -0.575, y: 0.148, r: 0.148, arch: 0.17, z: 0.418 }, LX = 1, LZ = 0.44;
  const topLine = curve([[-1, 0.372], [-0.95, 0.392], [-0.8, 0.396], [-0.4, 0.392], [0.1, 0.386], [0.3, 0.38], [0.62, 0.352], [0.86, 0.322], [1, 0.278]]);
  const planW = curve([[-1, 0.4], [-0.85, 0.425], [-0.58, 0.437], [-0.2, 0.43], [0.2, 0.428], [0.6, 0.434], [0.85, 0.418], [1, 0.39]]);
  /** 車側半寬：腰線一道折、下擺內收 */
  const side = (x: number, y: number) => planW(x) * (1 - 0.035 * smooth(0.24, 0.08, y) - 0.045 * smooth(0.285, 0.4, y) + 0.011 * bell(y - 0.285, 0.016));
  const h = hull({
    wheels: W, lz: LZ, sill: 0.085, low: (x) => 0.085 - 0.012 * smooth(0.8, 0.9, x) + 0.05 * smooth(-0.82, -1, x), archLine: 0.323, side,
    top(x, zn) {
      const az = Math.abs(zn), crown = 0.026 * (bell(x - W.xf, 0.2) + 0.7 * bell(x - W.xr, 0.2)) * smooth(0.45, 0.85, az);
      const bulge = 0.014 * smooth(0.58, 0.28, az) * smooth(0.2, 0.55, x) * smooth(0.98, 0.7, x); // 引擎蓋中央微微隆起的力線
      return topLine(x) + crown + bulge - 0.014 * zn * zn;
    },
    bend: (x, y, zn) => smooth(-0.75, -1, x) * (0.045 * zn * zn + 0.05 * smooth(0.22, 0.09, y) - 0.012 * smooth(0.33, 0.39, y))
      - smooth(0.72, 1, x) * (0.075 * zn * zn + 0.028 * smooth(0.19, 0.3, y) + 0.016 * smooth(0.17, 0.15, y)),
  });
  k.shell('body', { lx: LX, hy: 0.15, lz: LZ, r: 0.05, nx: 72, nz: 46, xs: archCuts(W), flat: true, map: h.map, h: h.h });

  // 座艙：偏後、低車頂
  const CX = 0.56, CZ = 0.36;
  k.shell('cabin', {
    lx: CX, hy: 0.15, lz: CZ, r: 0.06, ry: 0.05, nx: 28, nz: 20,
    map(cx, h, cz) {
      const u = cx / CX, v = cz / CZ; h = Math.max(0, h);
      let x = lerp(lerp(-0.87, -0.545, Math.pow(h, 0.95)), lerp(0.23, -0.12, h), (u + 1) / 2);
      x += 0.03 * v * v * smooth(0, -1, u) - 0.05 * v * v * smooth(0, 1, u); // 擋風玻璃弧度
      return [x, lerp(0.33, 0.578 - 0.016 * (u - 0.1) ** 2 - 0.016 * v * v, h), v * lerp(0.392, 0.292, Math.pow(h, 1.1)) * lerp(0.9, 1, smooth(-1.1, -0.2, u))];
    },
  });
  flares(k, W, side, 0.0855);

  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.patch('glass', MAT.glass, cab('front'), [-0.88, 0.88], [0.3, 0.9], [1, 0.5, 0], 18);
  k.patch('glass', MAT.glass, cab('rear'), [-0.78, 0.78], [0.36, 0.88], [-1, 0.5, 0], 16);
  for (const f of ['left', 'right'] as Face[]) {
    const o: V3 = [0, 0.2, f === 'left' ? 1 : -1];
    // 前窗往後收、後面一小片三角窗，照著車頂線
    k.win(cab(f), [[-0.2, 0.33], [0.87, 0.33], [0.84, 0.85], [-0.2, 0.86]], o, 0.02, 14); k.win(cab(f), [[-0.72, 0.36], [-0.27, 0.34], [-0.27, 0.85], [-0.56, 0.78]], o, 0.02, 14);
  }

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  // 車頭：方正頭燈、細長上氣壩、大下氣壩
  k.patch('trim', MAT.black, F, [-0.385, 0.385], [0.187, 0.249], fo, 14);
  k.patch('trim', MAT.black, F, [-0.23, 0.23], [0.09, 0.155], fo, 9);
  for (const s of [-1, 1]) {
    k.patch('trim', MAT.black, F, [s * 0.27, s * 0.375], [0.095, 0.15], fo, 7);
    for (const [a, b] of [[0.375, 0.29], [0.28, 0.2]]) k.patch('lights', MAT.lens, F, [s * a, s * b], [0.194, 0.242], fo, 16, 2.2);
  }
  // 車尾：黑色燈板 + 四顆圓尾燈、下擾流
  k.patch('trim', MAT.black, R, [-0.37, 0.37], [0.232, 0.328], ro, 12);
  k.patch('trim', MAT.black, R, [-0.3, 0.3], [0.14, 0.185], ro, 10);
  for (const s of [-1, 1]) for (const z of [0.31, 0.215]) {
    const c = R(s * z, 0.28);
    k.lamp(MAT.red, [c[0] - 0.008, c[1], c[2]], 0.037, -1);
    k.lamp(MAT.lens, [c[0] - 0.02, c[1], c[2]], 0.012, -1, MAT.red, 0.006);
  }
  k.pipe([-0.945, 0.112, -0.24], 0.032);

  // 深前下巴（分隔板），跟著車頭俯視弧線
  const chin: [number, number][] = [], w0 = 0.425;
  for (let i = 0; i <= 24; i++) { const z = lerp(-w0, w0, i / 24); chin.push([1.022 - 0.085 * (z / w0) ** 2 - 0.05 * Math.abs(z / w0) ** 10, z]); }
  k.as('front', () => k.plate(MAT.black, 'plan', [...chin, [0.78, w0], [0.78, -w0]], 0.012, [0, 0.066, 0], 0.003));
  k.as('under', () => k.floor('body', h.low));
  k.mirror(0.15, 0.425, 0.425, [0.034, 0.023, 0.038]);
  for (const s of [-1, 1]) {
    k.as('skirt', () => k.box(MAT.black, [0.8, 0.02, 0.05], [0.012, 0.08, s * 0.417], 0.002));
  }

  for (const s of ['body-left', 'body-right']) {
    k.line(s, [[0.215, 0.985], [0.225, 0.5], [0.2, 0.1], [-0.29, 0.1], [-0.33, 0.3], [-0.34, 0.985]]);
    k.line(s, [[-0.29, 0.74], [-0.19, 0.745]], 0.0097);
  }
  // 引擎蓋、行李廂蓋
  k.line('body-top', [[0.22, -0.36], [0.6, -0.335], [0.9, -0.3], [0.925, -0.27], [0.93, 0], [0.925, 0.27], [0.9, 0.3], [0.6, 0.335], [0.22, 0.36]]);
  // 引擎蓋散熱孔
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.patch('trim', MAT.black, k.at('body', 'top'), [0.5 + i * 0.034, 0.522 + i * 0.034], [s * 0.1, s * 0.23], [0, 1, 0], 14, 1.2, 10);
  for (const s of [-1, 1]) k.line('body-top', [[-0.8, s * 0.34], [-0.97, s * 0.33]]);
  return moddable(k, W, { sill: 0.085, half: 0.43, rim: 'seven', tyre: 0.06, deck: [-0.975, -0.81, 0.3, -0.9], wing: 'r9w' });
}
