import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { CM, GATHER, MIST, NOOK, UNDO_STEPS, WRAP, grip, peelAt, type Spot } from './film';
import { canAt, nearestCan, paletteOf, type Can } from './cans';
import { opacity } from './coat';
import { isLoose } from './skin';
import { tuning } from './tuning';

/** 鏡頭從水平往下看幾度 */
export const TILT = 9;
/**
 * 取樣點與垂流。噴漆途中不能讀回 GPU 貼圖，所以 CPU 另外記一份稀疏的取樣點，
 * 用同一條公式累積漆量，拿來算進度、判斷「哪裡掛不住了」。
 * 取樣點涵蓋整台車轉得到的每一塊漆面，進度和評分都看全部的點，沒噴到就是沒噴到。
 * 漆滴沿真實車身表面往世界的下方走，轉車就會改變方向。
 */
const SCATTER = 6000;
/** 濕度低於這裡，漆就掛得住了（乾掉前最後兩秒） */
export const SET = 1 / 3;
export const MAX_DRIPS = 40;

interface Drip {
  p: THREE.Vector3; n: THREE.Vector3; uv: THREE.Vector2; density: number;
  vol: number; vol0: number; speed: number; age: number; travelled: number; paint: number;
}
/** 交給 GPU 畫的一小段：a→b 是痕跡，b 是圓珠 */
export interface DripQuad { uv: THREE.Vector2; half: number; a: THREE.Vector3; b: THREE.Vector3; trailR: number; trailH: number; headR: number; headH: number; paint: number; wet: number }
const FIELDS = ['film', 'wet', 'peel', 'limit', 'primer', 'clear', 'share', 'coat'] as const;
type Field = (typeof FIELDS)[number];

export class Drips {
  /** 取樣點：依面積均勻撒在所有會上漆的零件上，只留轉得到的。車窗底下、車內、車底玩家看不到，不算 */
  pos = new Float32Array(0); nrm = new Float32Array(0); uv = new Float32Array(0); n = 0;
  film = new Float32Array(0); wet = new Float32Array(0); peel = new Float32Array(0); primer = new Float32Array(0);
  /** 最上層是哪一罐、那一罐佔了多少（不到 1 就是兩色混在一起） */
  paint = new Uint8Array(0); share = new Float32Array(0);
  /** 被膠帶蓋住的點 */
  mask = new Uint8Array(0);
  /** 這點要厚過多少才會（再）流一滴 */
  private limit = new Float32Array(0); clear = new Float32Array(0);
  /** 還沒乾的那一層有多厚。會流的只有這一層，底下乾掉的漆再厚也不算 */
  coat = new Float32Array(0);
  private seen = new Int32Array(0); private seenOk = new Float32Array(0);
  private epoch = 0; private eye = new THREE.Vector3(); private sight = new THREE.Ray();
  private list: Drip[] = []; private anyWet = 0; body!: THREE.Mesh; private skin!: THREE.BufferGeometry;
  /** 整台車合成一份外形，射線只打一次（車身座標）。漆面的頂點排在最前面 */
  solid!: MeshBVH;
  /** 流過的滴數，結算用 */
  count = 0;
  /** 噴槍正下方：漆膜多厚、還濕的那層多厚；這一格有沒有噴到東西 */
  under = 0; fresh = 0; landed = false;
  /** 出廠車漆抓得住漆（1），素金屬抓不太住 */
  grip = 0.62;

  constructor(private born: () => void) {}

  /** 換一台車。要算一陣子，所以切成小段：每次 yield 都可以先去畫一格。全部跑完才能噴 */
  *load(body: THREE.Mesh, skin: THREE.BufferGeometry, car: THREE.Object3D) {
    this.body = body; this.skin = skin; this.n = 0; this.free = [...(skin.userData.loose ?? [])]; this.solid = mergeCar(body, skin, car, this.free); yield;
    yield* this.scatter();
    const n = (this.n = this.uv.length / 2); for (const k of FIELDS) this[k] = new Float32Array(n);
    this.paint = new Uint8Array(n); this.mask = new Uint8Array(n); this.seen = new Int32Array(n).fill(-1); this.seenOk = new Float32Array(n);
    this.reset();
  }
  private probe = new THREE.Ray(); private toBody = new THREE.Matrix4();
  /** 世界座標的射線打到車的距離；沒打到是 null */
  hit(ray: THREE.Ray) { return this.solid.raycastFirst(this.probe.copy(ray).applyMatrix4(this.toBody.copy(this.body.matrixWorld).invert()), THREE.DoubleSide)?.distance ?? null; }
  /** 打到漆面的哪一點（車身座標、法線、貼圖座標）；打到車窗、輪子是 null */
  touch(ray: THREE.Ray) {
    const h = this.solid.raycastFirst(this.probe.copy(ray).applyMatrix4(this.toBody.copy(this.body.matrixWorld).invert()), THREE.DoubleSide); if (!h) return null;
    const on = h.face!.a < this.skin.attributes.position.count, p = h.point.clone(), n = h.face!.normal.clone(); if (n.dot(this.probe.direction) > 0) n.negate();
    if (on) { const { a, b, c } = h.face!, P = this.skin.attributes.position, N = this.skin.attributes.normal, w = new THREE.Vector3(), v = [a, b, c].map((i) => new THREE.Vector3().fromBufferAttribute(P, i)); if (THREE.Triangle.getBarycoord(p, v[0], v[1], v[2], w)) { const q = THREE.Triangle.getInterpolatedAttribute(N as THREE.BufferAttribute, a, b, c, w, new THREE.Vector3()).normalize(); if (q.dot(n) > 0) n.copy(q); } }
    return { p, n, on };
  }

  /** 車殼的範圍（車身座標） */
  get bounds() { const g = this.body.geometry; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox!; }
  private free: [number, number][] = [];
  /** 貼膠帶走的那一面：車殼、車燈、水箱罩、車窗都算，尾翼和輪子不算。on 是漆面，under 是外面還架著別的東西 */
  lay(from: THREE.Vector3, dir: THREE.Vector3, far = Infinity) {
    let first: THREE.Intersection | null = null, skin: THREE.Intersection | null = null; const count = this.skin.attributes.position.count;
    for (const q of this.solid.raycast(this.sight.set(from, dir), THREE.DoubleSide, 0, far)) { const h = q as THREE.Intersection, a = h.face!.a; if (h.face!.normal.dot(dir) > -0.02 || this.free.some(([i, j]) => a >= i && a < j)) continue; if (!first || h.distance < first.distance) first = h; if (a < count && (!skin || h.distance < skin.distance)) skin = h; }
    // 架在車殼外面的東西（備胎、車頂燈）不算，膠帶從底下過；貼在車殼上的車燈、車窗才算
    const best = first && skin && skin.distance - first.distance > 0.03 && skin.distance - first.distance < 0.5 ? skin : first;
    return best && { p: best.point.clone(), n: best.face!.normal.clone(), on: best.face!.a < count, under: best !== first };
  }

  get active() { return this.list.length; }
  reset() { this.told.clear(); for (const k of FIELDS) this[k].fill(0); this.share.fill(1); this.limit.fill(tuning.sagAt); this.list = []; this.count = 0; this.under = this.fresh = 0; this.anyWet = 0; this.left = 0; this.saves = []; }

  // ---------- 復原 ----------
  private saves: { f: Record<Field, Float32Array>; paint: Uint8Array<ArrayBuffer>; list: Drip[]; count: number }[] = [];
  save() {
    if (this.saves.length >= UNDO_STEPS) this.saves.shift();
    this.saves.push({ f: Object.fromEntries(FIELDS.map((k) => [k, this[k].slice()])) as Record<Field, Float32Array>, paint: new Uint8Array(this.paint), list: this.list.map((d) => ({ ...d, p: d.p.clone(), n: d.n.clone(), uv: d.uv.clone() })), count: this.count });
  }
  undo() { const s = this.saves.pop(); if (!s) return; Object.assign(this, s.f); this.paint = s.paint; this.list = s.list; this.count = s.count; this.anyWet = tuning.dryTime; this.left = this.wettest() * tuning.dryTime; }
  private wettest() { let w = 0; for (let i = 0; i < this.n; i++) if (this.wet[i] > w) w = this.wet[i]; return w; }
  forget() { this.saves = []; }
  get undoable() { return this.saves.length; }

  // ---------- 進度 ----------
  /** 整台車看起來蓋住了多少（0..1）。貼著膠帶的地方先不算 */
  progress() { let sum = 0, n = 0; for (let i = 0; i < this.n; i++) if (!this.spared(i)) { n++; sum += opacity(this.film[i]); } return n ? sum / n : 0; }
  /** 貼過膠帶、故意留著底色的點。撕掉之後也不算漏噴 */
  keep: Uint8Array | null = null;
  /** 這一點不用噴：現在貼著、或之前貼過膠帶，而且底下沒有漆。已經噴好的地方貼上膠帶照樣算，數字才不會倒退 */
  private spared(i: number) { return !!(this.mask[i] || this.keep?.[i]) && this.film[i] < tuning.tooThin; }
  /** 還露底的點 */
  bare(i: number) { return !this.mask[i] && !this.keep?.[i] && this.film[i] < tuning.tooThin * 0.85; }
  /** 從哪個方向看過去，看得到最多沒噴到的地方。回傳車該轉到的角度和那一塊的中心 */
  private told = new Set<number>();
  findMiss() {
    const todo: number[] = []; for (let i = 0; i < this.n; i++) if (this.bare(i)) todo.push(i);
    if (todo.length < this.n * 0.004) return null; if (this.told.size > 900) this.told.clear();
    // 先找漏噴最密的那一塊，再找看那一塊看得最清楚的角度。鏡頭只管一塊，不會停在兩塊中間
    const step = Math.max(1, Math.floor(todo.length / 420)), few = todo.filter((_, k) => k % step === 0), n = new THREE.Vector3(), p = new THREE.Vector3(), near = (i: number, j: number) => Math.hypot(this.pos[i * 3] - this.pos[j * 3], this.pos[i * 3 + 1] - this.pos[j * 3 + 1], this.pos[i * 3 + 2] - this.pos[j * 3 + 2]) < 0.17;
    let seed = few[0], most = 0; for (const i of few) { let c = 0; for (const j of few) if (near(i, j)) c++; if (this.told.has(i)) c *= 0.15; if (c > most) { most = c; seed = i; } }
    const pick = few.filter((i) => near(i, seed)); let best = 0, out: { yaw: number; pitch: number; at: THREE.Vector3 } | null = null;
    for (let pitch = tuning.pitchMin + 4; pitch <= tuning.pitchMax; pitch += 14) for (let yaw = 0; yaw < 360; yaw += 24) {
      const d = this.eyeDir(yaw, pitch), at = new THREE.Vector3(); let got = 0;
      for (const i of pick) {
        const f = n.fromArray(this.nrm, i * 3).dot(d); if (f < 0.12) continue;
        p.fromArray(this.pos, i * 3); if (this.solid.raycastFirst(this.sight.set(p.clone().addScaledVector(n, 0.004), d), THREE.DoubleSide)) continue;
        got += f; at.addScaledVector(p, f);
      }
      if (got > best) { best = got; out = { yaw, pitch, at: at.divideScalar(got) }; }
    }
    for (const i of pick) this.told.add(i); // 剛剛帶去看過的先往後排，下次換別的地方
    return out && { ...out, left: todo.length / this.n };
  }
  /** 車轉到這個角度時，鏡頭在車身座標的哪個方向 */
  /** 車轉到哪個角度，最正對這個方向 */
  facing(n: THREE.Vector3) { let best = -9, out = { yaw: 0, pitch: 20 }; for (let yaw = -180; yaw < 180; yaw += 15) for (let pitch = tuning.pitchMin; pitch <= tuning.pitchMax; pitch += 10) { const d = this.eyeDir(yaw, pitch).dot(n); if (d > best + 1e-4) { best = d; out = { yaw, pitch }; } } return out; }
  private eyeDir(yaw: number, pitch: number) { const T = (TILT * Math.PI) / 180, D = Math.PI / 180; return new THREE.Vector3(0, Math.sin(T), Math.cos(T)).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch * D, yaw * D, 0, 'XYZ')).invert()); }
  /** 改用貼圖上真正的漆膜（Film.gather），畫面跟計分就是同一份資料 */
  /** 車上有多少是這個顏色（0..1）。金油看有沒有蓋到。keep 是貼膠帶故意留的 */
  shareOf(can: number, clear: boolean, keep: Uint8Array | null) { let n = 0, on = 0; for (let i = 0; i < this.n; i++) { if (this.mask[i] || keep?.[i]) continue; n++; if (clear ? this.clear[i] > 0.12 : this.paint[i] === can && this.film[i] > tuning.tooThin) on++; } return n ? on / n : 0; }
  /** 取樣點換成真正的漆膜。wet：濕度也換（噴到一半只校正厚度，乾燥照原本的倒數） */
  sync(d: Float32Array, wet = true) { for (let i = 0; i < this.n; i++) { const o = i * GATHER; this.film[i] = d[o]; if (wet) this.wet[i] = d[o + 1]; this.peel[i] = d[o + 2]; this.primer[i] = d[o + 8]; this.clear[i] = d[o + 10] * 2; } }
  /** 讀檔之後：從貼圖上的顏色認出每一點是哪一罐 */
  recolor(d: Float32Array) { for (let i = 0; i < this.n; i++) if (d[i * GATHER] > 0.05) { const o = i * GATHER, q = nearestCan(d[o + 4], d[o + 5], d[o + 6]); this.paint[i] = Math.max(0, q.can); } }
  /** 垂直往車身看的那些點平均多厚：太薄、太厚各佔多少 */
  spread() { let n = 0, thin = 0, thick = 0; for (let i = 0; i < this.n; i++) if (!this.spared(i)) { n++; if (this.film[i] < tuning.tooThin) thin++; else if (this.film[i] > tuning.tooThick) thick++; } return n ? { thin: thin / n, thick: thick / n } : { thin: 1, thick: 0 }; }
  /** 整台車的漆面摘要，計分用。keep：故意貼膠帶留著底色的點 */
  summary(keep: Uint8Array | null, coat: string) {
    let n = 0, cover = 0, thin = 0, thick = 0, peel = 0, wet = 0, muddy = 0, clear = 0; const mix: Record<string, number> = {}, r = (v: number) => Math.round(v * 1000) / 1000;
    for (let i = 0; i < this.n; i++) {
      const f = this.film[i]; if (f > 0.25) { wet++; peel += this.peel[i]; if (this.share[i] < 0.75) muddy++; const id = canAt(this.paint[i]).id; mix[id] = (mix[id] ?? 0) + 1; } if (this.clear[i] > 0.12) clear++;
      if (keep?.[i] && f < tuning.tooThin) continue; n++; cover += opacity(f); if (f < tuning.tooThin) thin++; else if (f > tuning.tooThick) thick++;
    }
    n ||= 1; const w = wet || 1; for (const k in mix) mix[k] = r(mix[k] / w); return { cover: r(cover / n), thin: r(thin / n), thick: r(thick / n), peel: r(peel / w), muddy: r(muddy / w), clear: r(clear / (this.n || 1)), coat, mix };
  }
  dryNow() { this.wet.fill(0); this.coat.fill(0); this.limit.fill(tuning.sagAt); this.anyWet = 0; this.left = 0; this.list = []; }

  /** 依面積均勻撒點（固定種子，每次一樣），再剔除怎麼轉都看不到的 */
  private *scatter() {
    const g = this.skin, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, idx = g.index!;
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
    // 正上方緊貼著車窗、黑車頂的就不用再試了，一條射線解決。距離抓寬會誤刪尾燈、輪拱旁邊看得到的點。最薄的貼片只高 0.002，要從更低的地方往上看
    if (this.solid.raycastFirst(this.sight.set(this.sight.origin.copy(p).addScaledVector(n, 0.001), n), THREE.DoubleSide, 0, 0.007)) return false;
    this.sight.origin.copy(p).addScaledVector(n, 0.002); // 比車窗貼片（0.004）低，壓在窗下的才會被擋住
    const open = (d: THREE.Vector3) => d.dot(n) >= 0.38 && !this.solid.raycastFirst(this.sight.set(this.sight.origin, d), THREE.DoubleSide);
    // 最正對的方向先試，看得到的點幾乎都一次就過
    let best = looks[0];
    for (const d of looks) if (d.dot(n) > best.dot(n)) best = d;
    return open(best) || looks.some((d) => d !== best && open(d));
  }

  /** 視角變了，遮擋要重新判斷 */
  viewChanged(eyeWorld: THREE.Vector3) { this.epoch++; this.body.worldToLocal(this.eye.copy(eyeWorld)); }
  /** 1 看得到、0 看不到；只被擋住一點點的死角，漆霧飄得進去 */
  private visible(i: number) {
    if (this.seen[i] === this.epoch) return this.seenOk[i];
    const d = this.sight.direction.fromArray(this.pos, i * 3).sub(this.eye), len = d.length(); this.sight.origin.copy(this.eye); d.divideScalar(len);
    const h = this.solid.raycastFirst(this.sight, THREE.DoubleSide, 0, len); this.seen[i] = this.epoch;
    return (this.seenOk[i] = !h || h.distance > len - 0.04 ? 1 : h.distance > len - NOOK ? MIST : 0);
  }

  /** 跟 film.ts 著色器同一條公式，少了顆粒 */
  spray(spots: Spot[], cm: number, can: Can, size: number) {
    const cone = size / (13 * CM), reach2 = (cm * CM) ** 2, rate = tuning.flow * (13 / cm) ** tuning.nearDense, rough = peelAt(cm), id = paletteOf(can), seal = (can.clear ?? 0) * 2, clear = can.kind === 'clear', { pos, nrm } = this, last = spots[spots.length - 1];
    let near = 0, nearFilm = 0, nearCoat = 0; this.landed = false; const thick = (v: number) => 1 + (tuning.thickTake - 1) * THREE.MathUtils.smoothstep(v, 0.8, 1.4); // 越厚越難再疊上去
    for (let i = 0; i < this.n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let raw = 0;
      for (const s of spots) {
        const rx = x - s.nozzle.x, ry = y - s.nozzle.y, rz = z - s.nozzle.z, along = rx * s.dir.x + ry * s.dir.y + rz * s.dir.z; if (along <= 0.05) continue;
        const r2 = rx * rx + ry * ry + rz * rz, q2 = (r2 - along * along) / (along * cone) ** 2; if (q2 > 13) continue;
        const cosv = -(rx * nrm[i * 3] + ry * nrm[i * 3 + 1] + rz * nrm[i * 3 + 2]) / Math.sqrt(r2); if (cosv <= WRAP) continue;
        const f = Math.min(1, (cosv - WRAP) / (0.45 - WRAP)), g = Math.exp(-0.5 * q2) - 0.0015;
        if (g > 0) raw += (s.seconds * rate * g * f * f * (3 - 2 * f) * reach2) / (along * along);
        if (s === last && q2 < 1 && !this.mask[i] && this.visible(i) === 1) { near += g; nearFilm += g * this.film[i]; nearCoat += g * this.coat[i]; }
      }
      if (raw <= 1e-5) continue;
      raw *= this.visible(i); if (raw <= 1e-5) continue; this.landed = true; if (this.mask[i]) continue;
      if (clear) { this.clear[i] = Math.min(2, this.clear[i] + raw * thick(this.clear[i])); this.coat[i] = Math.min(tuning.maxFilm, this.coat[i] + raw * tuning.clearHeavy * thick(this.coat[i])); this.wet[i] = Math.min(1, this.wet[i] + raw * 5); this.peel[i] += (rough - this.peel[i]) * (1 - Math.exp(-raw * 3)) * 0.8; continue; }
      const hold = grip(this.primer[i], this.film[i], this.grip); let add = raw * thick(this.film[i]) * hold, coat = raw * thick(this.coat[i]) * hold;
      const over = 1 - Math.exp(-raw * (can.kind === 'primer' ? 6 : 4.5)); if (can.kind === 'primer') { add *= 0.7; coat *= 0.7; this.primer[i] = Math.min(1, this.primer[i] + raw * 1.5); } if (can.kind === 'candy') { add *= 0.5; coat *= 0.5; }
      if (this.film[i] < 0.05 || can.kind === 'candy') { this.paint[i] = id; this.share[i] = 1; } else if (this.paint[i] === id) this.share[i] += (1 - this.share[i]) * over;
      else { this.share[i] *= 1 - over; if (this.share[i] < 0.5) { this.share[i] = 1 - this.share[i]; this.paint[i] = id; } }
      this.peel[i] += (rough - this.peel[i]) * (add / (this.film[i] + add)); this.film[i] = Math.min(tuning.maxFilm, this.film[i] + add); this.coat[i] = Math.min(tuning.maxFilm, this.coat[i] + coat); this.wet[i] = Math.min(1, this.wet[i] + coat * 5); this.clear[i] += (seal - this.clear[i]) * over;
    }
    this.under = near ? nearFilm / near : 0; this.fresh = near ? nearCoat / near : 0; this.anyWet = tuning.dryTime + 0.3;
  }

  /** 再幾秒全乾；0 = 乾了 */
  left = 0;
  update(dt: number): DripQuad[] {
    if (this.anyWet <= 0 && !this.list.length) { this.left = 0; return []; }
    this.anyWet -= dt;
    const down = new THREE.Vector3(0, -1, 0).transformDirection(this.body.matrixWorld.clone().invert());
    this.sag(dt, down);
    const quads: DripQuad[] = [];
    this.list = this.list.filter((d) => this.flow(d, dt, down, quads));
    return quads;
  }

  private sag(dt: number, down: THREE.Vector3) {
    const { pos, nrm } = this; let wettest = 0; for (const d of this.list) wettest = Math.max(wettest, 1 - d.age / tuning.dryTime);
    for (let i = 0; i < this.n; i++) {
      if (this.wet[i] <= 0) continue;
      const wet = (this.wet[i] = Math.max(0, this.wet[i] - dt / tuning.dryTime)); if (wet > wettest) wettest = wet;
      if (wet < SET) { this.coat[i] = 0; this.limit[i] = tuning.sagAt; continue; } // 表面乾了就掛得住，下一層重新算
      const over = this.coat[i] - this.limit[i];
      if (over <= 0 || this.list.length >= MAX_DRIPS) continue;
      const nd = nrm[i * 3] * down.x + nrm[i * 3 + 1] * down.y + nrm[i * 3 + 2] * down.z, slope = Math.sqrt(Math.max(0, 1 - nd * nd));
      if (slope < 0.3 || Math.random() > dt * tuning.dripChance * slope * (0.25 + over)) continue;
      // 附近的漆一起被這滴帶走，短時間內不會並排長出一整排
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gap2 = tuning.dripGap ** 2;
      for (let j = 0; j < this.n; j++) {
        const d2 = (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2;
        if (d2 < gap2) this.limit[j] = Math.max(this.limit[j], this.coat[j] + 1);
      }
      const vol = 0.35 + Math.min(1.6, over) * 0.75 + Math.random() * 0.35;
      this.list.push({
        p: new THREE.Vector3(x, y, z), n: new THREE.Vector3().fromArray(nrm, i * 3), uv: new THREE.Vector2().fromArray(this.uv, i * 2), density: 0,
        vol, vol0: vol, speed: 0, age: (1 - this.wet[i]) * tuning.dryTime, travelled: 0, paint: this.paint[i],
      });
      this.count++; this.born();
    }
    this.left = wettest * tuning.dryTime;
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
    const { position: P, normal: N, uv: U } = this.skin.attributes;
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
    const g = this.skin, P = g.attributes.position, U = g.attributes.uv;
    const A = new THREE.Vector3().fromBufferAttribute(P, f.a), b = new THREE.Vector3().fromBufferAttribute(P, f.b).sub(A), c = new THREE.Vector3().fromBufferAttribute(P, f.c).sub(A);
    const ux = U.getX(f.b) - U.getX(f.a), uy = U.getY(f.b) - U.getY(f.a), vx = U.getX(f.c) - U.getX(f.a), vy = U.getY(f.c) - U.getY(f.a);
    // 貼圖比例會隨方向伸縮，抓寬一點；多蓋到的像素會被 3D 距離濾掉
    return Math.min(2, 1.8 * Math.sqrt(Math.abs(ux * vy - uy * vx) / Math.max(1e-9, b.cross(c).length())));
  }
}

/** 一個點接到多少漆：跟 spray 同一條公式，不管遮擋 */
export function fall(p: ArrayLike<number>, n: ArrayLike<number>, i: number, spots: Spot[], cm: number, size: number) {
  const cone = size / (13 * CM), reach2 = (cm * CM) ** 2, rate = tuning.flow * (13 / cm) ** tuning.nearDense; let raw = 0;
  for (const s of spots) {
    const x = p[i] - s.nozzle.x, y = p[i + 1] - s.nozzle.y, z = p[i + 2] - s.nozzle.z, along = x * s.dir.x + y * s.dir.y + z * s.dir.z; if (along <= 0.05) continue;
    const r2 = x * x + y * y + z * z, q2 = (r2 - along * along) / (along * cone) ** 2; if (q2 > 13) continue; const cosv = -(x * n[i] + y * n[i + 1] + z * n[i + 2]) / Math.sqrt(r2); if (cosv <= 0) continue;
    raw += (s.seconds * rate * Math.exp(-0.5 * q2) * Math.min(1, cosv * 2) * reach2) / (along * along);
  }
  return raw;
}
/** 車身座標的整車外形，車殼排第一個，頂點編號就跟車殼的幾何一樣 */
function mergeCar(body: THREE.Mesh, skin: THREE.BufferGeometry, car: THREE.Object3D, loose: [number, number][]) {
  const inv = body.matrixWorld.clone().invert(), first = new THREE.Mesh(skin), list: THREE.Mesh[] = [first], m = new THREE.Matrix4(), v = new THREE.Vector3(); first.matrixWorld.copy(body.matrixWorld);
  car.traverse((o) => { if (o !== body && (o as THREE.Mesh).isMesh && !o.userData.coat && !o.userData.ghost && o.visible) list.push(o as THREE.Mesh); });
  const size = (g: THREE.BufferGeometry) => [g.attributes.position.count, g.index ? g.index.count : g.attributes.position.count];
  const [verts, corners] = list.map((o) => size(o.geometry)).reduce((a, b) => [a[0] + b[0], a[1] + b[1]]), pos = new Float32Array(verts * 3), idx = new Uint32Array(corners);
  let at = 0, k = 0;
  for (const o of list) {
    const P = o.geometry.attributes.position, I = o.geometry.index; m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, (at + i) * 3);
    if (I) for (let i = 0; i < I.count; i++) idx[k++] = at + I.getX(i); else for (let i = 0; i < P.count; i++) idx[k++] = at + i;
    if (isLoose(o)) loose.push([at, at + P.count]);
    at += P.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return new MeshBVH(g);
}
