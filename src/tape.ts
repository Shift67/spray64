import * as THREE from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { COLORS } from './colors';

/**
 * 遮蓋膠帶：開局就貼在車上，整台噴完再撕，露出底下的配色。
 * 一條膠帶 = 從 g 方向看過去的一條直帶；a 是寬度方向、l 是撕的方向（從 to 撕到 from）。
 * 用車身座標在著色器裡直接算，所以邊緣永遠銳利，也不需要膠帶貼圖。
 */
export interface Tape { a: THREE.Vector3; c: number; w: number; l: THREE.Vector3; from: number; to: number; g: THREE.Vector3 }
export const MAX_TAPES = 4;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const top = (c: number, w: number): Tape => ({ a: V(0, 0, 1), c, w, l: V(-1, 0, 0), from: -1.02, to: 1.02, g: V(0, 1, 0) });
/** 斜的一刀，從車頂上方看 */
const slash = (c: number, w: number, deg: number): Tape => {
  const r = (deg * Math.PI) / 180;
  return { a: V(Math.cos(r), 0, Math.sin(r)), c, w, l: V(-Math.sin(r), 0, Math.cos(r)), from: -0.75, to: 0.75, g: V(0, 1, 0) };
};
const PATTERNS: (() => Tape[])[] = [
  () => [top(0.095, 0.06), top(-0.095, 0.06)],
  () => [top(0, 0.13), top(0.2, 0.022), top(-0.2, 0.022)],
  () => [slash(0.62, 0.075, 28), slash(0.42, 0.045, 28), slash(0.28, 0.022, 28)],
  () => [top(0.15, 0.1), top(0.015, 0.018), top(-0.04, 0.018)],
];
/** 每個車色底下可能藏的顏色：都是對比夠強、好看的組合 */
const HIDDEN = [[3, 4, 2], [3, 2, 0], [4, 1, 0], [0, 1, 4], [2, 0, 5], [0, 1, 4]];

export class Tapes {
  list: Tape[] = [];
  private last = -1;
  readonly uniforms = {
    uTapeN: { value: 0 },
    uTapeA: { value: Array.from({ length: MAX_TAPES }, () => new THREE.Vector4()) },
    uTapeL: { value: Array.from({ length: MAX_TAPES }, () => new THREE.Vector4()) },
    uTapeG: { value: Array.from({ length: MAX_TAPES }, () => new THREE.Vector4()) },
    /** 撕到哪：l 座標大於這個值的部分已經撕開 */
    uTapeCut: { value: new Float32Array(MAX_TAPES) },
    uUnder: { value: new THREE.Vector4(1, 1, 1, 0) },
  };
  private geo = new THREE.BufferGeometry();
  readonly ribbon = new THREE.Group();
  private outer = new THREE.MeshStandardMaterial({ roughness: 0.35, side: THREE.FrontSide });
  private fly: { v: THREE.Vector3; t: number } | null = null;

  constructor(private solid: MeshBVH) {
    const n = SEG + 1, idx: number[] = [];
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    for (let i = 0; i < SEG; i++) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    this.geo.setIndex(idx);
    const inner = new THREE.MeshStandardMaterial({ color: 0xd9b56b, roughness: 0.8, side: THREE.BackSide });
    for (const m of [this.outer, inner]) { const mesh = new THREE.Mesh(this.geo, m); mesh.frustumCulled = false; this.ribbon.add(mesh); }
    this.ribbon.visible = false;
  }

  /** 換一組圖案，不跟上一台重複 */
  shuffle() {
    let k = Math.floor(Math.random() * PATTERNS.length);
    if (k === this.last) k = (k + 1) % PATTERNS.length;
    this.last = k; this.list = PATTERNS[k](); this.ribbon.visible = false; this.fly = null;
    this.uniforms.uTapeN.value = this.list.length;
    this.list.forEach((t, i) => {
      this.uniforms.uTapeA.value[i].set(t.a.x, t.a.y, t.a.z, t.c); this.uniforms.uTapeL.value[i].set(t.l.x, t.l.y, t.l.z, t.from);
      this.uniforms.uTapeG.value[i].set(t.g.x, t.g.y, t.g.z, t.w); this.uniforms.uTapeCut.value[i] = 9;
    });
  }
  /** 依玩家噴的顏色決定底下藏什麼 */
  hide(paint: number) {
    const pool = HIDDEN[paint], c = COLORS[pool[Math.floor(Math.random() * pool.length)]];
    this.uniforms.uUnder.value.set(c.color.r, c.color.g, c.color.b, c.metal);
    this.outer.color.copy(COLORS[paint].color);
  }

  /** 膠帶某處在車身表面上的點（車身座標） */
  at(t: Tape, along: number) {
    const o = V(0, 0, 0).addScaledVector(t.a, t.c).addScaledVector(t.l, along).addScaledVector(t.g, 2);
    const h = this.solid.raycastFirst(new THREE.Ray(o, t.g.clone().negate()), THREE.DoubleSide);
    return h ? h.point.clone() : null;
  }

  private foot = V(0, 0, 0);
  /** p：0 還貼著 .. 1 全撕開；hand：手指在世界座標的位置 */
  peel(i: number, p: number, hand: THREE.Vector3, body: THREE.Object3D, eye: THREE.Vector3) {
    const t = this.list[i], cut = t.to + (t.from - t.to) * p;
    this.uniforms.uTapeCut.value[i] = p <= 0 ? 9 : cut;
    const s = this.at(t, cut); if (s) this.foot.copy(s); // 懸空處沿用上一個點
    const foot = this.foot.clone().applyMatrix4(body.matrixWorld), up = t.g.clone().transformDirection(body.matrixWorld), wide = t.a.clone().transformDirection(body.matrixWorld), fwd = t.l.clone().transformDirection(body.matrixWorld);
    if (wide.clone().cross(up).dot(fwd) > 0) wide.negate(); // 漆面永遠朝還貼著的那一邊
    // 撕下來的部分有多長，帶子就多長；最短留一小截翹起來的頭
    const len = Math.min(1.1, 0.16 + p * (t.to - t.from) * 0.8), pull = hand.clone().sub(foot);
    pull.addScaledVector(eye.clone().sub(foot).normalize(), 0.12);
    const end = foot.clone().addScaledVector(pull.normalize(), len), mid = foot.clone().addScaledVector(fwd, len * 0.12).addScaledVector(up, len * 0.45);
    this.shape(foot, mid, end, wide, t.w);
    this.ribbon.visible = true; this.ribbon.position.set(0, 0, 0); this.ribbon.rotation.set(0, 0, 0);
  }
  private shape(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, wide: THREE.Vector3, w: number) {
    const P = this.geo.attributes.position as THREE.BufferAttribute, N = this.geo.attributes.normal as THREE.BufferAttribute;
    const p = V(0, 0, 0), d = V(0, 0, 0), n = V(0, 0, 0), side = V(0, 0, 0);
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, u = 1 - t;
      p.set(0, 0, 0).addScaledVector(a, u * u).addScaledVector(b, 2 * u * t).addScaledVector(c, t * t);
      d.set(0, 0, 0).addScaledVector(a, -2 * u).addScaledVector(b, 2 * (u - t)).addScaledVector(c, 2 * t).normalize();
      n.crossVectors(wide, d).normalize(); side.copy(wide).addScaledVector(n, 0.25 * Math.sin(t * 5)).normalize();
      P.setXYZ(i * 2, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w); P.setXYZ(i * 2 + 1, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
      N.setXYZ(i * 2, n.x, n.y, n.z); N.setXYZ(i * 2 + 1, n.x, n.y, n.z);
    }
    P.needsUpdate = N.needsUpdate = true;
  }
  /** 整條離手，往鏡頭外甩出去 */
  toss(i: number, dir: THREE.Vector3) { this.uniforms.uTapeCut.value[i] = -9; this.fly = { v: dir.clone().multiplyScalar(3.2).add(V(0, 1.2, 0)), t: 0 }; }
  update(dt: number) {
    if (!this.fly) return;
    this.fly.t += dt; this.fly.v.y -= 7 * dt;
    this.ribbon.position.addScaledVector(this.fly.v, dt);
    if (this.fly.t > 0.7) { this.fly = null; this.ribbon.visible = false; }
  }
  get flying() { return !!this.fly; }
}
const SEG = 20;
