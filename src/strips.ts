import * as THREE from 'three';
import { fall, type Drips } from './drips';
import { colorOf, type Can } from './cans';
import { TEXT } from './text';
import { MAX_KNOTS, type Film, type Spot, type Strip } from './film';

/**
 * 遮蓋膠帶。玩家自己貼的、快速圖樣給的，都是同一種東西：沿著車殼表面的一串點加寬度。
 * 貼住的地方噴不到漆，撕掉就露出原本的顏色。
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), D = Math.PI / 180;
/** 從 g 方向看過去的一條直帶：a 寬度方向、c 位置、l 走的方向 */
interface Line { a: THREE.Vector3; c: number; w: number; l: THREE.Vector3; from: number; to: number; g: THREE.Vector3 }
/** 從前保桿下緣沿著車頂貼到後保桿下緣：離中線多遠 */
interface Over { over: number; w: number }
/** 繞車身一圈，左右各一條，在車頭車尾正中間接起來。belt 多高、band 整組的半寬、lines 裡面每一條離中間多遠和它的半寬 */
interface Belt { belt: number; band: number; lines: [number, number][] }
type Lay = Line | Over | Belt;
const top = (over: number, w: number): Over => ({ over, w });
const slash = (c: number, w: number, deg: number): Line => ({ a: V(Math.cos(deg * D), 0, Math.sin(deg * D)), c, w, l: V(-Math.sin(deg * D), 0, Math.cos(deg * D)), from: -0.75, to: 0.75, g: V(0, 1, 0) });
const cross = (x: number, w: number): Line => ({ a: V(1, 0, 0), c: x, w, l: V(0, 0, 1), from: -0.45, to: 0.45, g: V(0, 1, 0) });
/** 快速圖樣。roof 是車頂高度，腰線照車高放 */
export const PATTERNS: { id: string; name: string; make(roof: number): Lay[] }[] = [
  { id: 'twin', name: TEXT.tapes.twin, make: () => [top(0.095, 0.06), top(-0.095, 0.06)] },
  { id: 'centre', name: TEXT.tapes.centre, make: () => [top(0, 0.13), top(0.2, 0.022), top(-0.2, 0.022)] },
  { id: 'slash', name: TEXT.tapes.slash, make: () => [slash(0.62, 0.075, 28), slash(0.42, 0.045, 28), slash(0.28, 0.022, 28)] },
  { id: 'offset', name: TEXT.tapes.offset, make: () => [top(0.15, 0.1), top(0.015, 0.018), top(-0.04, 0.018)] },
  { id: 'belt', name: TEXT.tapes.belt, make: (r) => [{ belt: -0.02 + (r - 0.3) * 0.5, band: 0.045, lines: [[0, 0.045]] }] },
  { id: 'pin', name: TEXT.tapes.pin, make: (r) => [{ belt: (r - 0.3) * 0.5, band: 0.044, lines: [[0.03, 0.012], [-0.02, 0.024]] }] },
  { id: 'hoop', name: TEXT.tapes.hoop, make: () => [cross(-0.42, 0.13), cross(-0.21, 0.024)] },
  { id: 'nose', name: TEXT.tapes.nose, make: () => [cross(0.62, 0.05), cross(0.5, 0.018)] },
];
/** on：在漆面上；off：底下是空的，膠帶貼不住 */
interface Knot { p: THREE.Vector3; n: THREE.Vector3; on?: boolean; off?: boolean; void?: boolean }
interface Span { mesh: THREE.Mesh | null; rows: number[]; back: boolean }
const PAPER = [0.62, 0.42, 0.13];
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
  set(list: Strip[]) { this.list = list; this.span(); this.film.freshTape(); this.lay(); }
  /** 重畫遮蓋範圍；extra 是還在拉、沒放手的那條 */
  lay(extra?: Strip) { this.film.setStrips(extra ? [...this.list, extra] : this.list, extra); this.span(extra); if (!extra) this.maskSamples(); }
  add(s: Strip) { if (this.list.length >= MAX_STRIPS) return false; if (!this.list.length) this.film.freshTape(); this.list.push(s); this.lay(); return true; }
  drop(i: number) { this.list.splice(i, 1); this.lay(); }
  private maskSamples() { const { drips } = this, p = new THREE.Vector3(), n = new THREE.Vector3(); for (let i = 0; i < drips.n; i++) { p.fromArray(drips.pos, i * 3); n.fromArray(drips.nrm, i * 3); drips.mask[i] = this.list.some((s) => this.off(s, p, n) < s.half) ? 1 : 0; } }
  /** 這個點離這條膠帶的中線多遠；不同面、已經撕掉的都當作很遠 */
  private off(s: Strip, p: THREE.Vector3, n: THREE.Vector3) {
    let best = 9, len = 0; const { p: q, n: m } = s;
    for (let i = 0; i < q.length / 3 - 1; i++) {
      const o = i * 3, ax = q[o], ay = q[o + 1], az = q[o + 2], bx = q[o + 3] - ax, by = q[o + 4] - ay, bz = q[o + 5] - az, L2 = bx * bx + by * by + bz * bz || 1e-9, L = Math.sqrt(L2); let t = ((p.x - ax) * bx + (p.y - ay) * by + (p.z - az) * bz) / L2; const at = len; len += L;
      if ((i === 0 && t < 0) || (i === q.length / 3 - 2 && t > 1)) continue; t = Math.min(1, Math.max(0, t)); if (at + L * t < s.cut || n.x * m[o] + n.y * m[o + 1] + n.z * m[o + 2] < -0.3) continue;
      best = Math.min(best, Math.hypot(p.x - ax - bx * t, p.y - ay - by * t, p.z - az - bz * t));
    }
    return best;
  }
  /** 第 i 個取樣點在這條膠帶（不管撕到哪）底下嗎 */
  covers(s: Strip, i: number) { const { drips } = this; return this.off({ ...s, cut: 0 }, new THREE.Vector3().fromArray(drips.pos, i * 3), new THREE.Vector3().fromArray(drips.nrm, i * 3)) < s.half; }
  /** 手指底下是哪一條 */
  under(p: THREE.Vector3, n: THREE.Vector3) { let best = 0.07, at = -1; this.list.forEach((s, i) => { const d = this.off(s, p, n) - s.half; if (d < best) { best = d; at = i; } }); return at; }

  static length(s: Strip) { let l = 0; for (let i = 3; i < s.p.length; i += 3) l += Math.hypot(s.p[i] - s.p[i - 3], s.p[i + 1] - s.p[i - 2], s.p[i + 2] - s.p[i - 1]); return l; }
  /** 一串表面上的點 → 膠帶。直的地方少留幾點，轉彎的地方多留 */
  static make(half: number, pts: Knot[]): Strip | null {
    const keep: Knot[] = []; for (const q of pts) if (!keep.length || q.p.distanceTo(keep[keep.length - 1].p) > 0.006) keep.push(q); if (keep.length < 2) return null;
    let out = keep; for (let tol = 0.0008; out.length > MAX_KNOTS || tol < 0.0009; tol *= 1.35) out = thin(keep, tol);
    const r = (v: number) => Math.round(v * 1e4) / 1e4, s = { half, cut: 0, p: out.flatMap((q) => q.p.toArray().map(r)), n: out.flatMap((q) => q.n.toArray().map(r)) }; return Strips.length(s) > 0.03 ? s : null;
  }
  /** 快速圖樣：打射線沿著表面走一遍 */
  pattern(id: string, roof: number) {
    return (PATTERNS.find((q) => q.id === id)?.make(roof) ?? []).flatMap((t) => ('over' in t ? split(this.over(t.over)).map((q) => Strips.make(t.w, taut(q))) : 'belt' in t ? this.belt(t) : [Strips.make(t.w, this.straight(t))])).filter((s): s is Strip => !!s);
  }
  private straight(t: Line) {
    const pts: Knot[] = [], dir = t.g.clone().negate();
    for (let i = 0; i <= 70; i++) { const h = this.drips.lay(V(0, 0, 0).addScaledVector(t.a, t.c).addScaledVector(t.l, t.from + ((t.to - t.from) * i) / 70).addScaledVector(t.g, 2), dir); if (h && h.n.dot(t.g) > 0.05) pts.push({ p: h.p, n: h.n.lerp(t.g, 0.35).normalize() }); }
    return pts;
  }
  /** 前保桿下緣 → 引擎蓋 → 車頂 → 後保桿下緣 */
  private over(z: number) {
    const { min, max } = this.drips.bounds, pts: Knot[] = [], down = V(0, -1, 0);
    /** 車頭車尾是繞著保桿中間轉一圈往外看；a 是仰角 */
    const turn = (x: number, d: number, from: number, to: number) => { const t = this.drips.lay(V(x, 2, z), down)?.p.y ?? 0, c = V(x, (t + min.y) / 2, z); for (let i = 0; i <= 56; i++) { const a = (from + ((to - from) * i) / 56) * D, o = V(Math.cos(a) * d, Math.sin(a), 0), h = this.drips.lay(c.clone().addScaledVector(o, 1.5), o.clone().negate()); if (h && h.p.y > min.y + 0.006 && h.n.y > -0.4) pts.push(h); } };
    const a = max.x - 0.2, b = min.x + 0.2; turn(a, 1, -78, 88);
    for (let i = 0; i <= 90; i++) { const h = this.drips.lay(V(a + ((b - a) * i) / 90, 2, z), down); if (h && h.n.y > 0.05) pts.push(h); }
    turn(b, -1, 88, -78); return pts;
  }
  /** 車頭正中間 → 側面 → 車尾正中間。先量每個方向、每個高度貼不貼得住，再挑一條最順的路：讓開輪拱，車頭低的車就跟著往下走 */
  private belt({ belt: want, band: half, lines }: Belt) {
    const { min, max } = this.drips.bounds, f = max.x - 0.24, r = min.x + 0.24, looks: { o: THREE.Vector3; d: THREE.Vector3 }[] = [], add = (x: number, a: number) => { const d = V(Math.cos(a * D), 0, Math.sin(a * D)); looks.push({ o: V(x, 0, 0).addScaledVector(d, 1.5), d: d.negate() }); };
    add(f, -2); for (let i = 0; i <= 20; i++) add(f, i * 4.5); for (let i = 1; i < 44; i++) add(f + ((r - f) * i) / 44, 90); for (let i = 20; i <= 40; i++) add(r, i * 4.5); add(r, 182);
    const ray = (k: number, y: number) => this.drips.lay(looks[k].o.clone().setY(y), looks[k].d), N = looks.length, STEP = 0.0125, lo = Math.max(min.y + 0.02, want - 0.26), M = Math.max(2, Math.floor((Math.min(max.y, want + 0.3) - lo) / STEP)), w = Math.max(1, Math.round(half / STEP)), bad: number[][] = [], gap: number[] = []; let last: THREE.Vector3 | null = null;
    for (let k = 0; k < N; k++) {
      const hits = Array.from({ length: M }, (_, j) => ray(k, lo + j * STEP)), far = hits.map((h, j) => (h ? h.p.distanceTo(looks[k].o.clone().setY(lo + j * STEP)) : 9)), skin = far.filter((_, j) => hits[j]?.on), wide = Math.min(...(skin.length ? skin : far));
      const one: number[] = hits.map((h, j) => (!h ? 4 : far[j] > wide + 0.07 ? 4 : h.under ? 2 : Math.abs(h.n.y) > 0.8 ? 0.7 : h.on ? 0 : 0.22)); const near = one.map((v, j) => (v < 1 ? j : -1)).filter((j) => j >= 0), brow = near.length ? near[near.length - 1] : M; for (let j = brow + 1; j < M; j++) one[j] = Math.min(one[j], 0.6); // 再上去就摺到引擎蓋上，貼得住
      const mid: THREE.Vector3 | null = near.length ? hits[near.reduce((a, b) => (Math.abs(lo + b * STEP - want) < Math.abs(lo + a * STEP - want) ? b : a))]!.p : last; gap.push(last && mid ? Math.min(0.06, Math.max(0.012, Math.hypot(mid.x - last.x, mid.z - last.z))) : 0.03); last = mid;
      bad.push(one.map((_, j) => { let q = 0, n = 0; for (let i = j - w; i <= j + w; i++) { q += one[i] ?? 2; n++; } return q / n + ((lo + j * STEP - want) / 0.1) ** 2 * 0.02; }));
    }
    let cost = bad[0].slice(); const from: number[][] = [];
    for (let k = 1; k < N; k++) { const next: number[] = [], back: number[] = []; for (let j = 0; j < M; j++) { let c = Infinity, at = j; for (let i = Math.max(0, j - 5); i <= Math.min(M - 1, j + 5); i++) { const v = cost[i] + (((j - i) * STEP) / gap[k]) ** 2 * 0.35; if (v < c) { c = v; at = i; } } next.push(c + bad[k][j]); back.push(at); } cost = next; from.push(back); }
    let j = cost.indexOf(Math.min(...cost)); const path = [j]; for (let k = N - 2; k >= 0; k--) path.unshift((j = from[k][j])); let y = path.map((v) => lo + v * STEP); for (let q = 0; q < 3; q++) y = y.map((v, k) => ((y[k - 1] ?? v) + v * 2 + (y[k + 1] ?? v)) / 4);
    // 左右兩邊走同一條高度，頭尾才接得起來
    const flip = V(1, 1, -1), trace = (up: number, s: number) => { const pts: Knot[] = []; for (let k = 0; k < N; k++) for (const t of k < N - 1 ? [0, 0.5] : [0]) { const a = looks[k], b = looks[Math.min(N - 1, k + 1)], o = a.o.clone().lerp(b.o, t).setY(y[k] + ((y[k + 1] ?? y[k]) - y[k]) * t + up), d = a.d.clone().lerp(b.d, t).normalize(); if (s < 0) { o.multiply(flip); d.multiply(flip); } const h = this.drips.lay(o, d); if (h && Math.abs(h.n.y) < 0.99) pts.push(h); } return taut(pts); };
    return lines.flatMap(([up, w]) => [1, -1].map((s) => Strips.make(w, trace(up, s))));
  }

  // ---------- 跨過去的地方 ----------
  /** 車燈、水箱罩、車窗沒有漆膜貼圖，膠帶經過那裡要另外畫一片，看起來才是同一條 */
  private spans = new THREE.Group(); private made = new Map<Strip, Span>(); private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -600 });
  private span(live?: Strip) {
    const { body } = this.drips; if (!body) return; if (this.spans.parent !== body) { for (const s of this.made.keys()) this.unspan(s); body.add(this.spans); }
    const want = new Set(this.list); if (live) want.add(live); for (const s of this.made.keys()) if (!want.has(s)) this.unspan(s);
    for (const s of want) if (!this.made.has(s)) { const m = this.cover(s, s === live); this.made.set(s, m); if (m.mesh) this.spans.add(m.mesh); this.trim(s, Strips.length(s)); }
  }
  private unspan(s: Strip) { const m = this.made.get(s)?.mesh; m?.removeFromParent(); m?.geometry.dispose(); this.made.delete(s); }
  private cover(s: Strip, rough: boolean): Span {
    const C = s.half > 0.03 && !rough ? 5 : 3, all = Strips.length(s), R = Math.max(2, Math.ceil(all / (rough ? 0.04 : 0.016))), cols: Knot[][] = Array.from({ length: C }, () => []), side = V(0, 0, 0);
    for (let i = 0; i <= R; i++) { const f = this.at(s, (all * i) / R); side.crossVectors(f.n, f.dir).normalize(); for (let j = 0; j < C; j++) { const q = f.p.clone().addScaledVector(side, ((j / (C - 1)) * 2 - 1) * s.half), h = this.drips.lay(q.clone().addScaledVector(f.n, 0.07), f.n.clone().negate(), 0.16); const deep = h ? V(0, 0, 0).subVectors(q, h.p).dot(f.n) : 9; const on = !!h?.on && deep < 0.05; cols[j].push({ p: deep < 0.05 ? h!.p : q, n: f.n, on, off: !on && deep > 0.02, void: deep > 0.1 || !!h?.on }); } }
    const pos: number[] = [], nrm: number[] = [], idx: number[] = [], rows = [0]; for (const c of cols) lift(taut(c));
    // 頭尾停在漆面上的那條，邊邊掛在外面的一小片不畫
    const mid = cols[C >> 1]; for (const c of cols) { if (mid[0].on) for (let i = 0; i <= R && !c[i].on; i++) c[i].off = true; if (mid[R].on) for (let i = R; i >= 0 && !c[i].on; i--) c[i].off = true; }
    for (let i = 0; i <= R; i++) for (let j = 0; j < C; j++) { const { p, n } = cols[j][i]; const up = cols[j][i].on ? 0.0024 : 0.0045; pos.push(p.x + n.x * up, p.y + n.y * up, p.z + n.z * up); nrm.push(n.x, n.y, n.z); }
    for (let i = 0; i < R; i++) { for (let j = 0; j < C - 1; j++) { const four = [cols[j][i], cols[j + 1][i], cols[j][i + 1], cols[j + 1][i + 1]]; if (four.every((q) => q.on) || four.some((q) => q.off)) continue; const a = i * C + j, b = a + C; idx.push(a, b, a + 1, a + 1, b, b + 1); } rows.push(idx.length); }
    if (!idx.length) return { mesh: null, rows, back: false };
    const g = new THREE.BufferGeometry(), n = pos.length / 3, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(PAPER, i * 3);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.mat); mesh.userData.ghost = true; mesh.receiveShadow = true; mesh.frustumCulled = false; return { mesh, rows, back: false };
  }
  /** 撕掉的那段不畫 */
  private trim(s: Strip, all: number) { const m = this.made.get(s); if (!m?.mesh) return; const R = m.rows.length - 1, k = Math.min(R, Math.ceil((R * s.cut) / all)), end = m.rows[R]; if (m.back) m.mesh.geometry.setDrawRange(0, m.rows[R - k]); else m.mesh.geometry.setDrawRange(m.rows[k], end - m.rows[k]); }
  /** 從另一頭開始撕 */
  flip(s: Strip) { const turn = (a: number[]) => { const o: number[] = []; for (let k = a.length - 3; k >= 0; k -= 3) o.push(a[k], a[k + 1], a[k + 2]); return o; }; s.p = turn(s.p); s.n = turn(s.n); const m = this.made.get(s); if (m) m.back = !m.back; }
  /** 噴到膠帶上的漆 */
  dust(spots: Spot[], cm: number, can: Can, size: number) {
    if (can.kind === 'clear') return; const c = colorOf(can);
    for (const { mesh } of this.made.values()) {
      if (!mesh) continue; const { position: P, normal: N, color: K } = mesh.geometry.attributes, p = P.array, n = N.array, k = K.array as Float32Array; let hit = false;
      for (let i = 0; i < P.count; i++) { const v = fall(p, n, i * 3, spots, cm, size); if (v < 1e-4) continue; hit = true; const t = 1 - Math.exp(-v * 4.5); k[i * 3] += (c.r * 0.85 + 0.03 - k[i * 3]) * t; k[i * 3 + 1] += (c.g * 0.85 + 0.03 - k[i * 3 + 1]) * t; k[i * 3 + 2] += (c.b * 0.85 + 0.03 - k[i * 3 + 2]) * t; }
      if (hit) K.needsUpdate = true;
    }
  }

  // ---------- 撕 ----------
  /** 長度 d 的地方在哪、朝哪 */
  at(s: Strip, d: number) {
    let l = 0; const k = s.p.length / 3; const a = V(0, 0, 0), b = V(0, 0, 0), n = V(0, 0, 0);
    for (let i = 0; i < k - 1; i++) { a.fromArray(s.p, i * 3); b.fromArray(s.p, i * 3 + 3); const L = a.distanceTo(b); if (l + L >= d || i === k - 2) { const t = Math.min(1, Math.max(0, (d - l) / (L || 1))); n.fromArray(s.n, i * 3).lerp(V(s.n[i * 3 + 3], s.n[i * 3 + 4], s.n[i * 3 + 5]), t).normalize(); return { p: a.clone().lerp(b, t), n, dir: b.sub(a).normalize() }; } l += L; }
    return { p: a, n: V(0, 1, 0), dir: V(1, 0, 0) };
  }
  /** cut：撕了多長；hand：手指在世界座標的位置 */
  peel(i: number, cut: number, hand: THREE.Vector3, body: THREE.Object3D, eye: THREE.Vector3) {
    const s = this.list[i], all = Strips.length(s), was = s.cut; s.cut = Math.min(all, cut); if (s.cut !== was) { this.film.setStrips(this.list, s); this.trim(s, all); }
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
  relax(i: number) { const s = this.list[i]; if (s) { s.cut = 0; this.trim(s, 1); } this.ribbon.visible = false; this.film.setStrips(this.list); }
  /** 整條離手，往鏡頭外甩出去 */
  toss(i: number, dir: THREE.Vector3) { this.drop(i); this.fly = { v: dir.clone().multiplyScalar(3.2).add(V(0, 1.2, 0)), t: 0 }; }
  update(dt: number) { if (!this.fly) return; this.fly.t += dt; this.fly.v.y -= 7 * dt; this.ribbon.position.addScaledVector(this.fly.v, dt); if (this.fly.t > 0.7) { this.fly = null; this.ribbon.visible = false; } }
  tint(c: THREE.Color | null) { this.outer.color.copy(c ?? new THREE.Color(0xcaa24a)); }
}

/** 不在漆面上的一段：拉直的膠帶離它最多多高 */
function gaps(q: Knot[], each: (a: number, b: number, k: number, chord: THREE.Vector3, deep: number) => void) {
  for (let a = 0; a < q.length - 1; a++) if (q[a].on && !q[a + 1].on) {
    let b = a + 1; while (b < q.length && !q[b].on) b++; if (b >= q.length) return;
    const c = V(0, 0, 0), L = q[a].p.distanceTo(q[b].p) || 1; for (let k = a + 1; k < b; k++) { c.copy(q[a].p).lerp(q[b].p, Math.min(1, Math.max(0, V(0, 0, 0).subVectors(q[k].p, q[a].p).dot(V(0, 0, 0).subVectors(q[b].p, q[a].p)) / (L * L)))); each(a, b, k, c, V(0, 0, 0).subVectors(c, q[k].p).dot(q[k].n)); } a = b - 1;
  }
}
/** 凹進去的地方（水箱罩、進氣口）膠帶是繃直跨過去的，不會陷進洞裡 */
function taut(q: Knot[]) { gaps(q, (a, b, k, c, deep) => { if (q[a].p.distanceTo(q[b].p) > 0.24 && deep > 0.05) return; if (deep > 0) q[k].p.copy(c); q[k].off = !!q[k].void; }); return q; }
/** 格柵、燈框這種一條一條的：膠帶搭在最凸的地方 */
function lift(q: Knot[]) { const up = q.map((a, i) => (a.on ? 0 : Math.max(0, ...[q[i - 1], q[i + 1]].map((b) => (b ? V(0, 0, 0).subVectors(b.p, a.p).dot(a.n) : 0))))); q.forEach((a, i) => { a.p = a.p.clone().addScaledVector(a.n, Math.min(0.03, up[i]) * 0.9); }); return q; }
/** 敞篷車的座艙太深，直線在那裡分成前後兩條。頭尾只停在漆面上：最前面的黑下巴、車尾的牌照架不算保桿 */
function split(q: Knot[]) {
  const cut = new Map<number, number>(); gaps(q, (a, b, _k, _c, deep) => { if (deep > 0.07) cut.set(a, b); }); const out: Knot[][] = []; let from = 0; for (const [a, b] of cut) { out.push(q.slice(from, a + 1)); from = b; } out.push(q.slice(from));
  return out.map((p) => { let a = 0, b = p.length - 1; while (a < b && !p[a].on) a++; while (b > a && !p[b].on) b--; return p.slice(a, b + 1); });
}
/** 拿掉差不多在一直線上的點 */
function thin(q: Knot[], tol: number): Knot[] {
  const keep = new Set([0, q.length - 1]), run = (a: number, b: number) => {
    if (b - a < 2) return; const ab = q[b].p.clone().sub(q[a].p), L = ab.lengthSq() || 1e-9, v = V(0, 0, 0), n = V(0, 0, 0); let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) { v.copy(q[i].p).sub(q[a].p); const t = Math.min(1, Math.max(0, v.dot(ab) / L)), d = v.addScaledVector(ab, -t).length() + 0.012 * (1 - n.copy(q[a].n).lerp(q[b].n, t).normalize().dot(q[i].n)); if (d > worst) { worst = d; at = i; } }
    if (worst > tol) { keep.add(at); run(a, at); run(at, b); }
  };
  run(0, q.length - 1); return [...keep].sort((a, b) => a - b).map((i) => q[i]);
}
