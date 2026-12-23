import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 要開的洞：從裡面推出來的是哪個零件、外框（照順序繞一圈）、表面上的取樣點、朝外的方向 */
export interface Opening { ins: string; ring: THREE.Vector3[]; skin: THREE.Vector3[]; out: THREE.Vector3 }
/** 可以一直加頂點的三角形網格。tag：每個三角形屬於哪一塊板件 */
export interface Soup { P: number[]; N: number[]; U: number[]; tris: number[]; tag: number[] }
type P2 = [number, number];
const V = THREE.Vector3;

export const soupOf = (g: THREE.BufferGeometry): Soup => ({ P: Array.from(g.attributes.position.array), N: Array.from(g.attributes.normal.array), U: g.attributes.uv ? Array.from(g.attributes.uv.array) : new Array(g.attributes.position.count * 2).fill(0), tris: Array.from(g.index!.array), tag: new Array(g.index!.count / 3).fill(0) });
export function geoOf(s: Soup, uv = true) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.N, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(s.U, 2)); g.setIndex(s.tris); return g;
}

/** 沿著外框往裡面打的一根柱子。inset：洞比玻璃小一圈，玻璃才蓋得住；home：玻璃長在哪一片殼上，1 車身、2 座艙 */
export class Prism {
  readonly c = new V(); readonly n = new V(); readonly u = new V(); readonly v = new V(); planes: [number, number, number][] = []; hull: P2[] = []; inset = 0; thin = 0; home = 1; deep: [number, number, number][] = [];
  constructor(o: Opening, want: number) {
    const { c, n, u, v } = this; for (const p of o.ring) c.add(p); c.divideScalar(o.ring.length);
    o.ring.forEach((p, i) => { const q = o.ring[(i + 1) % o.ring.length]; n.x += (p.y - q.y) * (p.z + q.z); n.y += (p.z - q.z) * (p.x + q.x); n.z += (p.x - q.x) * (p.y + q.y); }); n.normalize(); if (n.dot(o.out) < 0) n.negate();
    u.set(0, 1, 0); if (Math.abs(n.y) > 0.9) u.set(1, 0, 0); u.cross(n).normalize(); v.crossVectors(n, u);
    this.hull = tidy(hullOf(o.ring.map((p) => { const [x, y] = this.flat(p); return [x, y] as P2; }))); this.deep = o.skin.map((p) => this.flat(p));
    const edges = this.hull.map((p, i) => { const q = this.hull[(i + 1) % this.hull.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, a = (q[1] - p[1]) / l, b = -(q[0] - p[0]) / l; return [a, b, a * p[0] + b * p[1]] as [number, number, number]; });
    const thin = (this.thin = Math.min(...edges.map(([a, b, d]) => d - Math.min(...this.hull.map(([x, y]) => a * x + b * y))))); this.inset = Math.min(want, thin * 0.2);
    // 玻璃的邊往內凹的地方，洞口跟著往內退，才不會在玻璃和車殼之間留一條縫
    const bow = edges.map(() => 0); for (const p of o.ring) { const [x, y] = this.flat(p); let k = 0, near = 9; edges.forEach(([a, b, d], i) => { const q = d - a * x - b * y; if (q < near) { near = q; k = i; } }); bow[k] = Math.max(bow[k], near); }
    this.planes = edges.map(([a, b, d], i) => [a, b, d - this.inset - Math.min(bow[i], thin * 0.3)]);
  }
  /** 換到柱子的座標：左右、上下、往外多遠 */
  flat(p: THREE.Vector3): [number, number, number] { const x = p.x - this.c.x, y = p.y - this.c.y, z = p.z - this.c.z; return [x * this.u.x + y * this.u.y + z * this.u.z, x * this.v.x + y * this.v.y + z * this.v.z, x * this.n.x + y * this.n.y + z * this.n.z]; }
  /** 玻璃在這裡有多凸 */
  depth(x: number, y: number) { let best = 1e9, z = 0; for (const [a, b, d] of this.deep) { const q = (a - x) ** 2 + (b - y) ** 2; if (q < best) { best = q; z = d; } } return z; }
  /** 比玻璃低一點點：窗框內圈的邊不能從玻璃表面露出來 */
  sunk(x: number, y: number) { const near = this.deep.map(([a, b, d]) => [(a - x) ** 2 + (b - y) ** 2, d]).sort((p, q) => p[0] - q[0]).slice(0, 5); return Math.min(...near.map((p) => p[1])) - 0.0025; }
  /** 內縮之後真正的洞口，逆時針 */
  mouth(more = 0): P2[] { let poly: P2[] = [[-9, -9], [9, -9], [9, 9], [-9, 9]]; for (const [a, b, d] of this.planes) { const out: P2[] = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], s = a * p[0] + b * p[1] - d + more, t = a * q[0] + b * q[1] - d + more; if (s <= 0) out.push(p); if (s < 0 !== t < 0 && s !== t) { const k = s / (s - t); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } }); poly = out; } return poly; }
  at(x: number, y: number, z: number) { return this.c.clone().addScaledVector(this.u, x).addScaledVector(this.v, y).addScaledVector(this.n, z); }
  /** 洞口被別的東西蓋住的那一邊往內讓開。hid：從外面看這一點，擋在前面的是不是別片 */
  clear(hid: (x: number, y: number) => boolean) {
    const room = this.thin * 0.45;
    for (let turn = 0; turn < 6; turn++) {
      const poly = this.mouth(); let best = -1, least = 9, need = 0;
      this.planes.forEach(([a, b, d], k) => {
        const on = poly.filter(([x, y]) => Math.abs(a * x + b * y - d) < 1e-7); if (on.length < 2) return; const [p, r] = on, len = Math.hypot(r[0] - p[0], r[1] - p[1]), n = Math.max(4, Math.ceil(len / 0.012)); let far = 0;
        for (let j = 0; j <= n; j++) {
          const t = 0.02 + (0.96 * j) / n, x = p[0] + (r[0] - p[0]) * t, y = p[1] + (r[1] - p[1]) * t, bad = (s: number) => hid(x - a * s, y - b * s); if (!bad(0.0005)) continue;
          let hi = 0.004; while (hi < room && bad(hi)) hi += 0.004; if (hi >= room) return; // 往這個方向讓不開，換別邊讓
          let lo = hi - 0.004; for (let q = 0; q < 4; q++) { const m = (lo + hi) / 2; if (bad(m)) lo = m; else hi = m; } far = Math.max(far, hi);
        }
        if (far && far * len < least) { least = far * len; best = k; need = far; }
      });
      if (best < 0) return; this.planes[best][2] -= need + 0.003;
    }
  }
}
/** 凸包，逆時針 */
function hullOf(pts: P2[]) {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (list: P2[]) => { const h: P2[] = []; for (const p of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-12) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(s), ...half(s.reverse())];
}
/** 幾乎在一直線上的點拿掉 */
function tidy(h: P2[]) {
  const out = [...h]; for (;;) { let k = -1, least = 0.0009; out.forEach((p, i) => { if (out.length < 5) return; const a = out[(i + out.length - 1) % out.length], b = out[(i + 1) % out.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l; if (d < least) { least = d; k = i; } }); if (k < 0) return out; out.splice(k, 1); }
}

/** 兩個頂點編號合成一個數字當鑰匙，比字串快很多 */
const pair = (a: number, b: number) => (a < b ? a * 4194304 + b : b * 4194304 + a);
/** 用柱子把網格挖穿。tol：離玻璃多遠的面才算同一層；face：面要多正對著洞。回傳洞口的邊（方向：剩下的板件在左手邊） */
export function bite(s: Soup, q: Prism, may: (tag: number) => boolean, tol = 0.09, face = 0.2): [number, number][] {
  const { P, N, U, tris, tag } = s, { c, u, v, n, planes } = q, n0 = P.length / 3, X: number[] = new Array(n0), Y: number[] = new Array(n0), Z: number[] = new Array(n0), edges: [number, number][] = [];
  const put = (i: number) => { const x = P[i * 3] - c.x, y = P[i * 3 + 1] - c.y, z = P[i * 3 + 2] - c.z; X[i] = x * u.x + y * u.y + z * u.z; Y[i] = x * v.x + y * v.y + z * v.z; Z[i] = x * n.x + y * n.y + z * n.z; }; for (let i = 0; i < n0; i++) put(i);
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const [x, y] of q.hull) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const made = new Map<number, number>(), lies = new Map<number, [number, number]>(), on = new Map<number, [number, number][]>(), off = (i: number, k: number) => planes[k][0] * X[i] + planes[k][1] * Y[i] - planes[k][2];
  /** 兩點之間切一刀，新的點給兩邊共用 */
  const split = (a: number, b: number, k: number) => {
    const id = pair(a, b) * 64 + k, was = made.get(id); if (was !== undefined) return was; const s0 = off(a, k), t = s0 / (s0 - off(b, k)), m = P.length / 3, mix = (A: number[], w: number) => { for (let c = 0; c < w; c++) A.push(A[a * w + c] + (A[b * w + c] - A[a * w + c]) * t); };
    mix(P, 3); mix(N, 3); mix(U, 2); const l = Math.hypot(N[m * 3], N[m * 3 + 1], N[m * 3 + 2]) || 1; for (let c = 0; c < 3; c++) N[m * 3 + c] /= l; put(m); made.set(id, m);
    const ea = lies.get(a), eb = lies.get(b), e: [number, number] | null = !ea && !eb ? [a, b] : ea && (eb ? pair(...ea) === pair(...eb) : ea.includes(b)) ? ea : eb && !ea && eb.includes(a) ? eb : null;
    if (e) { lies.set(m, e); const o = Math.min(...e) * 3, d = (P[m * 3] - P[o]) ** 2 + (P[m * 3 + 1] - P[o + 1]) ** 2 + (P[m * 3 + 2] - P[o + 2]) ** 2, L = on.get(pair(...e)) ?? []; L.push([m, d]); on.set(pair(...e), L); } return m;
  };
  const end = tris.length, fresh: number[] = [], kind: number[] = []; let gone = 0;
  for (let t = 0; t < end; t += 3) {
    const a = tris[t], b = tris[t + 1], e = tris[t + 2]; // 先用外框篩掉九成九的三角形
    if ((X[a] > x1 && X[b] > x1 && X[e] > x1) || (X[a] < x0 && X[b] < x0 && X[e] < x0) || (Y[a] > y1 && Y[b] > y1 && Y[e] > y1) || (Y[a] < y0 && Y[b] < y0 && Y[e] < y0)) continue;
    const g = tag[t / 3]; if (!may(g)) continue; let far = false; for (let k = 0; k < planes.length && !far; k++) far = off(a, k) >= 0 && off(b, k) >= 0 && off(e, k) >= 0; if (far) continue;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3] - ax, by = P[b * 3 + 1] - ay, bz = P[b * 3 + 2] - az, cx = P[e * 3] - ax, cy = P[e * 3 + 1] - ay, cz = P[e * 3 + 2] - az, nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx; if (nx * n.x + ny * n.y + nz * n.z < face * Math.hypot(nx, ny, nz)) continue;
    if (tol < 9 && Math.abs((Z[a] + Z[b] + Z[e]) / 3 - q.depth((X[a] + X[b] + X[e]) / 3, (Y[a] + Y[b] + Y[e]) / 3)) > tol) continue;
    // 先看有沒有真的切到
    let poly = [a, b, e], mark = [false, false, false]; const chips: number[][] = [];
    for (let k = 0; k < planes.length && poly.length > 2; k++) {
      const inn: number[] = [], im: boolean[] = [], out: number[] = []; if (poly.every((i) => off(i, k) <= 1e-9)) continue;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], sa = off(a, k) <= 1e-9, sb = off(b, k) <= 1e-9;
        if (sa) { inn.push(a); im.push(mark[i]); } else out.push(a);
        if (sa !== sb) { const m = split(a, b, k); inn.push(m); im.push(sa ? true : mark[i]); out.push(m); }
      }
      chips.push(out); poly = inn; mark = im;
    }
    let area = 0; for (let i = 1; i + 1 < poly.length; i++) area += Math.abs((X[poly[i]] - X[poly[0]]) * (Y[poly[i + 1]] - Y[poly[0]]) - (X[poly[i + 1]] - X[poly[0]]) * (Y[poly[i]] - Y[poly[0]]));
    if (poly.length < 3 || area < 1e-10) continue;
    tag[t / 3] = -1; gone++; for (const h of chips) for (let i = 1; i + 1 < h.length; i++) { fresh.push(h[0], h[i], h[i + 1]); kind.push(g); }
    poly.forEach((a, i) => { if (mark[i]) edges.push([poly[(i + 1) % poly.length], a]); });
  }
  if (on.size) { // 沒被切到、但隔壁在共用邊上多了一點的三角形：補上那一點，才不會有細縫
    const stitch = (a: number, b: number, c: number, out: number[]) => { for (const [i, j, k] of [[a, b, c], [b, c, a], [c, a, b]]) { const L = on.get(pair(i, j)); if (!L) continue; const pts = [...L].sort((p2, q2) => (p2[1] - q2[1]) * (i < j ? 1 : -1)).map((v) => v[0]), all = [i, ...pts, j]; for (let m = 0; m + 1 < all.length; m++) stitch(all[m], all[m + 1], k, out); return; } out.push(a, b, c); };
    const hot = new Uint8Array(P.length / 3); for (const e of on.keys()) hot[e % 4194304] = hot[Math.floor(e / 4194304)] = 1;
    for (let t = 0; t < end; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2], g = tag[t / 3]; if (hot[a] + hot[b] + hot[c] < 2 || g < 0 || (!on.has(pair(a, b)) && !on.has(pair(b, c)) && !on.has(pair(c, a)))) continue;
      const out: number[] = []; stitch(a, b, c, out); tris[t] = out[0]; tris[t + 1] = out[1]; tris[t + 2] = out[2]; for (let i = 3; i < out.length; i++) { fresh.push(out[i]); if (i % 3 === 0) kind.push(g); }
    }
  }
  if (gone) { let w = 0; for (let t = 0; t < end; t += 3) { if (tag[t / 3] < 0) continue; if (w !== t) { tris[w] = tris[t]; tris[w + 1] = tris[t + 1]; tris[w + 2] = tris[t + 2]; tag[w / 3] = tag[t / 3]; } w += 3; } tris.length = w; tag.length = w / 3; }
  for (const i of fresh) tris.push(i); for (const g of kind) tag.push(g); return edges;
}

/** 位置一樣的頂點給同一個編號 */
export function welded(P: ArrayLike<number>) {
  const id = new Map<number, number>(), W = new Int32Array(P.length / 3), q = (v: number) => Math.round(v * 2e4) + 65536;
  for (let i = 0; i < W.length; i++) { const k = (q(P[i * 3]) * 131072 + q(P[i * 3 + 1])) * 131072 + q(P[i * 3 + 2]); let n = id.get(k); if (n === undefined) id.set(k, (n = id.size)); W[i] = n; }
  return { W, n: id.size };
}
/** 板件原本就沒接起來的邊（車殼下緣、輪拱、座艙底），方向：板件在左手邊 */
export function openEdges(s: Soup, W: Int32Array, may: (tag: number) => boolean): [number, number][] {
  const seen = new Map<number, [number, number] | null>();
  for (let t = 0; t < s.tris.length; t += 3) if (may(s.tag[t / 3])) for (let k = 0; k < 3; k++) { const a = s.tris[t + k], b = s.tris[t + ((k + 1) % 3)], A = W[a], B = W[b]; if (A === B) continue; const e = pair(A, B); seen.set(e, seen.has(e) ? null : [a, b]); }
  return [...seen.values()].filter((e): e is [number, number] => !!e);
}

/** 鐵殼的厚度：內壁（跟外殼同一份頂點編號）和洞口那一圈邊。邊緣的漆色跟著旁邊的車身 */
export function thicken(s: Soup, edges: [number, number][], hidden: [number, number][], lined: (tag: number) => boolean, t: number) {
  const n = s.P.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), tri: number[] = [], D = calm(s, lined, 10); for (let i = 0; i < n * 3; i++) { P[i] = s.P[i] - D[i] * t; N[i] = -s.N[i]; }
  s.tag.forEach((g, i) => { if (lined(g)) tri.push(s.tris[i * 3], s.tris[i * 3 + 2], s.tris[i * 3 + 1]); });
  const lining = new THREE.BufferGeometry(); lining.setAttribute('position', new THREE.BufferAttribute(P, 3)); lining.setAttribute('normal', new THREE.BufferAttribute(N, 3)); lining.setIndex(tri); const walls = band(s, hidden, P);
  const all = mergeGeometries([lining, walls.deleteAttribute('uv')])!; return { lining: all, rim: band(s, edges, P) };
}
/** 每個點往內推的方向，跟鄰居磨平幾次：輪拱唇邊的法線轉得很急，直接推的話內壁會折起來、從外面凸出來 */
function calm(s: Soup, lined: (tag: number) => boolean, times: number) {
  const { W, n } = welded(s.P); let A = new Float32Array(n * 3); for (let i = 0; i < W.length; i++) for (let c = 0; c < 3; c++) A[W[i] * 3 + c] = s.N[i * 3 + c];
  const T: number[] = []; s.tag.forEach((g, i) => { if (lined(g)) for (let k = 0; k < 3; k++) T.push(W[s.tris[i * 3 + k]]); });
  for (let r = 0; r < times; r++) {
    const B = A.slice(); for (let i = 0; i < T.length; i += 3) for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) B[T[i + k] * 3 + c] += A[T[i + ((k + 1) % 3)] * 3 + c] + A[T[i + ((k + 2) % 3)] * 3 + c];
    for (let i = 0; i < n; i++) { const l = Math.hypot(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) B[i * 3 + c] /= l; } A = B;
  }
  const out = new Float32Array(W.length * 3); for (let i = 0; i < W.length; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = A[W[i] * 3 + c]; return out;
}
/** 沿著邊緣補上厚度那一圈 */
function band(s: Soup, edges: [number, number][], P: Float32Array) {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], a = new V(), b = new V(), c = new V();
  for (const [i, j] of edges) {
    a.fromArray(s.P, i * 3); b.fromArray(s.P, j * 3); if (a.distanceToSquared(b) < 1e-11) continue; const k = pos.length / 3; c.fromArray(s.N, i * 3).negate(); const m = c.clone().cross(a.clone().sub(b)).negate().normalize();
    pos.push(...a.toArray(), ...b.toArray(), P[i * 3], P[i * 3 + 1], P[i * 3 + 2], P[j * 3], P[j * 3 + 1], P[j * 3 + 2]); for (let q = 0; q < 4; q++) nrm.push(m.x, m.y, m.z); for (const q of [i, j, i, j]) uv.push(s.U[q * 2], s.U[q * 2 + 1]); idx.push(k + 1, k, k + 2, k + 1, k + 2, k + 3);
  }
  const rim = new THREE.BufferGeometry(); rim.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rim.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); rim.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rim.setIndex(idx); return rim;
}
