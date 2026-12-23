import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshBVH } from 'three-mesh-bvh';
import { Kit, MAT, type Rim, type V3, type Wheels } from './kit';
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
/** 把一台車拆成車殼和底盤，補上底板、輪軸座、螺絲。每台車共用同一套拆法 */
export function moddable(k: Kit, w: Wheels, o: Split): CarModel {
  const model = k.finish(), { root, body } = model, shell = new THREE.Group(), chassis = new THREE.Group();
  shell.add(...root.children); root.add(shell, chassis);
  const pieces: ModCar['pieces'] = {}; for (const s of ['front', 'rear', 'skirt'] as KitSlot[]) if (k.has(s)) shell.add((pieces[s] = k.piece(s) as THREE.Group));
  if (k.has('under')) chassis.add(k.piece('under'));

  const c = new Kit(), side = w.z - 0.074, y = Math.max(o.sill + 0.026, w.y - 0.028), G = w.arch + 0.006, half = Math.min(o.half - 0.06, w.z), wide = o.half - 0.045;
  const plan = ([[0.9, half - 0.06], [w.xf + G, half - 0.01], [w.xf + G, side], [w.xf - G, side], [w.xf - G, wide], [w.xr + G, wide], [w.xr + G, side], [w.xr - G, side], [w.xr - G, half - 0.01], [-0.9, half - 0.05]] as [number, number][]);
  c.plate(MAT.base, 'plan', [...plan, ...plan.map(([x, z]) => [x, -z] as [number, number]).reverse()], 0.024, [0, y, 0], 0.003);
  c.box(MAT.base, [0.6, 0.05, side * 1.8], [(w.xf + w.xr) / 2, y + 0.014, 0], 0.01);
  if (!o.open) { for (const s of [-1, 1]) { c.box(MAT.seat, [0.16, 0.05, 0.14], [-0.03, y + 0.06, s * 0.12], 0.018); c.box(MAT.seat, [0.05, 0.17, 0.14], [-0.12, y + 0.14, s * 0.12], 0.02, [0, 0, 0.2]); } }
  for (const x of [w.xf, w.xr]) for (const s of [-1, 1]) for (const d of [-1, 1]) c.box(MAT.base, [0.026, 0.07, 0.03], [x + d * 0.027, w.y - 0.004, s * (side - 0.055)], 0.004);
  // 底面：排氣管、傳動軸，翻過來才有東西看
  const b = y - 0.03;
  c.box(MAT.gun, [0.46, 0.018, 0.09], [0.02, b, 0], 0.006); c.box(MAT.dull, [0.18, 0.03, 0.12], [-0.8, b, 0.15], 0.012);
  c.tube(MAT.dull, [[0.42, b, 0.1], [0.15, b - 0.002, 0.11], [-0.35, b - 0.002, 0.11], [-0.6, b, 0.15], [-0.74, b, 0.15]], 0.012);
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

  const bvh = new MeshBVH(body.geometry, { indirect: true }), ray = new THREE.Ray();
  const cast = (from: V3, dir: V3): V3 | null => { ray.origin.set(...from); ray.direction.set(...dir).normalize(); const h = bvh.raycastFirst(ray, THREE.DoubleSide); return h ? [h.point.x, h.point.y, h.point.z] : null; };
  const top: ModCar['top'] = (x, q) => {
    ray.origin.set(x, 2, q); ray.direction.set(0, -1, 0); const h = bvh.raycastFirst(ray, THREE.DoubleSide); if (!h) return null;
    const { position: P, normal: N, uv: U } = body.geometry.attributes, { a, b: e, c: f } = h.face!, w3 = new THREE.Vector3(), v = [a, e, f].map((i) => new THREE.Vector3().fromBufferAttribute(P, i)); if (!THREE.Triangle.getBarycoord(h.point, v[0], v[1], v[2], w3)) return null;
    const n = THREE.Triangle.getInterpolatedAttribute(N as THREE.BufferAttribute, a, e, f, w3, new THREE.Vector3()).normalize(), t = THREE.Triangle.getInterpolatedAttribute(U as THREE.BufferAttribute, a, e, f, w3, new THREE.Vector2()); return { p: [h.point.x, h.point.y, h.point.z], n: [n.x, n.y, n.z], uv: [t.x, t.y] };
  };
  const [x0, x1, z, mx] = o.deck; let last = 0; const at = (x: number, q: number): V3 => { const p = cast([x, 2, q], [0, -1, 0]); if (p) last = p[1]; return [x, p?.[1] ?? last, q]; };
  const mod: ModCar = { shell, chassis, lamps: null, lampUp: 0, screws, wheels: { ...w, y: w.y - 0.3 }, stock: { rim: o.rim, w: o.tyre, knobs: !!o.knobs }, side, deck: { x0, x1, z, at, mount: at(mx, 0) }, wing: o.wing ?? null, pieces, ray: cast, top, sill: o.sill - 0.3, low };
  return { ...model, mod };
}

/** 跳燈：繞後緣掀起來。蓋子照著引擎蓋的曲面做，收起來跟車頭連成一片；底下留一塊黑，剛好是縫線，掀開就是洞 */
export function popups(model: CarModel, o: { x: number; z: number; half: number; len: number; up?: number }) {
  const mod = model.mod!, at = mod.top(o.x, o.z)!, g = new THREE.Group(), UP = o.up ?? 0.62, L = o.len, N = 10, GAP = 0.0055; g.name = 'lights'; g.position.set(o.x, at.p[1], 0);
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
    const z0 = s * o.z - o.half, z1 = s * o.z + o.half, pod = new THREE.Mesh(sheet(o.x, o.x + L, z0, z1, 0.0024, DEEP), new THREE.MeshBasicMaterial() as THREE.Material); pod.userData.wear = true;
    holes.add(new THREE.Mesh(sheet(o.x - GAP, o.x + L + GAP, z0 - GAP, z1 + GAP, 0.0009, 0), MAT.dark));
    const drop = y(o.x + L, s * o.z) - at.p[1], face = (w: number, h: number, out: number) => new RoundedBoxGeometry(0.006, h, w, 3, 0.002).translate(out, -DEEP / 2, 0).rotateZ(-UP * 0.55).translate(L, drop + 0.001, s * o.z);
    g.add(pod, new THREE.Mesh(face(o.half * 1.92, DEEP * 0.9, 0.0015), MAT.black), new THREE.Mesh(face(o.half * 1.66, DEEP * 0.66, 0.005), MAT.lens));
  }
  g.traverse((q) => { q.userData.ghost = true; }); holes.traverse((q) => { q.userData.ghost = true; }); mod.shell.add(holes, g); mod.lamps = g; mod.lampUp = UP;
}
