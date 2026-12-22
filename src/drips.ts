import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { CM, FILM_SIZE, UNDO_STEPS, type Spot } from './film';
import { tuning } from './tuning';

/**
 * 垂流。GPU 貼圖途中不能讀回，所以 CPU 另外記一份稀疏的取樣點，
 * 用同一條公式累積漆量，只拿來判斷「哪裡掛不住了」。
 * 漆滴沿真實車身表面往世界的下方走，轉車就會改變方向。
 */
const SAMPLES = 6000;
export const MAX_DRIPS = 40;

interface Drip {
  p: THREE.Vector3; n: THREE.Vector3; uv: THREE.Vector2; density: number;
  vol: number; vol0: number; speed: number; age: number; travelled: number; paint: number;
}
/** 交給 GPU 畫的一小段：a→b 是痕跡，b 是圓珠 */
export interface DripQuad { uv: THREE.Vector2; half: number; a: THREE.Vector3; b: THREE.Vector3; trailR: number; trailH: number; headR: number; headH: number; paint: number; wet: number }

export class Drips {
  private pos = new Float32Array(SAMPLES * 3); private nrm = new Float32Array(SAMPLES * 3); private uv = new Float32Array(SAMPLES * 2);
  private film = new Float32Array(SAMPLES); private wet = new Float32Array(SAMPLES);
  /** 這點要厚過多少才會（再）流一滴 */
  private limit = new Float32Array(SAMPLES).fill(tuning.sagAt);
  private paint = new Uint8Array(SAMPLES);
  private seen = new Int32Array(SAMPLES).fill(-1); private seenOk = new Uint8Array(SAMPLES);
  private epoch = 0; private eye = new THREE.Vector3();
  private list: Drip[] = [];
  private anyWet = 0;
  private ray = new THREE.Raycaster();
  private probe: THREE.Mesh;
  /** 流過的滴數，結算用 */
  count = 0;

  constructor(private body: THREE.Mesh, private car: THREE.Object3D, private born: () => void) {
    this.ray.firstHitOnly = true;
    // 同一份幾何、沒有變換 → 直接在車身座標打射線
    this.probe = new THREE.Mesh(body.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.probe.raycast = body.raycast;
    this.scatter();
    this.solid = this.mergeCar();
  }

  get active() { return this.list.length; }

  clear() {
    this.film.fill(0); this.wet.fill(0); this.limit.fill(tuning.sagAt); this.list = []; this.count = 0; this.anyWet = 0; this.saves = [];
  }

  // ---------- 復原 ----------
  private saves: { film: Float32Array; wet: Float32Array; limit: Float32Array; paint: Uint8Array; list: Drip[]; count: number }[] = [];
  save() {
    if (this.saves.length >= UNDO_STEPS) this.saves.shift();
    const list = this.list.map((d) => ({ ...d, p: d.p.clone(), n: d.n.clone(), uv: d.uv.clone() }));
    this.saves.push({ film: this.film.slice(), wet: this.wet.slice(), limit: this.limit.slice(), paint: this.paint.slice(), list, count: this.count });
  }
  undo() {
    const s = this.saves.pop();
    if (s) { Object.assign(this, s); this.anyWet = tuning.dryTime; }
  }
  get undoable() { return this.saves.length; }

  // ---------- 哪些地方噴得到（評分用） ----------
  /** 整台車合成一份幾何，射線只打一次 */
  private solid: MeshBVH;
  private reach = new Uint8Array(SAMPLES); private reachDone = 0;
  private mergeCar() {
    const inv = this.body.matrixWorld.clone().invert(), geos: THREE.BufferGeometry[] = [];
    this.car.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, g = new THREE.BufferGeometry();
      g.setAttribute('position', (src.attributes.position as THREE.BufferAttribute).clone());
      geos.push(g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
    });
    return new MeshBVH(mergeGeometries(geos)!);
  }
  /** 分批算：從平視到俯視繞一圈，這個點有沒有正面露出來；要翻到車底才看得到的不計分 */
  surveyReach(budget: number) {
    const ray = new THREE.Ray(), d = ray.direction, n = new THREE.Vector3();
    for (const end = Math.min(SAMPLES, this.reachDone + budget); this.reachDone < end; this.reachDone++) {
      const i = this.reachDone; n.fromArray(this.nrm, i * 3);
      search: for (const el of [0.2, 0.7, 1.1]) for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2; d.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
        if (d.dot(n) < 0.5) continue;
        ray.origin.fromArray(this.pos, i * 3).addScaledVector(n, 0.002);
        if (!this.solid.raycastFirst(ray, THREE.DoubleSide)) { this.reach[i] = 1; break search; }
      }
    }
    return this.reachDone >= SAMPLES;
  }
  /** 噴得到的取樣點在漆膜貼圖裡的位移 */
  scorePoints() {
    this.surveyReach(SAMPLES);
    const out: number[] = [], S = FILM_SIZE;
    for (let i = 0; i < SAMPLES; i++) if (this.reach[i]) out.push((Math.floor(this.uv[i * 2 + 1] * S) * S + Math.floor(this.uv[i * 2] * S)) * 4);
    return out;
  }

  /** 依面積均勻撒點（固定種子，每次一樣） */
  private scatter() {
    const g = this.body.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, idx = g.index!;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), tris = idx.count / 3, acc = new Float64Array(tris);
    let total = 0;
    for (let t = 0; t < tris; t++) {
      a.fromBufferAttribute(P, idx.getX(t * 3)); b.fromBufferAttribute(P, idx.getX(t * 3 + 1)).sub(a); c.fromBufferAttribute(P, idx.getX(t * 3 + 2)).sub(a);
      acc[t] = total += b.cross(c).length();
    }
    let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0, t = 0; i < SAMPLES; i++) {
      const at = ((i + rnd()) / SAMPLES) * total;
      while (t < tris - 1 && acc[t] < at) t++;
      const r = Math.sqrt(rnd()), s = rnd(), w = [1 - r, r * (1 - s), r * s];
      for (let k = 0; k < 3; k++) {
        const v = idx.getX(t * 3 + k);
        for (let d = 0; d < 3; d++) { this.pos[i * 3 + d] += P.getComponent(v, d) * w[k]; this.nrm[i * 3 + d] += N.getComponent(v, d) * w[k]; }
        for (let d = 0; d < 2; d++) this.uv[i * 2 + d] += U.getComponent(v, d) * w[k];
      }
    }
  }

  /** 視角變了，遮擋要重新判斷 */
  viewChanged(eyeWorld: THREE.Vector3) { this.epoch++; this.eye.copy(eyeWorld); }

  private visible(i: number) {
    if (this.seen[i] === this.epoch) return this.seenOk[i] === 1;
    const q = new THREE.Vector3().fromArray(this.pos, i * 3).applyMatrix4(this.body.matrixWorld), d = q.sub(this.eye), len = d.length();
    this.ray.set(this.eye, d.divideScalar(len)); this.ray.far = len;
    const h = this.ray.intersectObject(this.car, true)[0];
    this.seen[i] = this.epoch;
    return !!(this.seenOk[i] = !h || h.distance > len - 0.04 ? 1 : 0);
  }

  /** 跟 film.ts 著色器同一條公式，少了顆粒 */
  spray(spots: Spot[], cm: number, paint: number) {
    const cone = tuning.coneSize / (13 * CM), reach2 = (cm * CM) ** 2, rate = tuning.flow * (13 / cm) ** tuning.nearDense;
    const { pos, nrm } = this;
    for (let i = 0; i < SAMPLES; i++) {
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
      }
      if (add > 1e-5 && this.visible(i)) {
        add *= 1 + (tuning.thickTake - 1) * THREE.MathUtils.smoothstep(this.film[i], 0.8, 1.4);
        this.film[i] = Math.min(tuning.maxFilm, this.film[i] + add);
        this.wet[i] = Math.min(1, this.wet[i] + add * 5); this.paint[i] = paint;
      }
    }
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
    for (let i = 0; i < SAMPLES; i++) {
      if (this.wet[i] <= 0) continue;
      this.wet[i] = Math.max(0, this.wet[i] - dt / tuning.dryTime);
      const over = this.film[i] - this.limit[i];
      if (over <= 0 || this.wet[i] < 0.35 || this.list.length >= MAX_DRIPS) continue;
      const nd = nrm[i * 3] * down.x + nrm[i * 3 + 1] * down.y + nrm[i * 3 + 2] * down.z, slope = Math.sqrt(Math.max(0, 1 - nd * nd));
      if (slope < 0.3 || Math.random() > dt * tuning.dripChance * slope * (0.25 + over)) continue;
      // 附近的漆一起被這滴帶走，短時間內不會並排長出一整排
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gap2 = tuning.dripGap ** 2;
      for (let j = 0; j < SAMPLES; j++) {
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
    const dir = new THREE.Vector3(), next = new THREE.Vector3(), from = new THREE.Vector3();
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
      this.ray.set(next.addScaledVector(d.n, 0.04), from.copy(d.n).negate()); this.ray.far = 0.1;
      const h = this.ray.intersectObject(this.probe)[0];
      if (!h || !h.uv || !h.normal || h.normal.dot(d.n) < 0.2) { stop = true; break; } // 流到邊緣，掛在那裡
      from.copy(d.p); d.p.copy(h.point); d.n.lerp(h.normal, 0.22).normalize(); d.uv.copy(h.uv); d.density = this.texelsPerUnit(h.face!);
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

  private texelsPerUnit(f: THREE.Face) {
    const g = this.body.geometry, P = g.attributes.position, U = g.attributes.uv;
    const A = new THREE.Vector3().fromBufferAttribute(P, f.a), b = new THREE.Vector3().fromBufferAttribute(P, f.b).sub(A), c = new THREE.Vector3().fromBufferAttribute(P, f.c).sub(A);
    const ux = U.getX(f.b) - U.getX(f.a), uy = U.getY(f.b) - U.getY(f.a), vx = U.getX(f.c) - U.getX(f.a), vy = U.getY(f.c) - U.getY(f.a);
    // 貼圖比例會隨方向伸縮，抓寬一點；多蓋到的像素會被 3D 距離濾掉
    return Math.min(2, 1.8 * Math.sqrt(Math.abs(ux * vy - uy * vx) / Math.max(1e-9, b.cross(c).length())));
  }
}
