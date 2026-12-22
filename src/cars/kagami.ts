import { moddable, popups } from './split';
import { Kit, MAT, archCuts, curve, lerp, loft, smooth, taper, type Face, type V3, type Wheels } from './kit';

/** SORANO KAGAMI：中置引擎。車頭極低、黑色座艙往前推、尾巴拉長，尾燈一整條貫穿，尾翼跟車身連成一體 */
export function buildKagami() {
  const k = new Kit(), W: Wheels = { xf: 0.573, xr: -0.569, y: 0.143, r: 0.143, arch: 0.163, z: 0.352 }, LZ = 0.42;
  const edge = curve([[-1, 0.372], [-0.95, 0.388], [-0.8, 0.394], [-0.5, 0.392], [-0.2, 0.374], [0.15, 0.352], [0.4, 0.343], [0.6, 0.334], [0.76, 0.295], [0.9, 0.243], [1, 0.198]]);
  const plan = curve([[-1, 0.9], [-0.92, 0.955], [-0.6, 1], [-0.2, 0.975], [0.15, 0.962], [0.55, 0.99], [0.78, 0.97], [0.92, 0.925], [1, 0.87]]);
  const row = (y: (x: number) => number, w: (x: number) => number) => ({ y, w: (x: number) => w(x) * plan(x) });
  const h = loft({
    wheels: W, lz: LZ, soft: true, archRow: 3, lip: 0.007, lipW: 0.16,
    low: (x) => 0.076 + 0.045 * smooth(-0.84, -1, x), // 車尾下緣往上收
    rows: [
      row(() => 0.076, () => 0.378), row((x) => lerp(0.15, 0.13, smooth(0.7, 1, x)), () => 0.402), row((x) => Math.min(0.235, edge(x) * 0.78), () => 0.409),
      row((x) => Math.min(0.33, edge(x) - 0.022), (x) => lerp(0.401, 0.396, smooth(-0.3, 0.2, x))), row(edge, () => 0.366),
    ],
    // 葉子板隆起、引擎蓋中間凹一點；座艙後面平
    crown: (x, zn) => { const a = Math.abs(zn), f = smooth(0.42, 0.62, x) * smooth(0.95, 0.74, x); return (1 - zn * zn) * lerp(0.012, 0.02, f) - 0.02 * f * smooth(0.66, 0.4, a); },
    bend: (x, y, zn) => taper(-0.75, -1, x) * (0.06 * zn * zn + 0.05 * smooth(0.2, 0.08, y) - 0.012) - taper(0.74, 1, x) * (0.15 * zn * zn + 0.045 * smooth(0.15, 0.08, y)),
  });
  const DX: [number, number] = [-0.965, -0.83], DZ = 0.3;
  k.shell('body', { lx: 1, hy: 0.15, lz: LZ, r: 0.03, nx: 110, ny: 34, nz: 40, xs: [...archCuts(W), ...DX], zs: [-DZ, DZ], hs: h.hs, flat: true, map: h.map, h: h.h });

  // 座艙：前窗很斜，車頂短，後窗一路滑到尾巴
  const CX = 0.6, CZ = 0.33;
  k.shell('cabin', {
    lx: CX, hy: 0.14, lz: CZ, r: 0.05, ry: 0.04, nx: 48, nz: 28,
    map(cx, y, cz) {
      const u = cx / CX, v = cz / CZ; y = Math.max(0, y); const f = smooth(-1, 1, u);
      const x = lerp(lerp(-0.86, -0.2, Math.pow(y, 0.92)), lerp(0.5, 0.115, Math.pow(y, 0.96)), (u + 1) / 2) - 0.07 * v * v * f;
      return [x, lerp(0.325, 0.532 - 0.012 * (u - 0.1) ** 2 - 0.016 * v * v, y), v * lerp(0.358, 0.25, Math.pow(y, 1.35)) * lerp(0.9, 1, smooth(-1.05, -0.35, u))];
    },
  });
  const cab = (f: Face) => (a: number, b: number): V3 => k.at('cabin', f)(a * (f === 'front' || f === 'rear' ? CZ : CX), b);
  // 整個座艙前半是黑的（像戰鬥機座艙罩），只有後柱是車色
  k.pane('trim', MAT.ink, cab('front'), [[-1, 0.02], [1, 0.02], [1, 1], [-1, 1]], [1, 0.6, 0], 60, 0.5, 40);
  k.pane('trim', MAT.ink, k.at('cabin', 'top'), [[-0.5, -CZ], [CX, -CZ], [CX, CZ], [-0.5, CZ]], [0, 1, 0], 60, 0.5, 40);
  k.pane('glass', MAT.glass, cab('front'), [[-0.9, 0.2], [0.9, 0.2], [0.86, 0.95], [-0.86, 0.95]], [1, 0.6, 0], 22, 1.5, 40);
  k.win(cab('rear'), [[-0.8, 0.36], [0.8, 0.36], [0.76, 0.95], [-0.76, 0.95]], [-1, 0.6, 0], 0.06, 20, 36);
  for (const f of ['left', 'right'] as Face[]) {
    const o: V3 = [0, 0.3, f === 'left' ? 1 : -1];
    k.pane('trim', MAT.ink, cab(f), [[-0.36, 0.17], [1, 0.02], [1, 1], [-0.86, 1]], o, 60, 0.5, 40);
    k.pane('glass', MAT.glass, cab(f), [[-0.02, 0.2], [0.9, 0.18], [0.86, 0.9], [-0.22, 0.9]], o, 26, 1.5, 30); k.pane('glass', MAT.glass, cab(f), [[-0.3, 0.22], [-0.05, 0.21], [-0.26, 0.9], [-0.72, 0.9]], o, 22, 1.5, 24);
  }

  const F = k.atY('body', 'front'), R = k.atY('body', 'rear'), fo: V3 = [1, 0, 0], ro: V3 = [-1, 0, 0];
  k.pane('trim', MAT.black, F, [[-0.27, 0.088], [0.27, 0.088], [0.25, 0.12], [-0.25, 0.12]], fo, 18, 1, 30);
  // 車尾：黑框裡一整片貫穿尾燈，中間一條黑
  k.pane('trim', MAT.black, R, [[-0.352, 0.258], [0.352, 0.258], [0.362, 0.342], [-0.362, 0.342]], ro, 18, 1, 40); k.pane('lights', MAT.red, R, [[-0.344, 0.268], [0.344, 0.268], [0.352, 0.333], [-0.352, 0.333]], ro, 18, 3, 40); k.pane('trim', MAT.black, R, [[-0.35, 0.297], [0.35, 0.297], [0.35, 0.304], [-0.35, 0.304]], ro, 30, 4, 40);
  for (const s of [-1, 1]) k.pane('lights', MAT.amber, R, [[s * 0.345, 0.27], [s * 0.285, 0.27], [s * 0.285, 0.294], [s * 0.347, 0.294]], ro, 20, 4.2, 12);
  k.pane('trim', MAT.black, R, [[-0.115, 0.17], [0.115, 0.17], [0.115, 0.236], [-0.115, 0.236]], ro, 16, 1, 16); k.pane('trim', MAT.dull, R, [[-0.09, 0.18], [0.09, 0.18], [0.09, 0.226], [-0.09, 0.226]], ro, 16, 2, 16);
  k.pane('trim', MAT.black, R, [[-0.34, 0.118], [0.34, 0.118], [0.33, 0.142], [-0.33, 0.142]], ro, 20, 1, 36);
  for (const s of [-1, 1]) {
    const S = k.atY('body', s > 0 ? 'left' : 'right'), o: V3 = [0, 0, s];
    k.pane('trim', MAT.black, F, [[s * 0.375, 0.133], [s * 0.2, 0.128], [s * 0.2, 0.16], [s * 0.375, 0.17]], fo, 14, 1, 18); k.pane('lights', MAT.amber, F, [[s * 0.37, 0.137], [s * 0.285, 0.134], [s * 0.285, 0.158], [s * 0.37, 0.166]], fo, 14, 2, 14); k.pane('lights', MAT.lens, F, [[s * 0.278, 0.134], [s * 0.205, 0.132], [s * 0.205, 0.156], [s * 0.278, 0.158]], fo, 14, 2, 14);
    k.pane('trim', MAT.black, S, [[-0.262, 0.185], [-0.212, 0.185], [-0.252, 0.338], [-0.352, 0.338]], o, 11, 1.2, 24); // 門後的進氣口，前緣貼著車門
    k.pane('trim', MAT.black, S, [[-0.12, 0.296], [-0.12, 0.31], [-0.19, 0.313], [-0.19, 0.299]], o, 8, 1.4, 10);
    k.pane('lights', MAT.amber, S, [[0.8, 0.2], [0.84, 0.198], [0.84, 0.212], [0.8, 0.214]], o, 10, 1.4, 8);
    for (const z of [0.2, 0.155]) k.pipe([-0.972, 0.102, s * z], 0.02, 0.06);
  }
  k.mirror(0.315, 0.392, 0.4, [0.034, 0.02, 0.034]);
  const chin: [number, number][] = []; for (let i = 0; i <= 24; i++) { const z = lerp(-0.345, 0.345, i / 24), q = Math.abs(z / 0.345); chin.push([0.972 - 0.1 * q * q - 0.03 * q ** 10, z]); }
  k.as('under', () => k.floor('body', h.low)); k.as('front', () => k.plate(MAT.black, 'plan', [...chin, [0.76, 0.35], [0.76, -0.35]], 0.012, [0, 0.082, 0], 0.004)); k.as('rear', () => k.box(MAT.black, [0.09, 0.022, 0.6], [-0.93, 0.112, 0], 0.008));
  // 縫線：車門前緣斜、後緣沿著進氣口；行李廂蓋停在跳燈內側
  for (const s of ['body-left', 'body-right']) { k.line(s, [[0.36, 0.99], [0.37, 0.6], [0.33, 0.1], [-0.13, 0.1], [-0.2, 0.42], [-0.255, 0.99]]); k.line(s, [[0.33, 0.1], [0.405, 0.1]]); }
  k.line('body-top', [[0.5, -0.3], [0.62, -0.3], [0.665, -0.185], [0.88, -0.17], [0.9, 0], [0.88, 0.17], [0.665, 0.185], [0.62, 0.3], [0.5, 0.3]]); k.line('body-top', [[-0.8, -0.4], [-0.8, 0.4]]);
  const model = moddable(k, W, { sill: 0.076, half: 0.4, rim: 'twin5', tyre: 0.052, deck: [...DX, DZ, -0.9], wing: 'kagamiw' }); popups(model, { x: 0.685, z: 0.265, half: 0.058, len: 0.11 }); return model;
}
