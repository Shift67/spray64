import { moddable, popups } from './split';
import { Kit, MAT, taper, archCuts, bent, lerp, loft, smooth, type Face, type V3, type Wheels } from './kit';

/** TORELLI CUNEO：一刀切出來的楔形。車頭到車頂幾乎一直線，腰上一條銳利的稜線，後輪拱斜切，乾乾淨淨沒有尾翼 */
export function buildCuneo() {
  const k = new Kit(), W: Wheels = { xf: 0.575, xr: -0.605, y: 0.15, r: 0.15, arch: 0.169, z: 0.368 }, LZ = 0.46;
  const edge = bent([[-1, 0.402], [-0.6, 0.404], [-0.2, 0.388], [0.45, 0.364], [0.6, 0.346], [0.78, 0.292], [1, 0.196]], 0.05), crease = bent([[-1, 0.338], [-0.6, 0.345], [0.3, 0.332], [0.6, 0.33], [0.78, 0.278], [1, 0.17]], 0.05);
  const plan = bent([[-1, 0.93], [-0.85, 0.985], [-0.6, 1], [0, 0.965], [0.55, 0.985], [0.78, 0.94], [1, 0.82]], 0.08);
  const h = loft({
    wheels: W, lz: LZ, archRow: 1, lip: 0.004, lipW: 0.1, low: (x) => 0.08 + 0.075 * smooth(-0.8, -1, x),
    rows: [{ y: () => 0.08, w: (x) => 0.408 * plan(x) }, { y: crease, w: (x) => 0.456 * plan(x) }, { y: edge, w: (x: number) => lerp(0.4, 0.392, smooth(0, 0.6, x)) * plan(x) }],
    // 前輪拱上緣是平的；後輪拱前低後高，斜斜切一刀
    arch: (front, d) => (front ? Math.min(0.99 - 0.12 * Math.max(0, d), (1 - Math.abs(d)) * 3.2) : Math.min(1.0 - 0.13 * smooth(-0.1, 1, d) - 0.04 * smooth(-0.4, -1, d), (1 - Math.abs(d)) * (d > 0 ? 2.3 : 3.4))),
    crown: (_x, zn) => (1 - Math.abs(zn) ** 3) * 0.006,
    bend: (x, y, zn) => taper(-0.79, -1, x, 1.1) * (0.016 * zn * zn + 0.13 * smooth(0.34, 0.1, y)) - taper(0.76, 1, x, 1.15) * (0.055 * zn * zn + 0.075 * smooth(0.17, 0.08, y)),
  });
  const DX: [number, number] = [-0.978, -0.84], DZ = 0.29;
  k.shell('body', { lx: 1, hy: 0.14, lz: LZ, r: 0.012, nx: 110, ny: 34, nz: 40, xs: [...archCuts(W), ...DX, 0.6, 0.78], zs: [-DZ, DZ], hs: h.hs, flat: true, map: h.map, h: h.h });

  // 座艙：全是平面。前窗接著車頭往上，車頂很短，後面斜到尾巴
  const CX = 0.6, CZ = 0.33;
  k.shell('cabin', {
    lx: CX, hy: 0.14, lz: CZ, r: 0.016, ry: 0.014, nx: 44, nz: 26,
    map(cx, y, cz) {
      const u = cx / CX, v = cz / CZ; y = Math.max(0, y);
      const x = lerp(lerp(-0.94, -0.235, y), lerp(0.53, 0.0, y), (u + 1) / 2) - 0.03 * v * v * smooth(0, 1, u);
      return [x, lerp(0.335, 0.52 - 0.004 * (1 - u) ** 2 - 0.006 * v * v, y), v * lerp(0.382, 0.232, y) * lerp(0.86, 1, smooth(-1.05, -0.2, u))];
    },
  });
  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  k.win(cab('front'), [[-0.95, 0.2], [0.95, 0.2], [0.93, 0.965], [-0.93, 0.965]], [1, 0.6, 0], 0.03, 40, 40);
  // 引擎蓋：黑色中脊加一排橫百葉，前端是小小的直立後窗
  const rear = cab('rear'); k.pane('trim', MAT.black, rear, [[-0.5, 0.36], [0.5, 0.36], [0.62, 0.93], [-0.62, 0.93]], [-1, 0.6, 0], 40, 0.8, 36);
  for (let i = 0; i < 7; i++) { const b = 0.42 + i * 0.062, w = 0.47 + i * 0.012, p = rear(0, b), q = rear(w, b); k.box(MAT.ink, [0.03, 0.006, Math.abs(q[2]) * 2], [p[0], p[1] + 0.009, 0], 0.002, [0, 0, 0.42]); }
  k.pane('glass', MAT.glass, rear, [[-0.56, 0.85], [0.56, 0.85], [0.58, 0.92], [-0.58, 0.92]], [-1, 0.6, 0], 30, 2, 24);
  for (const f of ['left', 'right'] as Face[]) {
    const s = f === 'left' ? 1 : -1, o: V3 = [0, 0.4, s];
    k.win(cab(f), [[0.12, 0.27], [0.93, 0.2], [0.86, 0.93], [-0.02, 0.93]], o, 0.05, 40, 30); // 大片的梯形側窗
    k.win(cab(f), [[-0.24, 0.33], [0.07, 0.29], [-0.08, 0.9], [-0.42, 0.86]], o, 0.09, 30, 24);
    // 肩上的方形進氣箱：前面開口，往後收掉
    k.shell(`scoop${s > 0 ? 'l' : 'r'}`, { lx: 0.18, hy: 0.05, lz: 0.055, r: 0.006, nx: 10, ny: 6, nz: 6, map: (x, y, z) => { const t = (x + 0.18) / 0.36, top = lerp(0.392, 0.474, t); return [x - 0.44 - 0.035 * Math.max(0, y) * t, lerp(0.372, top, y), s * (lerp(0.33, 0.342, t) - 0.055 * Math.max(0, y)) + z * lerp(0.75, 1, t)]; } });
    const mouth = k.at(s > 0 ? 'scoopl' : 'scoopr', 'front'); k.pane('trim', MAT.black, mouth, [[-0.046, 0.24], [0.046, 0.24], [0.046, 0.9], [-0.046, 0.9]], [1, 0.2, 0], 20, 1, 10); for (const [b, a] of [[0.42, -0.002], [0.58, -0.009], [0.74, -0.019]]) { const [p, q] = s > 0 ? [a, 0.044] : [-0.044, -a]; k.pane('trim', MAT.gun, mouth, [[p, b], [q, b], [q, b + 0.05], [p, b + 0.05]], [1, 0.2, 0], 20, 2, 6); } // 橫桿只做到座艙旁邊，才不會從車殼穿出來
  }

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  k.pane('trim', MAT.black, F, [[-0.31, 0.09], [0.31, 0.09], [0.33, 0.118], [-0.33, 0.118]], fo, 24, 1, 36);
  k.pane('trim', MAT.black, R, [[-0.115, 0.262], [0.115, 0.262], [0.115, 0.338], [-0.115, 0.338]], ro, 26, 1, 16); k.pane('trim', MAT.dull, R, [[-0.095, 0.27], [0.095, 0.27], [0.095, 0.322], [-0.095, 0.322]], ro, 20, 2, 16); k.pane('trim', MAT.black, R, [[-0.37, 0.175], [0.37, 0.175], [0.385, 0.235], [-0.385, 0.235]], ro, 30, 1, 36);
  for (const s of [-1, 1]) {
    const S = k.atY('body', s > 0 ? 'left' : 'right'), o: V3 = [0, 0, s];
    k.pane('trim', MAT.black, F, [[s * 0.352, 0.13], [s * 0.09, 0.13], [s * 0.09, 0.162], [s * 0.352, 0.162]], fo, 24, 1, 24); k.pane('lights', MAT.amber, F, [[s * 0.346, 0.134], [s * 0.225, 0.134], [s * 0.225, 0.158], [s * 0.346, 0.158]], fo, 24, 2, 14); k.pane('lights', MAT.lens, F, [[s * 0.218, 0.134], [s * 0.096, 0.134], [s * 0.096, 0.158], [s * 0.218, 0.158]], fo, 24, 2, 14);
    // 尾燈：斜邊梯形黑框，裡面橘、紅、紅三格
    k.pane('trim', MAT.black, R, [[s * 0.392, 0.27], [s * 0.128, 0.262], [s * 0.128, 0.338], [s * 0.37, 0.338]], ro, 26, 1, 24);
    for (const [a, b, m] of [[0.378, 0.305, MAT.amber], [0.299, 0.222, MAT.red], [0.216, 0.138, MAT.red]] as const) k.pane('lights', m, R, [[s * a, 0.278], [s * b, 0.272], [s * b, 0.33], [s * (a - (a > 0.35 ? 0.014 : 0)), 0.33]], ro, 22, 2.4, 12);
    // 門上往後張開的三角導風口
    k.pane('trim', MAT.black, S, [[-0.36, 0.182], [0.1, 0.306], [0.1, 0.314], [-0.4, 0.322]], o, 60, 1.2, 40); k.pane('trim', MAT.ink, S, [[-0.352, 0.2], [-0.12, 0.262], [-0.12, 0.296], [-0.386, 0.306]], o, 40, 2, 20);
    for (const z of [0.105, 0.055]) k.pipe([-0.9, 0.128, s * z], 0.019, 0.08);
    k.pane('trim', MAT.black, S, [[0.3, 0.086], [-0.32, 0.086], [-0.32, 0.1], [0.3, 0.1]], o, 40, 1.2, 24);
  }
  k.as('under', () => k.floor('body', h.low)); k.mirror(0.32, 0.41, 0.42, [0.032, 0.018, 0.034]);
  k.as('front', () => k.chin(MAT.black, 'front', 0.4, 0.086, 0.01, 0.012)); k.as('rear', () => k.chin(MAT.black, 'rear', 0.38, 0.165, 0.004, 0.018));
  for (const s of ['body-left', 'body-right']) k.line(s, [[0.34, 0.99], [0.33, 0.5], [0.3, 0.06], [-0.2, 0.06], [-0.31, 0.5], [-0.24, 0.99]]);
  k.line('body-top', [[0.56, -0.115], [0.93, -0.105], [0.93, 0.105], [0.56, 0.115]], 0.0053, true); k.line('body-top', [[-0.94, -0.3], [-0.72, -0.34], [-0.72, 0.34], [-0.94, 0.3]]);
  const model = moddable(k, W, { sill: 0.08, half: 0.43, rim: 'dial', tyre: 0.062, deck: [...DX, DZ, -0.91] }); popups(model, { x: 0.65, z: 0.205, half: 0.084, len: 0.11 }); return model;
}
