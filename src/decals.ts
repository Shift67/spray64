import * as THREE from 'three';
import { seeThrough } from './post';
import { TEXT } from './text';
import type { Drips } from './drips';

/** 水貼。圖案用畫布畫，貼上去之後照車殼的曲面鋪成一張小網格 */
const FONT = '900 {}px -apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
const font = (g: CanvasRenderingContext2D, px: number) => { g.font = FONT.replace('{}', String(px)); g.textAlign = 'center'; g.textBaseline = 'middle'; };
/** 一塊底色加粗字 */
const plate = (text: string, bg: string | null, fg: string, slant = 0): Draw => (g, w, h) => {
  if (bg) { g.fillStyle = bg; g.beginPath(); g.moveTo(slant, 0); g.lineTo(w, 0); g.lineTo(w - slant, h); g.lineTo(0, h); g.fill(); }
  let px = h * 0.74; font(g, px); const room = w - h * 0.35 - slant; if (g.measureText(text).width > room) { px *= room / g.measureText(text).width; font(g, px); } g.fillStyle = fg; g.fillText(text, w / 2, h * 0.54);
};
const round = (text: string, bg: string, fg: string): Draw => (g, w, h) => { g.fillStyle = bg; g.beginPath(); g.arc(w / 2, h / 2, h / 2 - 3, 0, 7); g.fill(); font(g, h * 0.62); g.fillStyle = fg; g.fillText(text, w / 2, h * 0.54); };
export interface DecalKit { name: string; /** 寬高比、預設寬度（車長 = 2） */ ratio: number; wide: number; price: number; draw: Draw }
const tx = TEXT.decals;
export const DECALS: Record<string, DecalKit> = {
  hand: { name: tx.hand, ratio: 4.4, wide: 0.42, price: 30, draw: plate(TEXT.printed.hand, '#E5381B', '#fff', 26) },
  glue: { name: tx.glue, ratio: 4.8, wide: 0.42, price: 30, draw: plate(TEXT.printed.glue, '#f4c400', '#111', 0) },
  wife: { name: tx.wife, ratio: 5, wide: 0.44, price: 30, draw: plate(TEXT.printed.wife, null, '#fff') },
  wifeB: { name: tx.wifeB, ratio: 5, wide: 0.44, price: 30, draw: plate(TEXT.printed.wife, null, '#111') },
  putty: { name: tx.putty, ratio: 3.8, wide: 0.36, price: 30, draw: plate(TEXT.printed.putty, '#1d4fa3', '#fff', 0) },
  last: { name: tx.last, ratio: 5.6, wide: 0.5, price: 40, draw: plate(TEXT.printed.last, '#fff', '#111', 30) },
  no64: { name: tx.no64, ratio: 1, wide: 0.24, price: 35, draw: round('64', '#fff', '#111') },
  no07: { name: tx.no07, ratio: 1, wide: 0.24, price: 35, draw: round('07', '#111', '#fff') },
  check: { name: tx.check, ratio: 5, wide: 0.6, price: 45, draw: (g, _, h) => { const s = h / 4; for (let y = 0; y < 4; y++) for (let x = 0; x < 20; x++) { g.globalAlpha = Math.min(1, 1.35 - x / 20); g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * s, y * s, s + 0.5, s + 0.5); } g.globalAlpha = 1; } },
  flame: { name: tx.flame, ratio: 3, wide: 0.6, price: 55, draw: (g, w, h) => { for (const [k, c] of [[1, '#c81e0a'], [0.78, '#f07a10'], [0.52, '#ffd23a']] as [number, string][]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, h * (0.5 - 0.48 * k)); for (let i = 0; i < 5; i++) { const y = h * (0.5 - 0.48 * k) + (h * 0.96 * k * (i + 0.5)) / 5, x = w * k * [0.72, 0.95, 0.8, 1, 0.66][i]; g.quadraticCurveTo(w * 0.32 * k, y - h * 0.09 * k, x, y); g.quadraticCurveTo(w * 0.3 * k, y + h * 0.04 * k, w * 0.16 * k, y + h * 0.096 * k); } g.lineTo(0, h * (0.5 + 0.48 * k)); g.fill(); } } },
};
const NX = 28, NY = 14, N = (NX + 1) * (NY + 1);
/** 存檔用：貼在哪、哪邊是上、多大、還有多少氣泡、上面蓋了金油嗎 */
export interface DecalSave { id: string; p: number[]; n: number[]; u: number[]; size: number; air: number; coat: number }

const sheets = new Map<string, { tex: THREE.Texture; url: string }>();
export function sheet(id: string) {
  let s = sheets.get(id); if (s) return s;
  const k = DECALS[id], c = document.createElement('canvas'); c.width = 768; c.height = Math.round(768 / k.ratio); if (k.ratio < 1.5) c.width = c.height = 384; k.draw(c.getContext('2d')!, c.width, c.height);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; sheets.set(id, (s = { tex, url: c.toDataURL('image/png') })); return s;
}

export class Decal {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>; readonly air = new Float32Array(N);
  private flat = new Float32Array(N * 3); private up = new Float32Array(N * 3); private see = new Float32Array(N);
  constructor(readonly s: DecalSave) {
    const g = new THREE.BufferGeometry(), uv = new Float32Array(N * 2), idx: number[] = []; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { uv.set([i / NX, j / NY], (j * (NX + 1) + i) * 2); if (i && j) { const a = (j - 1) * (NX + 1) + i - 1, c = a + NX + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 4), 4)); g.setIndex(idx);
    const m = seeThrough(new THREE.MeshPhysicalMaterial({ map: sheet(s.id).tex, transparent: true, depthWrite: false, vertexColors: true, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'trim'; this.mesh.userData.ghost = true; this.mesh.renderOrder = 2; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.finish(s.coat);
  }
  /** 上了哪種金油：1 亮光、0.5 半光、0 消光；-1 還沒有 */
  finish(sheen: number) { this.s.coat = sheen; const m = this.mesh.material; m.clearcoat = sheen < 0 ? 0.35 : sheen; m.clearcoatRoughness = sheen < 0 ? 0.3 : sheen > 0.8 ? 0.05 : 0.35; m.roughness = sheen < 0 || sheen > 0.8 ? 0.45 : 0.75; }
  /** 照車殼的曲面鋪開 */
  lay(drips: Drips) {
    const { s } = this, k = DECALS[s.id], p = new THREE.Vector3(...s.p), n = new THREE.Vector3(...s.n), u = new THREE.Vector3(...s.u), v = n.clone().cross(u), ray = new THREE.Ray(), o = new THREE.Vector3(), h = s.size / k.ratio;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const q = j * (NX + 1) + i; o.copy(p).addScaledVector(u, (i / NX - 0.5) * s.size).addScaledVector(v, (j / NY - 0.5) * h); const from = o.clone().addScaledVector(n, 0.16), hit = drips.solid.raycastFirst(ray.set(from, n.clone().negate()), THREE.DoubleSide, 0, 0.4);
      if (hit) { const m = hit.face!.normal.clone(); if (m.dot(n) < 0) m.negate(); hit.point.addScaledVector(n, 0.0024).toArray(this.flat, q * 3); m.toArray(this.up, q * 3); this.see[q] = m.dot(n) > 0.15 ? 1 : 0; } else { o.toArray(this.flat, q * 3); n.toArray(this.up, q * 3); this.see[q] = 0; }
    }
    this.shape();
  }
  private shape() {
    const { position: P, normal: M, color: C } = this.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    for (let q = 0; q < N; q++) { const a = this.air[q] * 0.012; P.setXYZ(q, this.flat[q * 3] + this.up[q * 3] * a, this.flat[q * 3 + 1] + this.up[q * 3 + 1] * a, this.flat[q * 3 + 2] + this.up[q * 3 + 2] * a); C.setXYZW(q, 1, 1, 1, this.see[q]); }
    P.needsUpdate = C.needsUpdate = true; this.mesh.geometry.computeVertexNormals(); M.needsUpdate = true;
  }
  /** 剛貼上：水還在底下，鼓著幾個泡 */
  bubble() { this.air.fill(0); for (let b = 0; b < 6; b++) { const x = 3 + Math.random() * (NX - 6), y = 2 + Math.random() * (NY - 4), r = 2 + Math.random() * 2.2, ry = r * 0.8; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const d = ((i - x) / r) ** 2 + ((j - y) / ry) ** 2; if (d < 1) { const q = j * (NX + 1) + i; this.air[q] = Math.max(this.air[q], (1 - d) ** 1.5); } } } this.shape(); }
  /** 用手指壓過去，把水和空氣趕出來。回傳還剩多少（0..1） */
  press(p: THREE.Vector3, r: number, much: number) { const q3 = new THREE.Vector3(); for (let q = 0; q < N; q++) { if (!this.air[q]) continue; const d = q3.fromArray(this.flat, q * 3).distanceTo(p) / r; if (d < 1) this.air[q] = Math.max(0, this.air[q] - much * (1 - d * d)); } this.shape(); return this.left; }
  get left() { let m = 0; for (const a of this.air) m = Math.max(m, a); return (this.s.air = Math.round(m * 100) / 100); }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
/** 手指底下的貼紙：以螢幕的右邊當成字的方向 */
export function uprightOn(n: THREE.Vector3, right: THREE.Vector3) { const u = right.clone().addScaledVector(n, -right.dot(n)); return u.lengthSq() < 1e-4 ? new THREE.Vector3(1, 0, 0) : u.normalize(); }
