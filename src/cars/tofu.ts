import { moddable } from './split';
import { Kit, MAT, archCuts, bell, curve, hull, lerp, roundRect, smooth, type Face, type V3, type Wheels } from './kit';

/** KUROSE TOFU：一塊方方正正的小貨車，圓頭燈、鍍鉻保桿、車側整片都能噴 */
export function buildTofu() {
  const k = new Kit(), W: Wheels = { xf: 0.585, xr: -0.575, y: 0.142, r: 0.142, arch: 0.164, z: 0.36 }, LZ = 0.42, SILL = 0.105;
  const topLine = curve([[-1, 0.935], [-0.93, 0.955], [-0.5, 0.966], [0.1, 0.966], [0.5, 0.955], [0.8, 0.936], [1, 0.905]]);
  const planW = curve([[-1, 0.398], [-0.9, 0.41], [-0.4, 0.414], [0.5, 0.413], [0.85, 0.402], [1, 0.38]]);
  const side = (x: number, y: number) => planW(x) * (1 - 0.035 * smooth(0.26, 0.1, y) - 0.085 * smooth(0.5, 0.98, y) + 0.012 * bell(y - 0.485, 0.012)) + 0.01 * smooth(0.235, 0.205, Math.min(Math.hypot(x - W.xf, y - W.y), Math.hypot(x - W.xr, y - W.y)));
  /** 擋風玻璃往後倒多少 */
  const rake = (y: number) => 0.245 * Math.pow(smooth(0.42, 1.04, y) * 0.5 + 0.5 * Math.max(0, Math.min(1, (y - 0.5) / 0.44)), 1.05);
  const h = hull({
    wheels: W, lz: LZ, sill: SILL, low: (x) => SILL + 0.03 * smooth(-0.86, -1, x), archLine: 0.332, side,
    top: (x, zn) => topLine(x) - 0.026 * zn * zn,
    bend: (x, y, zn) => smooth(-0.85, -1, x) * (0.022 * zn * zn + 0.03 * smooth(0.5, 0.98, y) + 0.02 * smooth(0.24, 0.12, y))
      - rake(y) * smooth(0.05, 1, x) - smooth(0.72, 1, x) * (0.07 * zn * zn + 0.02 * smooth(0.36, 0.5, y) + 0.022 * smooth(0.22, 0.1, y)),
  });
  k.shell('body', { lx: 1, hy: 0.43, lz: LZ, r: 0.075, nx: 78, ny: 46, nz: 36, xs: archCuts(W), flat: true, map: h.map, h: h.h });

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  k.patch('glass', MAT.glass, F, [-0.352, 0.352], [0.525, 0.885], [1, 0.5, 0], 9, 1.3, 48);
  // 車頭：圓燈、細長水箱罩、鍍鉻保桿
  k.patch('trim', MAT.black, F, [-0.215, 0.215], [0.335, 0.4], fo, 12);
  for (const y of [0.351, 0.368, 0.385]) k.patch('trim', MAT.steel, F, [-0.2, 0.2], [y - 0.0035, y + 0.0035], fo, 16, 2, 10);
  for (const s of [-1, 1]) {
    const c = F(s * 0.285, 0.368), a = F(s * 0.3, 0.283);
    k.lamp(MAT.lens, [c[0] - 0.012, c[1], c[2]], 0.052, 1, MAT.steel, 0.03);
    k.lamp(MAT.amber, [a[0] - 0.006, a[1], a[2]], 0.021, 1, MAT.steel, 0.016);
  }
  const bumper = (dir: 1 | -1, y: number) => { const pts: V3[] = []; for (let i = 0; i <= 12; i++) { const z = lerp(-0.4, 0.4, i / 12), p = (dir > 0 ? F : R)(Math.max(-0.36, Math.min(0.36, z)), y); pts.push([p[0] + dir * (0.022 - 0.05 * smooth(0.3, 0.4, Math.abs(z))), y, z]); } k.tube(MAT.steel, pts, 0.026); };
  k.as('front', () => bumper(1, 0.196)); k.as('rear', () => bumper(-1, 0.196));
  // 車尾：兩片玻璃、直立尾燈、牌照
  for (const s of [-1, 1]) {
    k.patch('glass', MAT.glass, R, [s * 0.315, s * 0.028], [0.56, 0.86], [-1, 0.3, 0], 9);
    k.patch('trim', MAT.black, R, [s * 0.388, s * 0.33], [0.3, 0.468], ro, 10);
    k.patch('lights', MAT.red, R, [s * 0.383, s * 0.335], [0.372, 0.462], ro, 9, 2.2);
    k.patch('lights', MAT.amber, R, [s * 0.383, s * 0.335], [0.306, 0.364], ro, 9, 2.2);
  }
  k.patch('trim', MAT.black, R, [-0.12, 0.12], [0.295, 0.365], ro, 12);
  k.patch('trim', MAT.steel, R, [0.035, 0.065], [0.44, 0.5], ro, 6, 2.4, 10);
  k.pipe([-0.95, 0.11, 0.25], 0.02);
  k.as('under', () => k.floor('body', h.low));

  for (const f of ['left', 'right'] as Face[]) {
    const s = f === 'left' ? 1 : -1, o: V3 = [0, 0, s], S = k.atY('body', f), key = `body-${f}`, y = (v: number) => h.h(0, 1, v);
    k.patch('glass', MAT.glass, S, [0.375, 0.845], [0.545, 0.86], o, 10);
    // 滑門軌道、門把
    k.patch('trim', MAT.black, S, [-0.88, -0.29], [0.452, 0.462], o, 20, 1.2, 14);
    k.patch('trim', MAT.steel, S, [0.36, 0.43], [0.428, 0.444], o, 8, 2.4, 10); k.patch('trim', MAT.steel, S, [0.2, 0.27], [0.428, 0.444], o, 8, 2.4, 10);
    // 車門與沖壓出來的側板
    k.line(key, [[0.885, y(0.89)], [0.34, y(0.89)], [0.33, y(0.5)], [0.33, 0.06]]); k.line(key, [[0.885, y(0.89)], [0.885, y(0.5)], [0.8, y(0.36)]]);
    k.line(key, [[0.31, 0.06], [0.31, y(0.89)], [-0.27, y(0.89)], [-0.27, 0.06]]);
    for (const [a, b] of [[-0.24, 0.28], [-0.9, -0.31]]) k.line(key, roundRect(a, b, y(0.56), y(0.86), 0.05, y(0.61) - y(0.56)), 0.0053, true);
  }
  k.mirror(0.64, 0.6, 0.445, [0.026, 0.042, 0.032]);
  // 車頂一條條的補強筋、後車門縫
  for (const z of [-0.27, -0.16, -0.05, 0.05, 0.16, 0.27]) k.line('body-top', [[-0.86, z], [0.62, z]], 0.0075);
  k.line('body-rear', [[-0.345, 0.12], [-0.345, 0.965], [0.345, 0.965], [0.345, 0.12]]); k.line('body-rear', [[0, 0.12], [0, 0.965]]);
  return moddable(k, W, { sill: SILL, half: 0.4, rim: 'steel', tyre: 0.05, deck: [-0.93, -0.77, 0.3, -0.85] });
}
