import * as THREE from 'three';
import type { Drips } from './drips';
import { MAX_KNOTS, type Film, type Strip } from './film';

/**
 * 遮蓋膠帶。玩家自己貼的、快速圖樣給的，都是同一種東西：沿著車殼表面的一串點加寬度。
 * 貼住的地方噴不到漆，撕掉就露出原本的顏色。
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), D = Math.PI / 180;
/** 從 g 方向看過去的一條直帶：a 寬度方向、c 位置、l 走的方向 */
interface Line { a: THREE.Vector3; c: number; w: number; l: THREE.Vector3; from: number; to: number; g: THREE.Vector3 }
const top = (c: number, w: number): Line => ({ a: V(0, 0, 1), c, w, l: V(1, 0, 0), from: -1.03, to: 1.03, g: V(0, 1, 0) });
const slash = (c: number, w: number, deg: number): Line => ({ a: V(Math.cos(deg * D), 0, Math.sin(deg * D)), c, w, l: V(-Math.sin(deg * D), 0, Math.cos(deg * D)), from: -0.75, to: 0.75, g: V(0, 1, 0) });
const side = (y: number, w: number): Line[] => [1, -1].map((s) => ({ a: V(0, 1, 0), c: y, w, l: V(s, 0, 0), from: -1.03, to: 1.03, g: V(0, 0, s) }));
const cross = (x: number, w: number): Line => ({ a: V(1, 0, 0), c: x, w, l: V(0, 0, 1), from: -0.45, to: 0.45, g: V(0, 1, 0) });
/** 快速圖樣。roof 是車頂高度，腰線照車高放 */
export const PATTERNS: { id: string; name: string; make(roof: number): Line[] }[] = [
  { id: 'twin', name: '雙線', make: () => [top(0.095, 0.06), top(-0.095, 0.06)] },
  { id: 'centre', name: '中線', make: () => [top(0, 0.13), top(0.2, 0.022), top(-0.2, 0.022)] },
  { id: 'slash', name: '斜切', make: () => [slash(0.62, 0.075, 28), slash(0.42, 0.045, 28), slash(0.28, 0.022, 28)] },
  { id: 'offset', name: '偏線', make: () => [top(0.15, 0.1), top(0.015, 0.018), top(-0.04, 0.018)] },
  { id: 'belt', name: '腰線', make: (r) => [...side(-0.02 + (r - 0.3) * 0.5, 0.045)] },
  { id: 'pin', name: '細腰線', make: (r) => [...side(0.02 + (r - 0.3) * 0.5, 0.012), ...side(-0.025 + (r - 0.3) * 0.5, 0.024)] },
  { id: 'hoop', name: '頭箍', make: () => [cross(-0.42, 0.13), cross(-0.21, 0.024)] },
  { id: 'nose', name: '車頭', make: () => [cross(0.62, 0.05), cross(0.5, 0.018)] },
];
export const MAX_STRIPS = 14;
const SEG = 20;

export class Strips {
  list: Strip[] = [];
  readonly ribbon = new THREE.Group();
  private geo = new THREE.BufferGeometry(); private outer = new THREE.MeshStandardMaterial({ color: 0xcaa24a, roughness: 0.5, side: THREE.FrontSide }); private fly: { v: THREE.Vector3; t: number } | null = null;

  constructor(private film: Film, private drips: Drips) {
    const n = SEG + 1, idx: number[] = []; for (const k of ['position', 'normal']) this.geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    for (let i = 0; i < SEG; i++) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } this.geo.setIndex(idx);
    for (const m of [this.outer, new THREE.MeshStandardMaterial({ color: 0xd9b56b, roughness: 0.8, side: THREE.BackSide })]) { const mesh = new THREE.Mesh(this.geo, m); mesh.frustumCulled = false; this.ribbon.add(mesh); }
    this.ribbon.visible = false;
  }
  /** 換車、讀檔：直接換成這幾條 */
  set(list: Strip[]) { this.list = list; this.film.freshTape(); this.lay(); }
  /** 重畫遮蓋範圍；extra 是還在拉、沒放手的那條 */
  lay(extra?: Strip) { this.film.setStrips(extra ? [...this.list, extra] : this.list, extra); if (!extra) this.maskSamples(); }
  add(s: Strip) { if (this.list.length >= MAX_STRIPS) return false; if (!this.list.length) this.film.freshTape(); this.list.push(s); this.lay(); return true; }
  drop(i: number) { this.list.splice(i, 1); this.lay(); }
  private maskSamples() { const { drips } = this, p = new THREE.Vector3(), n = new THREE.Vector3(); for (let i = 0; i < drips.n; i++) { p.fromArray(drips.pos, i * 3); n.fromArray(drips.nrm, i * 3); drips.mask[i] = this.list.some((s) => this.off(s, p, n) < s.half) ? 1 : 0; } }
  /** 這個點離這條膠帶的中線多遠；不同面、已經撕掉的都當作很遠 */
  private off(s: Strip, p: THREE.Vector3, n: THREE.Vector3) {
    let best = 9, len = 0; const { p: q, n: m } = s;
    for (let i = 0; i < q.length / 3 - 1; i++) {
      const o = i * 3, ax = q[o], ay = q[o + 1], az = q[o + 2], bx = q[o + 3] - ax, by = q[o + 4] - ay, bz = q[o + 5] - az, L2 = bx * bx + by * by + bz * bz || 1e-9, L = Math.sqrt(L2); let t = ((p.x - ax) * bx + (p.y - ay) * by + (p.z - az) * bz) / L2; const at = len; len += L;
      if ((i === 0 && t < 0) || (i === q.length / 3 - 2 && t > 1)) continue; t = Math.min(1, Math.max(0, t)); if (at + L * t < s.cut || n.x * m[o] + n.y * m[o + 1] + n.z * m[o + 2] < 0.05) continue;
      best = Math.min(best, Math.hypot(p.x - ax - bx * t, p.y - ay - by * t, p.z - az - bz * t));
    }
    return best;
  }
  /** 第 i 個取樣點在這條膠帶（不管撕到哪）底下嗎 */
  covers(s: Strip, i: number) { const { drips } = this; return this.off({ ...s, cut: 0 }, new THREE.Vector3().fromArray(drips.pos, i * 3), new THREE.Vector3().fromArray(drips.nrm, i * 3)) < s.half; }
  /** 手指底下是哪一條 */
  under(p: THREE.Vector3, n: THREE.Vector3) { let best = 0.07, at = -1; this.list.forEach((s, i) => { const d = this.off(s, p, n) - s.half; if (d < best) { best = d; at = i; } }); return at; }

  static length(s: Strip) { let l = 0; for (let i = 3; i < s.p.length; i += 3) l += Math.hypot(s.p[i] - s.p[i - 3], s.p[i + 1] - s.p[i - 2], s.p[i + 2] - s.p[i - 1]); return l; }
  /** 一串表面上的點 → 膠帶。點太密的併起來、太多的抽掉 */
  static make(half: number, pts: { p: THREE.Vector3; n: THREE.Vector3 }[]): Strip | null {
    const keep: typeof pts = []; for (const q of pts) if (!keep.length || q.p.distanceTo(keep[keep.length - 1].p) > 0.012) keep.push(q);
    if (keep.length < 2) return null; const step = Math.max(1, (keep.length - 1) / (MAX_KNOTS - 1)), out: typeof pts = []; for (let i = 0; i < keep.length - 0.5; i += step) out.push(keep[Math.min(keep.length - 1, Math.round(i))]);
    const r = (v: number) => Math.round(v * 1e4) / 1e4, s = { half, cut: 0, p: out.flatMap((q) => q.p.toArray().map(r)), n: out.flatMap((q) => q.n.toArray().map(r)) }; return Strips.length(s) > 0.03 ? s : null;
  }
  /** 快速圖樣：從正上方或側面打射線，沿著表面走一遍 */
  pattern(id: string, roof: number) {
    const lines = PATTERNS.find((q) => q.id === id)?.make(roof) ?? [], ray = new THREE.Ray(), body = this.drips.solid;
    return lines.map((t) => {
      const pts: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
      for (let i = 0; i <= 70; i++) { const o = V(0, 0, 0).addScaledVector(t.a, t.c).addScaledVector(t.l, t.from + ((t.to - t.from) * i) / 70).addScaledVector(t.g, 2), h = body.raycastFirst(ray.set(o, t.g.clone().negate()), THREE.DoubleSide); if (!h) continue; const n = h.face!.normal.clone(); if (n.dot(t.g) < 0) n.negate(); if (n.dot(t.g) > 0.05) pts.push({ p: h.point.clone(), n: n.lerp(t.g, 0.35).normalize() }); }
      return Strips.make(t.w, pts);
    }).filter((s): s is Strip => !!s);
  }

  // ---------- 撕 ----------
  /** 長度 d 的地方在哪、朝哪 */
  at(s: Strip, d: number) {
    let l = 0; const k = s.p.length / 3; const a = V(0, 0, 0), b = V(0, 0, 0), n = V(0, 0, 0);
    for (let i = 0; i < k - 1; i++) { a.fromArray(s.p, i * 3); b.fromArray(s.p, i * 3 + 3); const L = a.distanceTo(b); if (l + L >= d || i === k - 2) { const t = Math.min(1, Math.max(0, (d - l) / (L || 1))); n.fromArray(s.n, i * 3); return { p: a.clone().lerp(b, t), n, dir: b.sub(a).normalize() }; } l += L; }
    return { p: a, n: V(0, 1, 0), dir: V(1, 0, 0) };
  }
  /** cut：撕了多長；hand：手指在世界座標的位置 */
  peel(i: number, cut: number, hand: THREE.Vector3, body: THREE.Object3D, eye: THREE.Vector3) {
    const s = this.list[i], all = Strips.length(s), was = s.cut; s.cut = Math.min(all, cut); if (s.cut !== was) this.film.setStrips(this.list, s);
    const f = this.at(s, s.cut), foot = f.p.applyMatrix4(body.matrixWorld), up = f.n.transformDirection(body.matrixWorld), fwd = f.dir.transformDirection(body.matrixWorld), wide = up.clone().cross(fwd).normalize();
    const len = Math.min(1.1, 0.12 + s.cut * 0.8), pull = hand.clone().sub(foot).addScaledVector(eye.clone().sub(foot).normalize(), 0.12), end = foot.clone().addScaledVector(pull.normalize(), len), mid = foot.clone().addScaledVector(fwd, len * 0.12).addScaledVector(up, len * 0.45);
    this.shape(foot, mid, end, wide, s.half); this.ribbon.visible = true; this.ribbon.position.set(0, 0, 0); return foot;
  }
  private shape(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, wide: THREE.Vector3, w: number) {
    const P = this.geo.attributes.position as THREE.BufferAttribute, N = this.geo.attributes.normal as THREE.BufferAttribute, p = V(0, 0, 0), d = V(0, 0, 0), n = V(0, 0, 0), sd = V(0, 0, 0);
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, u = 1 - t; p.set(0, 0, 0).addScaledVector(a, u * u).addScaledVector(b, 2 * u * t).addScaledVector(c, t * t); d.set(0, 0, 0).addScaledVector(a, -2 * u).addScaledVector(b, 2 * (u - t)).addScaledVector(c, 2 * t).normalize();
      n.crossVectors(wide, d).normalize(); sd.copy(wide).addScaledVector(n, 0.25 * Math.sin(t * 5)).normalize();
      P.setXYZ(i * 2, p.x - sd.x * w, p.y - sd.y * w, p.z - sd.z * w); P.setXYZ(i * 2 + 1, p.x + sd.x * w, p.y + sd.y * w, p.z + sd.z * w); N.setXYZ(i * 2, n.x, n.y, n.z); N.setXYZ(i * 2 + 1, n.x, n.y, n.z);
    }
    P.needsUpdate = N.needsUpdate = true;
  }
  /** 沒撕完就放手：貼回去 */
  relax(i: number) { const s = this.list[i]; if (s) s.cut = 0; this.ribbon.visible = false; this.film.setStrips(this.list); }
  /** 整條離手，往鏡頭外甩出去 */
  toss(i: number, dir: THREE.Vector3) { this.drop(i); this.fly = { v: dir.clone().multiplyScalar(3.2).add(V(0, 1.2, 0)), t: 0 }; }
  update(dt: number) { if (!this.fly) return; this.fly.t += dt; this.fly.v.y -= 7 * dt; this.ribbon.position.addScaledVector(this.fly.v, dt); if (this.fly.t > 0.7) { this.fly = null; this.ribbon.visible = false; } }
  tint(c: THREE.Color | null) { this.outer.color.copy(c ?? new THREE.Color(0xcaa24a)); }
}
