import * as THREE from 'three';
import type { ModCar } from './car';
import { FOOT_Z } from './parts';

/**
 * 車尾黏尾翼的那一塊表面。用一張小格子記錄每一點：
 * 高低（鋸剩的凸起、鋸太深的凹痕）、補土、磨掉漆露出的金屬、3 秒膠的白霧。
 * 線鋸、砂紙、補土、膠都只是在改這張格子，所以做壞了看得出來，也修得回來。
 */
const NX = 26, NZ = 104, N = NX * NZ, STEP = 0.0005;
export class Deck {
  readonly mesh: THREE.Mesh;
  readonly h = new Float32Array(N); readonly putty = new Float32Array(N); readonly bare = new Float32Array(N); readonly haze = new Float32Array(N);
  /** 白霧長出來多少（剛黏好時從 0 慢慢變 1） */
  readonly bloom = { value: 1 };
  private base = new Float32Array(N * 3); private up = new Float32Array(N * 3);
  private pos: THREE.BufferAttribute; private nrm: THREE.BufferAttribute; private look: THREE.BufferAttribute;
  private dirty = true; private x0: number; private x1: number; private z: number; private mx: number;

  constructor(car: ModCar) {
    const { x0, x1, z, at } = car.deck, g = new THREE.BufferGeometry(), idx: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    this.mx = car.deck.mount[0]; this.x0 = x0; this.x1 = x1; this.z = z;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      // 外圈多伸出去一點、壓低一點，跟車殼之間才不會漏縫
      const o = j * NX + i, edge = i === 0 || j === 0 || i === NX - 1 || j === NZ - 1, k = edge ? 1.012 : 1, x = (x0 + x1) / 2 + (this.xOf(i) - (x0 + x1) / 2) * k, zz = this.zOf(j) * k;
      a.set(...at(x, zz)); b.set(...at(x + 1e-3, zz)).sub(a); c.set(...at(x, zz + 1e-3)).sub(a); c.cross(b).normalize();
      this.base.set([a.x, a.y - (edge ? 0.0012 : 0), a.z], o * 3); this.up.set([c.x, c.y, c.z], o * 3);
      if (i && j) idx.push(o - NX - 1, o - 1, o - NX, o - NX, o - 1, o);
    }
    g.setAttribute('position', (this.pos = new THREE.BufferAttribute(new Float32Array(N * 3), 3))); g.setAttribute('normal', (this.nrm = new THREE.BufferAttribute(new Float32Array(N * 3), 3)));
    g.setAttribute('aLook', (this.look = new THREE.BufferAttribute(new Float32Array(N * 3), 3))); g.setIndex(idx);
    const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.74, 0.74, 0.72), roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uBloom = this.bloom;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLook; varying vec3 vLook, vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook; vAt = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLook, vAt; uniform float uBloom; float ruff;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float blot(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        { float g = blot(vAt.xz * vec2(900., 160.)), b = smoothstep(.25, .75, vLook.y + (g - .5) * .35), p = smoothstep(.15, .5, vLook.x), w = clamp(vLook.z * uBloom * (.65 + .7 * blot(vAt.xz * 130.)), 0., 1.);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .2, .205) * (.8 + .4 * g), b);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .135, .07) * (.9 + .2 * g), p);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .43, .58), w * .85); ruff = max(max(b, p), w); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .8, ruff);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - ruff;');
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.update();
  }
  private xOf(i: number) { return this.x0 + ((this.x1 - this.x0) * i) / (NX - 1); }
  private zOf(j: number) { return -this.z + (2 * this.z * j) / (NZ - 1); }

  /** 半徑內的每一格，k 是中心 1、邊緣 0 */
  brush(x: number, z: number, r: number, f: (o: number, k: number) => void) {
    const sx = (this.x1 - this.x0) / (NX - 1), sz = (2 * this.z) / (NZ - 1);
    for (let j = Math.max(0, Math.ceil((z - r + this.z) / sz)); j < NZ && this.zOf(j) <= z + r; j++) for (let i = Math.max(0, Math.ceil((x - r - this.x0) / sx)); i < NX && this.xOf(i) <= x + r; i++) {
      const d = Math.hypot(this.xOf(i) - x, this.zOf(j) - z) / r; if (d < 1) f(j * NX + i, (1 - d * d) ** 2);
    }
    this.dirty = true;
  }

  /** 鋸片從 x = a 走到 b（車頭方向），離表面 y。腳座的位置會留下 y 高的凸起；鋸進車殼的地方變成凹痕 */
  saw(a: number, b: number, y: number, foot: { hx: number; hz: number }, mx: number, mz: number) {
    for (let i = 0; i < NX; i++) {
      const x = this.xOf(i); if (x < a || x >= b) continue;
      for (let j = 0; j < NZ; j++) {
        const o = j * NX + i, z = Math.abs(this.zOf(j) - mz), on = Math.abs(x - mx) <= foot.hx + 0.003 && Math.abs(z - FOOT_Z) <= foot.hz + 0.003;
        if (on) { this.h[o] = y; this.bare[o] = 1; this.haze[o] = 0; } else if (y < 0 && Math.abs(z - FOOT_Z) < 0.055 && this.h[o] > y) { this.h[o] = y; this.bare[o] = 1; }
      }
    }
    this.dirty = true;
  }
  /** 砂紙：只磨得到凸出來的地方，凹痕磨不掉。順便磨掉白霧和一點漆 */
  sand(x: number, z: number, r: number, much: number) {
    let took = 0;
    this.brush(x, z, r, (o, k) => {
      const a = much * k; if (this.h[o] > 0) { const n = Math.max(0, this.h[o] - a); took += this.h[o] - n; this.h[o] = n; }
      if (this.haze[o] > 0) { took += Math.min(this.haze[o], a * 90) * 0.01; this.haze[o] = Math.max(0, this.haze[o] - a * 90); }
      if (this.h[o] > -0.001) { this.bare[o] = Math.min(1, this.bare[o] + a * 45); if (!this.h[o]) this.putty[o] = Math.max(0, this.putty[o] - a * 12); }
    });
    return took;
  }
  /** 補土：按住越久堆越高 */
  fill(x: number, z: number, r: number, much: number) { this.brush(x, z, r, (o, k) => { this.h[o] = Math.min(0.03, this.h[o] + much * k); this.putty[o] = Math.min(1, this.putty[o] + much * k * 160); }); }
  /** 手指抹過去：高低差變小 */
  smear(x: number, z: number, r: number, much: number) {
    const old = this.h.slice();
    this.brush(x, z, r, (o, k) => {
      if (this.putty[o] < 0.05) return;
      const i = o % NX, j = (o - i) / NX; let s = 0, n = 0;
      for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) if (i + p >= 0 && i + p < NX && j + q >= 0 && j + q < NZ) { s += old[(j + q) * NX + i + p]; n++; }
      this.h[o] += (s / n - old[o]) * Math.min(1, much * k);
    });
  }
  /** 膠溢出來：腳座四周一圈白霧和一道凸起 */
  spill(x: number, z: number, much: number, foot: { hx: number; hz: number }) {
    const wide = 0.018 + 0.05 * Math.min(1, much), H = foot.hx + wide, Z = foot.hz + wide;
    this.brush(x, z, Math.max(H, Z) * 1.5, (o) => {
      const i = o % NX, j = (o - i) / NX, dx = Math.max(0, Math.abs(this.xOf(i) - x) - foot.hx), dz = Math.max(0, Math.abs(this.zOf(j) - z) - foot.hz), k = Math.max(0, 1 - Math.hypot(dx, dz) / wide);
      this.haze[o] = Math.max(this.haze[o], Math.min(1, much * 1.6) * Math.sqrt(k)); this.h[o] = Math.max(this.h[o], 0.007 * Math.min(1, much) * k * k);
    });
  }

  /** 還有多糟：高低不平、凹痕、白霧。數值是每一格平均下來，乘上面積，越小越好。鴨尾整片蓋住的地方看不到，不算 */
  flaws(wing: string | null = null) { const mx = this.mx; let bump = 0, pit = 0, haze = 0; for (let o = 0; o < N; o++) { if (wing === 'duck' && Math.abs(this.xOf(o % NX) - mx) < 0.05) continue; if (this.h[o] > 0) bump += this.h[o]; else pit -= this.h[o]; haze += this.haze[o]; } return { bump: bump * 0.5, pit: pit * 0.5, haze: haze * 0.01 }; }

  update() {
    if (!this.dirty) return;
    this.dirty = false;
    const p = this.pos.array as Float32Array, n = this.nrm.array as Float32Array, l = this.look.array as Float32Array, { h, base, up } = this;
    for (let o = 0, q = 0; o < N; o++, q += 3) { p[q] = base[q] + up[q] * h[o]; p[q + 1] = base[q + 1] + up[q + 1] * h[o]; p[q + 2] = base[q + 2] + up[q + 2] * h[o]; l[q] = this.putty[o]; l[q + 1] = this.bare[o]; l[q + 2] = this.haze[o]; }
    const sx = (2 * (this.x1 - this.x0)) / (NX - 1), sz = (4 * this.z) / (NZ - 1);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const o = j * NX + i, dx = (h[o + (i < NX - 1 ? 1 : 0)] - h[o - (i ? 1 : 0)]) / sx, dz = (h[o + (j < NZ - 1 ? NX : 0)] - h[o - (j ? NX : 0)]) / sz;
      let x = up[o * 3] - dx, y = up[o * 3 + 1], z = up[o * 3 + 2] - dz; const k = 1 / Math.hypot(x, y, z); x *= k; y *= k; z *= k; n[o * 3] = x; n[o * 3 + 1] = y; n[o * 3 + 2] = z;
    }
    this.pos.needsUpdate = this.nrm.needsUpdate = this.look.needsUpdate = true;
  }

  // ---------- 存檔 ----------
  save() {
    if (!this.h.some((v) => v) && !this.bare.some((v) => v) && !this.haze.some((v) => v) && !this.putty.some((v) => v)) return '';
    const b = new Uint8Array(N * 4);
    for (let o = 0; o < N; o++) { b[o] = Math.round(Math.min(127, Math.max(-127, this.h[o] / STEP))) + 128; b[N + o] = this.putty[o] * 255; b[2 * N + o] = this.bare[o] * 255; b[3 * N + o] = this.haze[o] * 255; }
    let s = ''; for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096));
    return btoa(s);
  }
  load(text: string) {
    let b = ''; try { b = atob(text); } catch { /* 壞掉的當作沒有 */ }
    const ok = b.length === N * 4;
    for (let o = 0; o < N; o++) { this.h[o] = ok ? (b.charCodeAt(o) - 128) * STEP : 0; this.putty[o] = ok ? b.charCodeAt(N + o) / 255 : 0; this.bare[o] = ok ? b.charCodeAt(2 * N + o) / 255 : 0; this.haze[o] = ok ? b.charCodeAt(3 * N + o) / 255 : 0; }
    this.bloom.value = 1; this.dirty = true; this.update();
  }
}
