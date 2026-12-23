import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshBVH } from 'three-mesh-bvh';
import { HOLE, Kit, MAT, lerp, type Insert, type Rim, type V3, type Wheels } from './kit';
import { Prism, bite, geoOf, openEdges, soupOf, thicken, welded } from './cut';
import type { CarModel } from '../carModel';
import type { KitSlot, ModCar } from '../mod/car';

export interface Split {
  /** 側裙高度、底盤前後段的半寬 */
  sill: number; half: number;
  rim: Rim; tyre: number; knobs?: boolean;
  /** 黏尾翼的範圍 x0、x1、半寬 z、接點 x；原廠尾翼的 id */
  deck: [number, number, number, number]; wing?: string;
  /** 敞篷車的內裝自己做，不用再放一份 */
  open?: boolean;
  /** 前後螺絲的 x。沒寫就在兩個輪軸內側：那裡不會被前下巴和套件蓋住 */
  posts?: [number, number];
}
/** 鐵殼多厚 */
const SKIN = 0.02;
/** 把實心的車殼挖空：窗洞、燈洞、座艙底下的開口，再補上內壁和洞口的厚度 */
function hollow(k: Kit, whole: THREE.BufferGeometry, bvh: MeshBVH) {
  const s = soupOf(whole), panels = whole.userData.panels as { key: string; from: number; to: number }[], is = (re: RegExp) => { const on = panels.map((p) => re.test(p.key)); return (t: number) => on[t]; }, main = is(/^(body|cabin)-/); panels.forEach((p, i) => s.tag.fill(i, p.from, p.to));
  const { W } = welded(s.P), edges = openEdges(s, W, is(/^body-/)), inner = openEdges(s, W, is(/^cabin-/)); for (const q of k.holes) edges.push(...bite(s, q, is(q.home === 2 ? /^cabin-/ : /^body-/)));
  // 座艙底下本來蓋著一片車身上表面，不挖掉的話從車窗看進去是一塊平板
  const cab = panels.filter((p) => p.key.startsWith('cabin')), holes = [...k.holes];
  if (cab.length) {
    const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0)), over = (x: number, z: number) => { ray.origin.set(x, 2, z); const h = bvh.raycastFirst(ray, THREE.DoubleSide); return h && cab.some((p) => h.faceIndex! >= p.from && h.faceIndex! < p.to) ? h.point.y : null; };
    let a = 9, b = -9; for (let x = -1; x <= 1; x += 0.01) if (over(x, 0) !== null) { a = Math.min(a, x); b = Math.max(b, x); } const mid = (a + b) / 2, ring: THREE.Vector3[] = [];
    let r = 0; for (let i = 0; i < 180; i++) { const t = (i / 180) * Math.PI * 2, dx = Math.cos(t), dz = -Math.sin(t), on = (q: number) => over(mid + dx * q, dz * q) !== null; while (r > 0 && !on(r)) r = Math.max(0, r - 0.03); while (r < 1 && on(r + 0.03)) r += 0.03; let lo = r, hi = r + 0.03; for (let j = 0; j < 8; j++) { const m = (lo + hi) / 2; if (on(m)) lo = m; else hi = m; } ring.push(new THREE.Vector3(mid + dx * lo, 0, dz * lo)); }
    const q = new Prism({ ins: '', ring, skin: ring, out: new THREE.Vector3(0, 1, 0) }, 0.012); inner.push(...bite(s, q, is(/^body-top$/), 9)); holes.push(q); // 剩下的邊藏在座艙的鐵殼厚度裡
  }
  return { cut: geoOf(s), holes, ...thicken(s, edges, inner, main, SKIN) };
}
/** 空車殼插在握把上用的夾具：一根桿子，前後兩塊軟墊從裡面頂住 */
function clampOf(cut: THREE.BufferGeometry) {
  const g = new THREE.Group(), P = cut.attributes.position, I = cut.index!, up = (x: number) => { let y = 9; for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2), ax = P.getX(a), bx = P.getX(b), cx = P.getX(c); if (Math.min(ax, bx, cx) > x || Math.max(ax, bx, cx) < x) continue; const az = P.getZ(a), bz = P.getZ(b), cz = P.getZ(c), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), u = ((bz - cz) * (x - cx) + (cx - bx) * -cz) / d, v = ((cz - az) * (x - cx) + (ax - cx) * -cz) / d; if (d && u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) y = Math.min(y, u * P.getY(a) + v * P.getY(b) + (1 - u - v) * P.getY(c)); } return (y > 8 ? 0.1 : y) - SKIN - 0.004; }, A = -0.62, B = 0.5, a = up(A), b = up(B), y = Math.min(a, b) - 0.07, put = (m: THREE.Material, q: THREE.BufferGeometry, x: number, h: number) => { const o = new THREE.Mesh(q, m); o.position.set(x, h, 0); g.add(o); };
  put(MAT.steel, new THREE.LatheGeometry([[0.052, 0], [0.066, 0], [0.066, 0.05], [0.03, 0.07], [0.026, y + 0.27]].map(([r, h]) => new THREE.Vector2(r, h)), 32), 0, -0.27); put(MAT.gun, new RoundedBoxGeometry(B - A + 0.06, 0.03, 0.06, 2, 0.006), (A + B) / 2, y);
  for (const [x, h] of [[A, a], [B, b]]) { put(MAT.gun, new THREE.CylinderGeometry(0.014, 0.014, h - y, 14).translate(0, (h - y) / 2, 0), x, y); put(MAT.rubber, new RoundedBoxGeometry(0.1, 0.022, 0.2, 2, 0.008), x, h - 0.011); }
  g.name = 'clamp'; g.visible = false; return g;
}
/** 把一台車拆成車殼和底盤，補上底板、輪軸座、螺絲。每台車共用同一套拆法 */
export function moddable(k: Kit, w: Wheels, o: Split): CarModel {
  const model = k.finish(), { root, body } = model, shell = new THREE.Group(), chassis = new THREE.Group();
  shell.add(...root.children); root.add(shell, chassis);
  const pieces: ModCar['pieces'] = {}; for (const s of ['front', 'rear', 'skirt'] as KitSlot[]) if (k.has(s)) shell.add((pieces[s] = k.piece(s) as THREE.Group));
  if (k.has('under')) chassis.add(k.piece('under'));

  const c = new Kit(), side = w.z - 0.074, y = Math.max(o.sill + 0.026, w.y - 0.028), G = w.arch + 0.006, half = Math.min(o.half - 0.06, w.z), wide = o.half - 0.045;
  // 噴漆的計算一律用沒挖洞的整片外形（whole），畫面上看到的是挖過洞的
  const whole = body.geometry, bvh = k.bvh ?? new MeshBVH(whole, { indirect: true }), ray = new THREE.Ray();
  /** 底板的前後緣照著車身縮進去，不然會從車頭車尾凸出來 */
  const end = (d: 1 | -1, z: number) => { let x = 0.9; for (const s of [-1, 1]) for (const h of [y, y - 0.024]) { ray.origin.set(d * 2, h - 0.3, s * z); ray.direction.set(-d, 0, 0); const p = bvh.raycastFirst(ray, THREE.DoubleSide); if (p) x = Math.min(x, p.point.x * d - 0.035); } return Math.max(x, (d > 0 ? w.xf : -w.xr) + G + 0.012) * d; }; // 車尾下緣比底板高的時候，射線會從底下穿過去
  const plan = ([[end(1, half * 0.4), half * 0.4], [end(1, half - 0.06), half - 0.06], [w.xf + G, half - 0.01], [w.xf + G, side], [w.xf - G, side], [w.xf - G, wide], [w.xr + G, wide], [w.xr + G, side], [w.xr - G, side], [w.xr - G, half - 0.01], [end(-1, half - 0.05), half - 0.05], [end(-1, half * 0.4), half * 0.4]] as [number, number][]);
  c.plate(MAT.base, 'plan', [...plan, ...plan.map(([x, z]) => [x, -z] as [number, number]).reverse()], 0.024, [0, y, 0], 0.003);
  c.box(MAT.base, [0.6, 0.05, side * 1.8], [(w.xf + w.xr) / 2, y + 0.014, 0], 0.01);
  if (!o.open) { for (const s of [-1, 1]) { c.box(MAT.seat, [0.16, 0.05, 0.14], [-0.03, y + 0.06, s * 0.12], 0.018); c.box(MAT.seat, [0.05, 0.17, 0.14], [-0.12, y + 0.14, s * 0.12], 0.02, [0, 0, 0.2]); } }
  for (const x of [w.xf, w.xr]) for (const s of [-1, 1]) for (const d of [-1, 1]) c.box(MAT.base, [0.026, 0.07, 0.03], [x + d * 0.027, w.y - 0.004, s * (side - 0.055)], 0.004);
  // 底面：傳動軸、排氣管。消音器跟尾管在同一邊、接在一起，翻過來才有東西看
  const b = Math.min(y - 0.03, k.has('under') ? o.sill + 0.001 : 9);
  c.box(MAT.gun, [0.46, 0.018, 0.09], [0.02, b, 0], 0.006); const rear = k.tips.filter((t) => !t.turn), zs = rear.map((t) => t.at[2]);
  if (rear.length) {
    const z0 = Math.min(...zs), z1 = Math.max(...zs), mid = (z0 + z1) / 2, s = mid < 0 ? -1 : 1, X = rear[0].at[0] + 0.165;
    c.box(MAT.dull, [0.15, 0.034, z1 - z0 + 0.11], [X, b, mid], 0.015);
    c.tube(MAT.dull, [[0.42, b, s * 0.1], [0.15, b - 0.002, s * 0.11], [-0.35, b - 0.002, s * 0.11], [X + 0.14, b, lerp(s * 0.11, mid, 0.85)], [X + 0.05, b, mid]], 0.012);
    for (const { at: [x, h, z], r, len } of rear) { c.tube(MAT.dull, [[X - 0.05, b, z], [X - 0.095, lerp(b, h, 0.4), z], [x + len * 0.2, h, z]], r * 0.66); c.tip([x, h, z], r, len); }
  }
  for (const { at: [x, , z] } of k.tips.filter((t) => t.turn)) { const s = Math.sign(z); c.tube(MAT.dull, [[0.42, b, s * 0.1], [0.14, b - 0.002, s * 0.11], [x + 0.13, b, s * 0.24], [x + 0.02, b + 0.004, z - s * 0.03]], 0.013); }
  // 螺絲柱：一圈凸起來的邊，中間是凹洞，螺絲頭沉在裡面
  c.bitsInto(chassis); chassis.updateMatrixWorld(true);
  const p = new Kit(), rc = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0), screws: V3[] = [];
  /** 這一帶底盤最外面那層有多低：底板外面可能還有一片護板或大梁 */
  const under = (x: number) => { let lo = 9; for (let a = 0; a < 7; a++) { rc.set(new THREE.Vector3(x + (a ? Math.cos(a) * 0.06 : 0), -1, a ? Math.sin(a) * 0.06 : 0), up); const h = rc.intersectObject(chassis, true)[0]; if (h) lo = Math.min(lo, h.point.y); } return (lo < 9 ? lo : y - 0.312) + 0.3; };
  for (const x of o.posts ?? [w.xf - 0.235, w.xr + 0.235]) {
    const face = under(x); screws.push([x, face - 0.0025 - 0.3, 0]);
    p.add('trim', MAT.post, new THREE.LatheGeometry([[0.0535, -0.003], [0.0535, -0.0185], [0.056, -0.0205], [0.063, -0.0205], [0.0655, -0.018], [0.069, 0.003]].map(([r, h]) => new THREE.Vector2(r, h)), 48).translate(x, face, 0));
    p.add('trim', MAT.dark, new THREE.CircleGeometry(0.0545, 40).rotateX(Math.PI / 2).translate(x, face - 0.0035, 0));
  }
  p.bitsInto(chassis); const low = new THREE.Box3().setFromObject(chassis).min.y;

  const made = hollow(k, whole, bvh), lining = new THREE.Mesh(made.lining, MAT.inner), rim = new THREE.Mesh(made.rim, new THREE.MeshBasicMaterial() as THREE.Material), clamp = clampOf(made.cut);
  body.geometry = made.cut; body.userData.whole = whole; rim.userData.wear = true; lining.name = rim.name = 'trim'; shell.add(lining, rim, clamp); for (const o of [lining, rim, clamp]) o.traverse((q) => { q.userData.ghost = true; });
  arms(k, shell, bvh);
  const inserts: ModCar['inserts'] = {}; for (const g of shell.children) if (g.userData.insert) { const id = g.userData.insert as Insert, out = new THREE.Vector3(), box = new THREE.Box3().setFromObject(g); for (const q of k.openings) if (q.ins === id) out.add(new Prism(q, HOLE).n); if (out.lengthSq() < 0.1) out.set(0, 1, 0); inserts[id] = { group: g as THREE.Group, at: box.getCenter(new THREE.Vector3()), out: out.normalize(), size: box.getSize(new THREE.Vector3()) }; }
  const cast = (from: V3, dir: V3): V3 | null => { ray.origin.set(...from); ray.direction.set(...dir).normalize(); const h = bvh.raycastFirst(ray, THREE.DoubleSide); return h ? [h.point.x, h.point.y, h.point.z] : null; };
  const top: ModCar['top'] = (x, q) => {
    ray.origin.set(x, 2, q); ray.direction.set(0, -1, 0); const h = bvh.raycastFirst(ray, THREE.DoubleSide); if (!h) return null;
    const { position: P, normal: N, uv: U } = whole.attributes, { a, b: e, c: f } = h.face!, w3 = new THREE.Vector3(), v = [a, e, f].map((i) => new THREE.Vector3().fromBufferAttribute(P, i)); if (!THREE.Triangle.getBarycoord(h.point, v[0], v[1], v[2], w3)) return null;
    const n = THREE.Triangle.getInterpolatedAttribute(N as THREE.BufferAttribute, a, e, f, w3, new THREE.Vector3()).normalize(), t = THREE.Triangle.getInterpolatedAttribute(U as THREE.BufferAttribute, a, e, f, w3, new THREE.Vector2()); return { p: [h.point.x, h.point.y, h.point.z], n: [n.x, n.y, n.z], uv: [t.x, t.y] };
  };
  const [x0, x1, z, mx] = o.deck; let last = 0; const at = (x: number, q: number): V3 => { const p = cast([x, 2, q], [0, -1, 0]); if (p) last = p[1]; return [x, p?.[1] ?? last, q]; };
  // 車尾在這個寬度往前縮了多少：圓屁股的車，尾翼兩端要跟著往前收
  const back = (q: number) => { const y = cast([mx, 2, 0], [0, -1, 0])![1], edge = (s: number) => { for (let x = mx - 0.13; x < mx + 0.05; x += 0.004) { const p = cast([x, 2, s], [0, -1, 0]); if (p && p[1] > y - 0.055) return x; } return mx + 0.05; }; return Math.max(0, edge(q) - edge(0)); };
  const mod: ModCar = { shell, chassis, lamps: null, lampUp: 0, screws, wheels: { ...w, y: w.y - 0.3 }, stock: { rim: o.rim, w: o.tyre, knobs: !!o.knobs }, side, deck: { x0, x1, z, at, mount: at(mx, 0), back }, wing: o.wing ?? null, tips: rear, pieces, ray: cast, top, sill: o.sill - 0.3, low, inserts, clamp, soft: [whole, made.cut, made.lining, made.rim], linings: [lining, rim], holes: made.holes };
  return { ...model, mod };
}

/** 後照鏡的支架：從鏡殼往車身找落點，接在鈑金上（不能接在玻璃上，玻璃會拆掉） */
function arms(k: Kit, shell: THREE.Group, bvh: MeshBVH) {
  const out = new Kit(), ray = new THREE.Ray(), holes = k.openings.map((q) => new Prism(q, HOLE)), glass = (p: THREE.Vector3) => holes.some((h) => { const [x, y, z] = h.flat(p); return Math.abs(z) < 0.05 && h.planes.every(([a, b, d]) => a * x + b * y < d + 0.012); });
  for (const { x, y, z, a, b, c } of k.mirrors) for (const s of [-1, 1]) {
    const H = new THREE.Vector3(x + a * 0.05, y - 0.3 - b * 0.5, s * (z - c * 0.35)); let F: THREE.Vector3 | null = null, far = 9;
    for (const lean of [0.25, 0.5, 0.8, 1.2, 1.8, 3]) for (const fore of [0, 0.25, 0.5]) { ray.origin.copy(H); ray.direction.set(fore, -lean, -s).normalize(); const h = bvh.raycastFirst(ray, THREE.DoubleSide); if (h && h.distance < far && !glass(h.point)) { far = h.distance; F = h.point.clone().addScaledVector(ray.direction, 0.012); } }
    if (!F) continue; const axis = H.clone().sub(F).normalize(), wide = new THREE.Vector3(1, 0, 0).addScaledVector(axis, -axis.x).normalize(), thin = axis.clone().cross(wide), g = new THREE.CylinderGeometry(1, 1, 1, 18, 4), p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5, q = F.clone().lerp(H, t).addScaledVector(wide, p.getX(i) * a * (0.6 - 0.22 * Math.sqrt(t))).addScaledVector(thin, p.getZ(i) * (0.0085 - 0.0025 * t)); p.setXYZ(i, q.x, q.y + 0.3, q.z); }
    g.computeVertexNormals(); out.add('trim', MAT.black, g);
  }
  const g = new THREE.Group(); g.name = 'trim'; out.bitsInto(g); shell.add(g);
}

/** 跳燈：繞後緣掀起來。蓋子照著引擎蓋的曲面做，收起來跟車頭連成一片；底下留一塊黑，剛好是縫線，掀開就是洞 */
export function popups(model: CarModel, o: { x: number; z: number; half: number; len: number; up?: number }) {
  const mod = model.mod!, at = mod.top(o.x, o.z)!, g = new THREE.Group(), UP = o.up ?? 0.62, L = o.len, N = 16, GAP = 0.0055; g.name = 'lights'; g.position.set(o.x, at.p[1], 0);
  const y = (x: number, z: number) => (mod.top(x, z) ?? at).p[1];
  const sheet = (x0: number, x1: number, z0: number, z1: number, lift: number, deep: number) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = N + 1;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = x0 + ((x1 - x0) * i) / N, z = z0 + ((z1 - z0) * j) / N, t = mod.top(x, z) ?? at; pos.push(x - o.x, t.p[1] + lift - at.p[1], z); uv.push(...t.uv); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
    if (deep) { // 四邊往下包，前面最深
      const rim: number[] = []; for (let i = 0; i < N; i++) rim.push(i); for (let j = 0; j < N; j++) rim.push(j * n + N); for (let i = N; i > 0; i--) rim.push(N * n + i); for (let j = N; j > 0; j--) rim.push(j * n);
      const base = pos.length / 3; for (const v of [...rim, rim[0]]) { const d = 0.004 + deep * (pos[v * 3] / L); pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], pos[v * 3] - d * Math.sin(UP) * 0.6, pos[v * 3 + 1] - d, pos[v * 3 + 2]); uv.push(uv[v * 2], uv[v * 2 + 1], uv[v * 2], uv[v * 2 + 1]); }
      for (let i = 0; i < rim.length; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(idx); q.computeVertexNormals(); return q;
  };
  const DEEP = L * 0.55, holes = new THREE.Group(); holes.name = 'trim'; holes.position.copy(g.position);
  for (const s of [-1, 1]) {
    const z0 = s * o.z - o.half, z1 = s * o.z + o.half, pod = new THREE.Mesh(sheet(o.x, o.x + L, z0, z1, 0.003, DEEP), new THREE.MeshBasicMaterial() as THREE.Material); pod.userData.wear = true;
    holes.add(new THREE.Mesh(sheet(o.x - GAP, o.x + L + GAP, z0 - GAP, z1 + GAP, 0.0014, 0), MAT.dark)); const lean = -Math.atan((y(o.x + L, z1) - y(o.x + L, z0)) / (z1 - z0)); // 車燈正面跟著引擎蓋的斜度歪，不然角會凸出來
    const drop = y(o.x + L, s * o.z) - at.p[1], face = (w: number, h: number, out: number) => new RoundedBoxGeometry(0.006, h, w, 3, 0.002).translate(out - 0.004, -DEEP / 2 - 0.004, 0).rotateZ(-UP * 0.55).rotateX(lean).translate(L, drop + 0.001, s * o.z);
    g.add(pod, new THREE.Mesh(face(o.half * 1.92, DEEP * 0.9, 0.0015), MAT.black), new THREE.Mesh(face(o.half * 1.66, DEEP * 0.66, 0.005), MAT.lens));
  }
  g.traverse((q) => { q.userData.ghost = true; }); holes.traverse((q) => { q.userData.ghost = true; }); mod.shell.add(holes, g); mod.lamps = g; mod.lampUp = UP;
}
