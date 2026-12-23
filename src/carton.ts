import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SANS, texture } from './boxart';
import { BRAND } from './names';
import { TEXT } from './text';
import type { Order } from './orders';
import { seeThrough } from './post';

/** 寄來的瓦楞紙箱。W、H、Z 是箱子的寬、高、深 */
export const W = 2.2, H = 0.95, Z = 1.5;
const tx = TEXT.parcel;
const T = 0.026, { smoothstep } = THREE.MathUtils;

function paperTexture(kind: 'news' | 'mag') {
  const c = document.createElement('canvas'), w = (c.width = c.height = 512), g = c.getContext('2d')!; g.fillStyle = kind === 'news' ? '#cfc8b8' : '#d8d4cc'; g.fillRect(0, 0, w, w);
  if (kind === 'news') { g.fillStyle = '#26241f'; g.font = `900 46px ${SANS}`; g.fillText(tx.paper, 22, 56); g.font = `800 25px ${SANS}`; g.fillText(tx.news, 22, 100, 460); g.fillStyle = '#6d685d'; for (let y = 124; y < 500; y += 11) for (let k = 0; k < 3; k++) { if (k === 1 && y > 180 && y < 330) continue; g.fillRect(22 + k * 160, y, 130 - ((y * 7 + k * 31) % 40), 4); } g.fillStyle = '#8f897c'; g.fillRect(182, 186, 134, 140); }
  else { g.fillStyle = '#b9371f'; g.fillRect(0, 0, w, 300); g.fillStyle = '#fff'; g.font = `900 62px ${SANS}`; g.fillText(tx.mag[0], 26, 92); g.fillText(tx.mag[1], 26, 164); g.fillStyle = '#1a1a1a'; g.beginPath(); g.ellipse(270, 262, 200, 44, 0, 0, 7); g.fill(); g.fillStyle = '#e7e3da'; g.beginPath(); g.moveTo(80, 250); g.lineTo(150, 214); g.lineTo(230, 184); g.lineTo(340, 186); g.lineTo(420, 224); g.lineTo(456, 256); g.fill(); g.fillStyle = '#333'; g.font = `700 25px ${SANS}`; g.fillText(tx.ad(BRAND), 26, 346, 460); g.fillStyle = '#8b867c'; for (let y = 372; y < 500; y += 14) g.fillRect(26, y, 440 - ((y * 13) % 120), 5); }
  return texture(c);
}
/** 揉皺的一張紙，蓋在盒子上 */
function sheet(t: THREE.Texture, seed: number) {
  const g = new THREE.PlaneGeometry(2.0, 1.34, 40, 28).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.sin(x * 9 + seed) * Math.sin(z * 11 + seed * 2), b = Math.abs(Math.sin(x * 5.3 + z * 7.1 + seed * 3)); p.setY(i, a * 0.02 + b * 0.05 - (Math.abs(x) ** 4) * 0.12 - (Math.abs(z) ** 4) * 0.6); }
  const q = g.toNonIndexed(); q.computeVertexNormals(); return new THREE.Mesh(q, new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.DoubleSide }));
}
/** 紙箱和裡面的包材。lid 是箱蓋開多少，cut 是膠帶割到哪（或貼到哪），都是 0..1 */
export class Carton {
  readonly root = new THREE.Group(); readonly tape: THREE.Mesh; readonly blade = new THREE.Group(); readonly paper: THREE.Mesh; wraps: THREE.Object3D[] = []; bubbles: THREE.InstancedMesh | null = null; lid = 0;
  private flaps: THREE.Group[] = []; private seal: THREE.Mesh;
  constructor(o: Order) {
    const kraft = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.92, side: THREE.DoubleSide }), wall = (w: number, h: number, d: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), kraft); m.position.set(x, y, z); this.root.add(m); };
    wall(W, T, Z, 0, T / 2, 0); wall(W, H, T, 0, H / 2, Z / 2); wall(W, H, T, 0, H / 2, -Z / 2); wall(T, H, Z, W / 2, H / 2, 0); wall(T, H, Z, -W / 2, H / 2, 0);
    const label = document.createElement('canvas'); label.width = 512; label.height = 280; const q = label.getContext('2d')!; q.fillStyle = '#e9e5db'; q.fillRect(0, 0, 512, 280); q.fillStyle = '#111'; q.font = `800 44px ${SANS}`; q.fillText(tx.to, 28, 66); q.font = `600 30px ${SANS}`; q.fillText(tx.from(o.who), 28, 116); q.fillText(tx.inside, 28, 160); for (let i = 0; i < 60; i++) q.fillRect(28 + i * 7.4, 190, 1 + ((i * 7) % 5), 62);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.43), new THREE.MeshStandardMaterial({ map: texture(label), roughness: 0.7 })); lab.position.set(-0.5, 0.52, Z / 2 + T / 2 + 0.002); this.root.add(lab);
    // 四片箱蓋：前後兩片在外面，左右兩片在裡面。繞著箱緣轉
    for (const [w, d, x, z, ry] of [[Z - 0.02, W * 0.3, W / 2, 0, Math.PI / 2], [Z - 0.02, W * 0.3, -W / 2, 0, -Math.PI / 2], [W, Z / 2 - 0.002, 0, Z / 2, 0], [W, Z / 2 - 0.002, 0, -Z / 2, Math.PI]] as number[][]) { const h = new THREE.Group(), f = new THREE.Mesh(new THREE.BoxGeometry(w, T * 0.7, d), kraft), k = new THREE.Group(); f.position.z = -d / 2; k.add(f); h.add(k); h.position.set(x, H + (this.flaps.length < 2 ? 0 : T * 0.75), z); h.rotation.y = ry; this.root.add(h); this.flaps.push(k); }
    this.tape = new THREE.Mesh(new THREE.BoxGeometry(W + 0.01, 0.004, 0.2), seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xb98f55, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.9 }))); this.tape.position.set(0, H + T * 1.3, 0); this.seal = new THREE.Mesh(new THREE.BoxGeometry(1, 0.005, 0.016), new THREE.MeshBasicMaterial({ color: 0x1b120a })); this.seal.position.set(-W / 2, H + T * 1.3 + 0.002, 0); this.seal.visible = false; this.root.add(this.tape, this.seal);
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe6e0cf, roughness: 0.9, side: THREE.DoubleSide })); this.paper.position.set(0.6, H * 0.86, 0.16); this.paper.rotation.y = 0.25; this.root.add(this.paper);
    const b = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: 0xb9b7b2, metalness: 1, roughness: 0.3 }), red = new THREE.MeshStandardMaterial({ color: 0xe5381b, roughness: 0.5 }), s = new THREE.Shape([[0, 0], [0.05, 0.05], [0.05, 0.3], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y))); b.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }), metal), new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.62, 0.05, 3, 0.02).translate(0.025, 0.56, 0.003), red)); b.rotation.set(0.5, 0, -0.55); this.blade.add(b); this.blade.visible = false; this.root.add(this.blade);
    this.root.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true; }); this.pose();
  }
  /** 放進包材 */
  wrap(kind: Order['pack']) {
    if (kind === 'bubble') {
      const g = new THREE.Group(), film = seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xcfdbe0, transparent: true, opacity: 0.28, roughness: 0.12, clearcoat: 1, depthWrite: false })); g.add(new THREE.Mesh(new RoundedBoxGeometry(W * 0.9, 0.3, Z * 0.9, 4, 0.12), film)); const NX = 22, NZ = 14, m = new THREE.Matrix4(); this.bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 12, 7, 0, 7, 0, Math.PI / 2), seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xe4eef2, transparent: true, opacity: 0.42, roughness: 0.05, clearcoat: 1, depthWrite: false })), NX * NZ);
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.bubbles.setMatrixAt(j * NX + i, m.makeTranslation((i / (NX - 1) - 0.5) * W * 0.82 + (j % 2 ? 0.02 : -0.02), 0.15, (j / (NZ - 1) - 0.5) * Z * 0.78)); g.add(this.bubbles); g.position.y = H * 0.72; this.root.add(g); this.wraps = [g];
    } else { const t = paperTexture(kind); this.wraps = [0, 1, 2].map((i) => { const s = sheet(t, i * 1.7 + 1); s.castShadow = s.receiveShadow = true; s.position.y = H * 0.66 + i * 0.07; s.rotation.y = (i - 1) * 0.12; this.root.add(s); return s; }); }
  }
  /** 膠帶割到哪：割開的地方一條黑線 */
  slit(u: number) { this.seal.visible = u > 0.01; this.seal.scale.x = Math.max(0.001, u * W); this.seal.position.x = -W / 2 + (u * W) / 2; }
  /** 膠帶貼到哪 */
  stick(u: number) { this.tape.visible = true; this.tape.scale.x = Math.max(0.001, u); this.tape.position.x = (-W / 2) * (1 - u); }
  /** 往外翻開，垂在箱子外面；左右兩片晚一點 */
  pose() { const e = smoothstep(this.lid, 0, 1); this.flaps.forEach((f, i) => { f.rotation.x = (i < 2 ? smoothstep(this.lid, 0.35, 1) : e) * 3.6; }); }
  free() { this.root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || m.userData.lent) return; m.geometry.dispose(); for (const k of [m.material].flat() as THREE.MeshStandardMaterial[]) { k.map?.dispose(); k.dispose(); } }); this.root.removeFromParent(); }
}
