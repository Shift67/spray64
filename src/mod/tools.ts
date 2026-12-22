import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT } from '../cars/kit';

/** 工具的原點都在尖端，拿在手上的那一頭朝上、朝玩家 */
export type ToolName = 'driver' | 'saw' | 'sand' | 'putty' | 'glue';
const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const RED = std(0xc22c14, 0.42), WOOD = std(0x8a5b30, 0.6), GRIT = std(0x6b4a2c, 1), PASTE = std(0x9b5438, 0.85), WHITE = std(0xd9d7d0, 0.4);
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; };
const cyl = (a: number, b: number, h: number, y: number, m: THREE.Material, n = 28) => mesh(new THREE.CylinderGeometry(a, b, h, n).translate(0, y + h / 2, 0), m);

export function buildTools(): Record<ToolName, THREE.Group> {
  const g = (...o: THREE.Object3D[]) => { const t = new THREE.Group(); t.add(...o); t.visible = false; return t; };
  // 螺絲起子：握把有六道溝，轉的時候看得出來
  const grip = new THREE.Shape(); for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, r = 0.062 + 0.007 * Math.cos(a * 6); if (i) grip.lineTo(Math.cos(a) * r, Math.sin(a) * r); else grip.moveTo(r, 0); // 最後一點不能跟第一點重疊，不然法線會壞掉
  }
  const driver = g(cyl(0.009, 0.003, 0.03, 0, MAT.steel, 12), cyl(0.011, 0.011, 0.36, 0.03, MAT.steel), mesh(new THREE.ExtrudeGeometry(grip, { depth: 0.34, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.02, bevelSegments: 3 }).rotateX(-Math.PI / 2).translate(0, 0.4, 0), RED), cyl(0.05, 0.05, 0.02, 0.765, MAT.black));
  // 線鋸：U 形弓架加一條細鋸片，沿 X 拉
  const bow = new THREE.CatmullRomCurve3([[-0.52, 0, 0], [-0.52, 0.02, 0.1], [-0.5, 0.1, 0.42], [0, 0.13, 0.5], [0.5, 0.1, 0.42], [0.52, 0.02, 0.1], [0.52, 0, 0]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.25);
  const saw = g(mesh(new THREE.BoxGeometry(1.04, 0.0035, 0.012), MAT.steel), mesh(new THREE.TubeGeometry(bow, 60, 0.013, 10), MAT.steel), mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.3, 24).rotateZ(Math.PI / 2).translate(0.7, 0, 0), WOOD));
  for (const x of [-0.52, 0.52]) saw.add(mesh(new THREE.SphereGeometry(0.022, 16, 12).translate(x, 0, 0), MAT.gun));
  const sand = g(mesh(new RoundedBoxGeometry(0.15, 0.04, 0.085, 3, 0.008).translate(0, 0.026, 0), WOOD), mesh(new RoundedBoxGeometry(0.154, 0.008, 0.089, 2, 0.003).translate(0, 0.004, 0), GRIT));
  const putty = g(mesh(new THREE.SphereGeometry(0.03, 20, 14).scale(1.15, 0.5, 1).translate(0, 0.008, 0), PASTE), mesh(new RoundedBoxGeometry(0.05, 0.01, 0.42, 3, 0.004).translate(0, 0, 0.2).rotateX(-0.75).translate(0, 0.012, 0), WOOD));
  const glue = g(cyl(0.014, 0.004, 0.09, 0, WHITE, 16), cyl(0.05, 0.02, 0.05, 0.085, MAT.black), mesh(new RoundedBoxGeometry(0.15, 0.24, 0.085, 4, 0.025).translate(0, 0.25, 0), WHITE), mesh(new THREE.BoxGeometry(0.152, 0.1, 0.087).translate(0, 0.25, 0), RED));
  glue.children.forEach((c) => c.rotateZ(-0.5)); glue.children.forEach((c) => c.rotateX(0.25));
  return { driver, saw, sand, putty, glue };
}

/** 鋸屑、磨出來的粉、輪子磨到時掉的橡皮：小碎片往下掉，落在桌上慢慢消失 */
const N = 160;
export class Dust {
  readonly mesh: THREE.InstancedMesh; floor = -1;
  private p = new Float32Array(N * 3); private v = new Float32Array(N * 3); private life = new Float32Array(N); private next = 0; private m = new THREE.Matrix4(); private c = new THREE.Color(); private live = false;
  constructor() { this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), std(0xffffff, 0.9), N); this.mesh.frustumCulled = false; for (let i = 0; i < N; i++) { this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); this.mesh.setColorAt(i, this.c.set(0xffffff)); } }
  puff(at: THREE.Vector3, n: number, color: number, spread = 0.03, up = 0.25) {
    for (; n > 0; n--) {
      const i = this.next; this.next = (i + 1) % N; const r = () => Math.random() - 0.5;
      this.p.set([at.x + r() * spread, at.y + 0.004, at.z + r() * spread], i * 3); this.v.set([r() * 0.5, up * (0.4 + Math.random()), r() * 0.5 + 0.12], i * 3); this.life[i] = 0.9 + Math.random() * 0.8; this.mesh.setColorAt(i, this.c.set(color).multiplyScalar(0.7 + Math.random() * 0.5));
    }
    this.mesh.instanceColor!.needsUpdate = true; this.live = true;
  }
  update(dt: number) {
    if (!this.live) return;
    this.live = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt; this.live = true; const q = i * 3; this.v[q + 1] -= 2.6 * dt; for (let k = 0; k < 3; k++) this.p[q + k] += this.v[q + k] * dt;
      if (this.p[q + 1] < this.floor) { this.p[q + 1] = this.floor; this.v[q] = this.v[q + 1] = this.v[q + 2] = 0; }
      const s = Math.max(0, Math.min(1, this.life[i] * 3)) * (0.0035 + (i % 5) * 0.0011); this.mesh.setMatrixAt(i, this.m.makeRotationY(i).scale(new THREE.Vector3(s, s * 0.6, s)).setPosition(this.p[q], this.p[q + 1], this.p[q + 2]));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
