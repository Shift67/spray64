import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { CM, UNDO_STEPS, peelAt, type Spot } from './film';
import { opacity } from './coat';
import { TILT, type View } from './views';
import { tuning } from './tuning';

/**
 * 取樣點與垂流。噴漆途中不能讀回 GPU 貼圖，所以 CPU 另外記一份稀疏的取樣點，
 * 用同一條公式累積漆量，拿來算進度、判斷「哪裡掛不住了」。
 * 每噴完一面會用貼圖上真正的漆膜校正一次（sync），評分看的就是畫面上那層漆。
 * 漆滴沿真實車身表面往世界的下方走，轉車就會改變方向。
 */
const SCATTER = 6000;
export const MAX_DRIPS = 40;

interface Drip {
  p: THREE.Vector3; n: THREE.Vector3; uv: THREE.Vector2; density: number;
  vol: number; vol0: number; speed: number; age: number; travelled: number; paint: number;
}
/** 交給 GPU 畫的一小段：a→b 是痕跡，b 是圓珠 */
export interface DripQuad { uv: THREE.Vector2; half: number; a: THREE.Vector3; b: THREE.Vector3; trailR: number; trailH: number; headR: number; headH: number; paint: number; wet: number }

export class Drips {
  /** 取樣點：依面積均勻撒在車殼上，只留成績畫面轉得到的。車窗底下、車內、車底玩家看不到，不算 */
  pos = new Float32Array(0); nrm = new Float32Array(0); uv = new Float32Array(0); n = 0;
  private film = new Float32Array(0); private wet = new Float32Array(0); private peel = new Float32Array(0);
  /** 這點要厚過多少才會（再）流一滴 */
  private limit = new Float32Array(0);
  private paint = new Uint8Array(0);
  private seen = new Int32Array(0); private seenOk = new Uint8Array(0);
  /** 這一面開始時的漆膜；已經評過分的點 */
  private base = new Float32Array(0); private scored = new Uint8Array(0);
  private epoch = 0; private eye = new THREE.Vector3(); private sight = new THREE.Ray();
  private list: Drip[] = [];
  private anyWet = 0;
  private body!: THREE.Mesh;
  /** 整台車合成一份外形，射線只打一次（車身座標）。車殼的頂點排在最前面 */
  solid!: MeshBVH;
  /** 流過的滴數，結算用 */
  count = 0;
  /** 噴槍正下方的漆膜有多厚 */
  under = 0;

  constructor(private born: () => void) {}

  /** 換一台車。要算一陣子，所以切成小段：每次 yield 都可以先去畫一格。全部跑完才能噴 */
  *load(body: THREE.Mesh, car: THREE.Object3D) {
    this.body = body; this.n = 0;
    this.solid = mergeCar(body, car); yield;
    yield* this.scatter();
    const n = (this.n = this.uv.length / 2);
    this.film = new Float32Array(n); this.wet = new Float32Array(n); this.peel = new Float32Array(n); this.base = new Float32Array(n);
    this.limit = new Float32Array(n).fill(tuning.sagAt); this.paint = new Uint8Array(n); this.scored = new Uint8Array(n);
    this.seen = new Int32Array(n).fill(-1); this.seenOk = new Uint8Array(n);
    this.clear();
  }
  /** 世界座標的射線打到車的距離；沒打到是 null */
  private probe = new THREE.Ray(); private toBody = new THREE.Matrix4();
  hit(ray: THREE.Ray) { return this.solid.raycastFirst(this.probe.copy(ray).applyMatrix4(this.toBody.copy(this.body.matrixWorld).invert()), THREE.DoubleSide)?.distance ?? null; }

  get active() { return this.list.length; }

  clear() {
    for (const a of [this.film, this.wet, this.peel, this.base, this.scored]) a.fill(0);
    this.limit.fill(tuning.sagAt); this.list = []; this.count = 0; this.under = 0; this.anyWet = 0; this.saves = [];
  }

  // ---------- 復原 ----------
  private saves: { film: Float32Array; wet: Float32Array; peel: Float32Array; limit: Float32Array; paint: Uint8Array; list: Drip[]; count: number }[] = [];
  save() {
    if (this.saves.length >= UNDO_STEPS) this.saves.shift();
    const list = this.list.map((d) => ({ ...d, p: d.p.clone(), n: d.n.clone(), uv: d.uv.clone() }));
    this.saves.push({ film: this.film.slice(), wet: this.wet.slice(), peel: this.peel.slice(), limit: this.limit.slice(), paint: this.paint.slice(), list, count: this.count });
  }
  undo() {
    const s = this.saves.pop();
    if (s) { Object.assign(this, s); this.anyWet = tuning.dryTime; }
  }
  forget() { this.saves = []; }
  get undoable() { return this.saves.length; }

  // ---------- 一面一面噴 ----------
  /** 這一面要噴的點：鏡頭裡正對著、沒被擋住、前面還沒評過分的。需先呼叫 viewChanged */
  region(camera: THREE.PerspectiveCamera, v: View, box: { x: number; top: number; bottom: number }) {
    const out: number[] = [], p = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      p.fromArray(this.pos, i * 3); n.fromArray(this.nrm, i * 3);
      if (this.scored[i] || p.x < v.x[0] || p.x > v.x[1] || n.dot(e.copy(this.eye).sub(p).normalize()) < v.face) continue;
      p.applyMatrix4(this.body.matrixWorld).project(camera);
      if (Math.abs(p.x) > box.x || p.y > box.top || p.y < box.bottom) continue;
      if (this.visible(i)) out.push(i);
    }
    return out;
  }
  /** 補滿的權重：這一面和前面噴過的是 1，靠近「還沒輪到」的車殼漸漸變 0，邊緣才會像噴出來的、不是撕出來的 */
  feather(ids: number[]) {
    const R = 0.13, { pos, nrm } = this, out = new Float32Array(this.n), inside = new Uint8Array(this.n), rest: number[] = [];
    for (const i of ids) inside[i] = 1;
    for (let j = 0; j < this.n; j++) if (!inside[j] && !this.scored[j]) rest.push(j); // 前面補滿過的不算邊界
    for (let i = 0; i < this.n; i++) {
      if (!inside[i] && !this.scored[i]) continue;
      let best = R * R;
      for (const j of rest) {
        const dx = pos[j * 3] - pos[i * 3];
        if (dx > R || dx < -R) continue;
        const d = dx * dx + (pos[j * 3 + 1] - pos[i * 3 + 1]) ** 2 + (pos[j * 3 + 2] - pos[i * 3 + 2]) ** 2;
        if (d < best && nrm[i * 3] * nrm[j * 3] + nrm[i * 3 + 1] * nrm[j * 3 + 1] + nrm[i * 3 + 2] * nrm[j * 3 + 2] > 0.2) best = d;
      }
      out[i] = THREE.MathUtils.smoothstep(Math.sqrt(best), 0.01, R);
    }
    return out;
  }
  /** 新的一面開始：記下現在的漆，之後的進度只算新蓋住的，一定從 0 開始 */
  mark() { this.base.set(this.film); }
  /** 這一面看起來蓋住了多少（0..1）；前面順手噴滿的不算工作量 */
  progress(ids: number[]) {
    let sum = 0, n = 0;
    for (const i of ids) {
      const b = opacity(this.base[i]);
      if (b > 0.9) continue;
      n++; sum += Math.max(0, opacity(this.film[i]) - b) / (1 - b);
    }
    return n ? sum / n : 1;
  }
  /** 記下玩家自己噴的結果（厚度、濕度、橘皮、保留），每一點一輩子只算一次 */
  score(ids: number[], out: number[]) {
    for (const i of ids) if (!this.scored[i]) { this.scored[i] = 1; out.push(this.film[i], this.wet[i], this.peel[i], 0); }
  }
  /** 改用貼圖上真正的漆膜（Film.gather），畫面跟計分就是同一份資料 */
  sync(d: Float32Array, paint?: number) {
    for (let i = 0; i < this.n; i++) {
      if (paint !== undefined && d[i * 4] > this.film[i] * 2 + 0.1) this.paint[i] = paint; // 大半是剛補上去的
      this.film[i] = d[i * 4]; this.wet[i] = d[i * 4 + 1]; this.peel[i] = d[i * 4 + 2];
    }
  }
  /** 噴得最多的是哪個顏色 */
  mainPaint() {
    const sum = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < this.n; i++) if (this.film[i] > 0.1) sum[this.paint[i]]++;
    return sum.indexOf(Math.max(...sum));
  }
  /** 每個點最後該是什麼漆色：還露底的，用離它最近、噴過的那一點 */
  settle() {
    const done: number[] = [];
    for (let i = 0; i < this.n; i++) if (this.film[i] >= 0.55) done.push(i);
    const { pos, paint } = this;
    for (let i = 0; i < this.n && done.length; i++) {
      if (this.film[i] >= 0.55) continue;
      let best = 1e9;
      for (const j of done) {
        const d = (pos[j * 3] - pos[i * 3]) ** 2 + (pos[j * 3 + 1] - pos[i * 3 + 1]) ** 2 + (pos[j * 3 + 2] - pos[i * 3 + 2]) ** 2;
        if (d < best) { best = d; paint[i] = paint[j]; }
      }
    }
    return paint;
  }

  /** 依面積均勻撒點（固定種子，每次一樣），再剔除怎麼轉都看不到的 */
  private *scatter() {
    const g = this.body.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, idx = g.index!;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), tris = idx.count / 3, acc = new Float64Array(tris);
    let total = 0;
    for (let t = 0; t < tris; t++) {
      a.fromBufferAttribute(P, idx.getX(t * 3)); b.fromBufferAttribute(P, idx.getX(t * 3 + 1)).sub(a); c.fromBufferAttribute(P, idx.getX(t * 3 + 2)).sub(a);
      acc[t] = total += b.cross(c).length();
    }
    let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const looks = this.looks(), pos: number[] = [], nrm: number[] = [], uv: number[] = [];
    for (let i = 0, t = 0; i < SCATTER; i++) {
      const at = ((i + rnd()) / SCATTER) * total;
      while (t < tris - 1 && acc[t] < at) t++;
      const r = Math.sqrt(rnd()), s = rnd(), w = [1 - r, r * (1 - s), r * s];
      const p = a.set(0, 0, 0), n = b.set(0, 0, 0); let u = 0, v = 0;
      for (let k = 0; k < 3; k++) {
        const q = idx.getX(t * 3 + k);
        p.addScaledVector(c.fromBufferAttribute(P, q), w[k]); n.addScaledVector(c.fromBufferAttribute(N, q), w[k]);
        u += U.getX(q) * w[k]; v += U.getY(q) * w[k];
      }
      n.normalize();
      if (this.exposed(p, n, looks)) { pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z); uv.push(u, v); }
      if (i % 24 === 23) yield;
    }
    this.pos = Float32Array.from(pos); this.nrm = Float32Array.from(nrm); this.uv = Float32Array.from(uv);
  }
  /** 成績畫面轉得到的視線方向 */
  private looks() {
    const out: THREE.Vector3[] = [], N = 40, lo = Math.sin(((tuning.pitchMin + TILT) * Math.PI) / 180), hi = Math.sin(((tuning.pitchMax + TILT) * Math.PI) / 180);
    for (let i = 0; i < N; i++) {
      const y = lo + ((hi - lo) * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    return out;
  }
  private exposed(p: THREE.Vector3, n: THREE.Vector3, looks: THREE.Vector3[]) {
    this.sight.origin.copy(p).addScaledVector(n, 0.002); // 比車窗貼片（0.004）低，壓在窗下的才會被擋住
    // 正上方緊貼著車窗的就不用再試了，一條射線解決。距離抓寬會誤刪尾燈、輪拱旁邊看得到的點
    if (this.solid.raycastFirst(this.sight.set(this.sight.origin, n), THREE.DoubleSide, 0, 0.006)) return false;
    const open = (d: THREE.Vector3) => d.dot(n) >= 0.12 && !this.solid.raycastFirst(this.sight.set(this.sight.origin, d), THREE.DoubleSide);
    // 最正對的方向先試，看得到的點幾乎都一次就過
    let best = looks[0];
    for (const d of looks) if (d.dot(n) > best.dot(n)) best = d;
    return open(best) || looks.some((d) => d !== best && open(d));
  }

  /** 視角變了，遮擋要重新判斷 */
  viewChanged(eyeWorld: THREE.Vector3) { this.epoch++; this.body.worldToLocal(this.eye.copy(eyeWorld)); }

  private visible(i: number) {
    if (this.seen[i] === this.epoch) return this.seenOk[i] === 1;
    const d = this.sight.direction.fromArray(this.pos, i * 3).sub(this.eye), len = d.length();
    this.sight.origin.copy(this.eye); d.divideScalar(len);
    const h = this.solid.raycastFirst(this.sight, THREE.DoubleSide, 0, len);
    this.seen[i] = this.epoch;
    return !!(this.seenOk[i] = !h || h.distance > len - 0.04 ? 1 : 0);
  }

  /** 跟 film.ts 著色器同一條公式，少了顆粒 */
  spray(spots: Spot[], cm: number, paint: number, size: number) {
    const cone = size / (13 * CM), reach2 = (cm * CM) ** 2, rate = tuning.flow * (13 / cm) ** tuning.nearDense, rough = peelAt(cm);
    const { pos, nrm } = this, last = spots[spots.length - 1];
    let near = 0, nearFilm = 0;
    for (let i = 0; i < this.n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      let add = 0;
      for (const s of spots) {
        const rx = x - s.nozzle.x, ry = y - s.nozzle.y, rz = z - s.nozzle.z, along = rx * s.dir.x + ry * s.dir.y + rz * s.dir.z;
        if (along <= 0.05) continue;
        const r2 = rx * rx + ry * ry + rz * rz, q2 = (r2 - along * along) / (along * cone) ** 2;
        if (q2 > 13) continue;
        const cosv = -(rx * nrm[i * 3] + ry * nrm[i * 3 + 1] + rz * nrm[i * 3 + 2]) / Math.sqrt(r2);
        if (cosv <= 0) continue;
        const f = Math.min(1, cosv / 0.45), g = Math.exp(-0.5 * q2) - 0.0015;
        if (g > 0) add += (s.seconds * rate * g * f * f * (3 - 2 * f) * reach2) / (along * along);
        if (s === last && q2 < 1 && this.visible(i)) { near += g; nearFilm += g * this.film[i]; }
      }
      if (add > 1e-5 && this.visible(i)) {
        add *= 1 + (tuning.thickTake - 1) * THREE.MathUtils.smoothstep(this.film[i], 0.8, 1.4);
        this.peel[i] += (rough - this.peel[i]) * (add / (this.film[i] + add));
        this.film[i] = Math.min(tuning.maxFilm, this.film[i] + add);
        this.wet[i] = Math.min(1, this.wet[i] + add * 5); this.paint[i] = paint;
      }
    }
    this.under = near ? nearFilm / near : 0;
    this.anyWet = tuning.dryTime;
  }

  update(dt: number): DripQuad[] {
    if (this.anyWet <= 0 && !this.list.length) return [];
    this.anyWet -= dt;
    const down = new THREE.Vector3(0, -1, 0).transformDirection(this.body.matrixWorld.clone().invert());
    this.sag(dt, down);
    const quads: DripQuad[] = [];
    this.list = this.list.filter((d) => this.flow(d, dt, down, quads));
    return quads;
  }

  private sag(dt: number, down: THREE.Vector3) {
    const { pos, nrm } = this;
    for (let i = 0; i < this.n; i++) {
      if (this.wet[i] <= 0) continue;
      this.wet[i] = Math.max(0, this.wet[i] - dt / tuning.dryTime);
      const over = this.film[i] - this.limit[i];
      if (over <= 0 || this.wet[i] < 0.35 || this.list.length >= MAX_DRIPS) continue;
      const nd = nrm[i * 3] * down.x + nrm[i * 3 + 1] * down.y + nrm[i * 3 + 2] * down.z, slope = Math.sqrt(Math.max(0, 1 - nd * nd));
      if (slope < 0.3 || Math.random() > dt * tuning.dripChance * slope * (0.25 + over)) continue;
      // 附近的漆一起被這滴帶走，短時間內不會並排長出一整排
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gap2 = tuning.dripGap ** 2;
      for (let j = 0; j < this.n; j++) {
        const d2 = (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2;
        if (d2 < gap2) this.limit[j] = Math.max(this.limit[j], this.film[j] + 1);
      }
      const vol = 0.35 + Math.min(1.6, over) * 0.75 + Math.random() * 0.35;
      this.list.push({
        p: new THREE.Vector3(x, y, z), n: new THREE.Vector3().fromArray(nrm, i * 3), uv: new THREE.Vector2().fromArray(this.uv, i * 2), density: 0,
        vol, vol0: vol, speed: 0, age: (1 - this.wet[i]) * tuning.dryTime, travelled: 0, paint: this.paint[i],
      });
      this.count++; this.born();
    }
  }

  private flow(d: Drip, dt: number, down: THREE.Vector3, quads: DripQuad[]) {
    d.age += dt;
    // 越接近乾，越黏
    const runny = Math.max(0, 1 - d.age / tuning.dryTime);
    let stop = runny <= 0, last: DripQuad | null = null;
    const dir = new THREE.Vector3(), next = new THREE.Vector3(), from = new THREE.Vector3(), ray = new THREE.Ray();
    const slope = dir.copy(down).addScaledVector(d.n, -down.dot(d.n)).length();
    // 先慢後快
    d.speed += (tuning.dripSpeed * slope * (0.35 + d.vol) * runny - d.speed) * (1 - Math.exp(-dt * tuning.dripAccel));
    const size = tuning.dripSize * (0.75 + 0.35 * Math.min(1.5, d.vol0));
    const emit = (a: THREE.Vector3) => {
      const headR = size * (0.8 + 0.2 * Math.min(1, d.vol / d.vol0)), trailR = headR * (0.42 + 0.22 * (d.vol / d.vol0));
      const q: DripQuad = { uv: d.uv.clone(), half: (headR * 1.15 + a.distanceTo(d.p)) * d.density, a: a.clone(), b: d.p.clone(), trailR, trailH: 0.5, headR, headH: 0, paint: d.paint, wet: runny };
      quads.push(q); last = q;
    };
    let left = stop ? 0 : d.speed * dt;
    for (let k = 0; k < 5 && left > 1e-6; k++) {
      const step = Math.min(left, 0.012); left -= step;
      dir.copy(down).addScaledVector(d.n, -down.dot(d.n));
      if (dir.lengthSq() < 0.03) break; // 平放：停在原地等下一次轉車
      next.copy(d.p).addScaledVector(dir.normalize(), step);
      const h = this.onBody(ray.set(next.addScaledVector(d.n, 0.04), from.copy(d.n).negate()));
      if (!h || h.normal.dot(d.n) < 0.2) { stop = true; break; } // 流到邊緣，掛在那裡
      from.copy(d.p); d.p.copy(h.point); d.n.lerp(h.normal, 0.22).normalize(); d.uv.copy(h.uv); d.density = this.texelsPerUnit(h.face);
      d.vol -= step / tuning.dripLength; d.travelled += step;
      emit(from);
      if (d.vol <= 0) { stop = true; break; }
    }
    if (!d.density) return !stop; // 還沒動過就乾了
    if (!last) emit(d.p.clone());
    const q = last! as DripQuad;
    q.headH = 1;
    if (stop) { q.a.copy(d.p); q.trailR = q.headR; q.trailH = 1; q.headH = 0; } // 圓珠留在末端
    return !stop;
  }

  /** 射線打到車殼的哪裡；車窗、飾條這些貼在上面的不算 */
  private onBody(ray: THREE.Ray) {
    const { position: P, normal: N, uv: U } = this.body.geometry.attributes;
    let best: THREE.Intersection | null = null;
    for (const h of this.solid.raycast(ray, THREE.DoubleSide, 0, 0.1)) if (h.face!.a < P.count && (!best || h.distance < best.distance)) best = h as THREE.Intersection;
    if (!best) return null;
    const { a, b, c } = best.face!, v = [a, b, c].map((i) => new THREE.Vector3().fromBufferAttribute(P, i)), w = new THREE.Vector3();
    THREE.Triangle.getBarycoord(best.point, v[0], v[1], v[2], w);
    const normal = THREE.Triangle.getInterpolatedAttribute(N as THREE.BufferAttribute, a, b, c, w, new THREE.Vector3()), uv = THREE.Triangle.getInterpolatedAttribute(U as THREE.BufferAttribute, a, b, c, w, new THREE.Vector2());
    if (normal.dot(ray.direction) > 0) normal.negate();
    return { point: best.point, normal, uv, face: best.face! };
  }

  private texelsPerUnit(f: THREE.Face) {
    const g = this.body.geometry, P = g.attributes.position, U = g.attributes.uv;
    const A = new THREE.Vector3().fromBufferAttribute(P, f.a), b = new THREE.Vector3().fromBufferAttribute(P, f.b).sub(A), c = new THREE.Vector3().fromBufferAttribute(P, f.c).sub(A);
    const ux = U.getX(f.b) - U.getX(f.a), uy = U.getY(f.b) - U.getY(f.a), vx = U.getX(f.c) - U.getX(f.a), vy = U.getY(f.c) - U.getY(f.a);
    // 貼圖比例會隨方向伸縮，抓寬一點；多蓋到的像素會被 3D 距離濾掉
    return Math.min(2, 1.8 * Math.sqrt(Math.abs(ux * vy - uy * vx) / Math.max(1e-9, b.cross(c).length())));
  }
}

/** 車身座標的整車外形，車殼排第一個，頂點編號就跟車殼的幾何一樣 */
function mergeCar(body: THREE.Mesh, car: THREE.Object3D) {
  const inv = body.matrixWorld.clone().invert(), list: THREE.Mesh[] = [body], m = new THREE.Matrix4(), v = new THREE.Vector3();
  car.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== body) list.push(o as THREE.Mesh); });
  const size = (g: THREE.BufferGeometry) => [g.attributes.position.count, g.index ? g.index.count : g.attributes.position.count];
  const [verts, corners] = list.map((o) => size(o.geometry)).reduce((a, b) => [a[0] + b[0], a[1] + b[1]]), pos = new Float32Array(verts * 3), idx = new Uint32Array(corners);
  let at = 0, k = 0;
  for (const o of list) {
    const P = o.geometry.attributes.position, I = o.geometry.index; m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, (at + i) * 3);
    if (I) for (let i = 0; i < I.count; i++) idx[k++] = at + I.getX(i); else for (let i = 0; i < P.count; i++) idx[k++] = at + i;
    at += P.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return new MeshBVH(g);
}
