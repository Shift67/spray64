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
}
/** 把一台車拆成車殼和底盤，補上底板、輪軸座、螺絲。每台車共用同一套拆法 */
export function moddable(k: Kit, w: Wheels, o: Split): CarModel {
  const model = k.finish(), { root, body } = model, shell = new THREE.Group(), chassis = new THREE.Group();
  shell.add(...root.children); root.add(shell, chassis);
  const pieces: ModCar['pieces'] = {}; for (const s of ['front', 'rear', 'skirt'] as KitSlot[]) if (k.has(s)) shell.add((pieces[s] = k.piece(s) as THREE.Group));
  if (k.has('under')) chassis.add(k.piece('under'));

  const c = new Kit(), side = w.z - 0.074, y = Math.max(o.sill + 0.026, w.y - 0.028), G = w.arch + 0.006, half = Math.min(o.half - 0.06, w.z), wide = o.half - 0.045;
  const plan = ([[0.9, half - 0.06], [w.xf + G, half - 0.01], [w.xf + G, side], [w.xf - G, side], [w.xf - G, wide], [w.xr + G, wide], [w.xr + G, side], [w.xr - G, side], [w.xr - G, half - 0.01], [-0.9, half - 0.05]] as [number, number][]);
  c.plate(MAT.plastic, 'plan', [...plan, ...plan.map(([x, z]) => [x, -z] as [number, number]).reverse()], 0.024, [0, y, 0], 0.003);
  c.box(MAT.plastic, [0.6, 0.05, side * 1.8], [(w.xf + w.xr) / 2, y + 0.014, 0], 0.01);
  if (!o.open) { for (const s of [-1, 1]) { c.box(MAT.seat, [0.16, 0.05, 0.14], [-0.03, y + 0.06, s * 0.12], 0.018); c.box(MAT.seat, [0.05, 0.17, 0.14], [-0.12, y + 0.14, s * 0.12], 0.02, [0, 0, 0.2]); } }
  for (const x of [w.xf, w.xr]) for (const s of [-1, 1]) for (const d of [-1, 1]) c.box(MAT.plastic, [0.026, 0.07, 0.03], [x + d * 0.027, w.y - 0.004, s * (side - 0.055)], 0.004);
  // 底面：排氣管、傳動軸，翻過來才有東西看
  const b = y - 0.03;
  c.box(MAT.gun, [0.46, 0.018, 0.09], [0.02, b, 0], 0.006); c.box(MAT.dull, [0.18, 0.03, 0.12], [-0.8, b, 0.15], 0.012);
  c.tube(MAT.dull, [[0.42, b, 0.1], [0.15, b - 0.002, 0.11], [-0.35, b - 0.002, 0.11], [-0.6, b, 0.15], [-0.74, b, 0.15]], 0.012);
  const posts: [number, number][] = [[Math.min(0.88, w.xf + w.arch + 0.075), 0], [Math.max(-0.88, w.xr - w.arch - 0.075), -0.05]], screws: V3[] = posts.map(([x, z]) => [x, b - 0.016 - 0.3, z]);
  for (const [x, z] of posts) c.add('trim', MAT.plastic, new THREE.CylinderGeometry(0.058, 0.05, 0.034, 32).translate(x, b + 0.006, z));
  c.bitsInto(chassis);

  const bvh = new MeshBVH(body.geometry, { indirect: true }), ray = new THREE.Ray();
  const cast = (from: V3, dir: V3): V3 | null => { ray.origin.set(...from); ray.direction.set(...dir).normalize(); const h = bvh.raycastFirst(ray, THREE.DoubleSide); return h ? [h.point.x, h.point.y, h.point.z] : null; };
  const top: ModCar['top'] = (x, q) => {
    ray.origin.set(x, 2, q); ray.direction.set(0, -1, 0); const h = bvh.raycastFirst(ray, THREE.DoubleSide); if (!h) return null;
    const { position: P, normal: N, uv: U } = body.geometry.attributes, { a, b: e, c: f } = h.face!, w3 = new THREE.Vector3(), v = [a, e, f].map((i) => new THREE.Vector3().fromBufferAttribute(P, i)); if (!THREE.Triangle.getBarycoord(h.point, v[0], v[1], v[2], w3)) return null;
    const n = THREE.Triangle.getInterpolatedAttribute(N as THREE.BufferAttribute, a, e, f, w3, new THREE.Vector3()).normalize(), t = THREE.Triangle.getInterpolatedAttribute(U as THREE.BufferAttribute, a, e, f, w3, new THREE.Vector2()); return { p: [h.point.x, h.point.y, h.point.z], n: [n.x, n.y, n.z], uv: [t.x, t.y] };
  };
  const [x0, x1, z, mx] = o.deck; let last = 0; const at = (x: number, q: number): V3 => { const p = cast([x, 2, q], [0, -1, 0]); if (p) last = p[1]; return [x, p?.[1] ?? last, q]; };
  const mod: ModCar = { shell, chassis, lamps: null, lampUp: 0, screws, wheels: { ...w, y: w.y - 0.3 }, stock: { rim: o.rim, w: o.tyre, knobs: !!o.knobs }, side, deck: { x0, x1, z, at, mount: at(mx, 0) }, wing: o.wing ?? null, pieces, ray: cast, top, sill: o.sill - 0.3 };
  return { ...model, mod };
}

/** 跳燈：繞後緣掀起來。蓋子的漆就是引擎蓋那一塊的漆，收起來跟車頭連成一片 */
export function popups(model: CarModel, o: { x: number; z: number; half: number; len: number; up?: number }) {
  const mod = model.mod!, at = mod.top(o.x, o.z)!, g = new THREE.Group(), UP = o.up ?? 0.62, L = o.len, DEEP = L * 0.68, far = mod.top(o.x + L, o.z)!, tilt = Math.atan2(at.p[1] - far.p[1], L); g.name = 'lights'; g.position.set(o.x, at.p[1], 0);
  const wedge = new THREE.Shape([[0, 0.002], [L, 0.002], [L - DEEP * Math.sin(UP), -DEEP * Math.cos(UP)]].map(([x, y]) => new THREE.Vector2(x, y))), front = (w: number, h: number, out: number, z: number) => new RoundedBoxGeometry(0.006, h, w, 3, 0.002).translate(out, -DEEP / 2, 0).rotateZ(-UP).translate(L, 0, z), hold = new THREE.Group(); hold.rotation.z = -tilt; g.add(hold);
  for (const s of [-1, 1]) {
    const lid = new THREE.ExtrudeGeometry(wedge, { depth: o.half * 2, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, s * o.z - o.half), P = lid.attributes.position, uv = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) { const t = mod.top(o.x + Math.min(L, Math.max(0, P.getX(i))), P.getZ(i)); if (t) uv.set(t.uv, i * 2); } lid.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const pod = new THREE.Mesh(lid, new THREE.MeshBasicMaterial() as THREE.Material); pod.userData.wear = true; hold.add(pod, new THREE.Mesh(front(o.half * 1.94, DEEP * 0.88, 0.0045, s * o.z), MAT.black), new THREE.Mesh(front(o.half * 1.7, DEEP * 0.66, 0.0085, s * o.z), MAT.lens));
  }
  g.traverse((q) => { q.userData.ghost = true; }); mod.shell.add(g); mod.lamps = g; mod.lampUp = UP;
}
