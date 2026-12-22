import * as THREE from 'three';
import { seeThrough } from './post';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Order } from './orders';
import { MAT_Y, type Stage } from './stage';
import { buildTools } from './mod/tools';
import type { Sound } from './sound';
import { buildTray, type TrayItem } from './mod/tray';

const V = THREE.Vector3, D = Math.PI / 180, W = 2.2, H = 0.95, Z = 1.5, SANS = '-apple-system, "Helvetica Neue", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
/** 盒子要印的東西 */
export interface Label { maker: string; name: string; livery: string; color: string; no: number; side: HTMLCanvasElement; hero: HTMLCanvasElement }
const lum = (c: string) => { const k = new THREE.Color(c); return k.r * 0.3 + k.g * 0.6 + k.b * 0.1; };
/** 粗斜體的 LAST / ONE，自己畫的字形：切角、等寬筆畫 */
function logo(g: CanvasRenderingContext2D, x: number, y: number, h: number, ink: string) {
  const w = h * 0.86, t = h * 0.26, c = h * 0.16, L: Record<string, [number, number][][]> = {
    L: [[[0, 0], [t, 0], [t, h - t], [w, h - t], [w, h], [0, h]]], A: [[[c, 0], [w - c, 0], [w, c], [w, h], [w - t, h], [w - t, h * 0.72], [t, h * 0.72], [t, h], [0, h], [0, c]], [[t, h * 0.24], [w - t, h * 0.24], [w - t, h * 0.5], [t, h * 0.5]]],
    S: [[[c, 0], [w, 0], [w, t * 0.9], [t, t * 0.9], [t, h * 0.4], [w - c, h * 0.4], [w, h * 0.4 + c], [w, h - c], [w - c, h], [0, h], [0, h - t * 0.9], [w - t, h - t * 0.9], [w - t, h * 0.63], [c, h * 0.63], [0, h * 0.63 - c], [0, c]]], T: [[[0, 0], [w, 0], [w, t], [w / 2 + t / 2, t], [w / 2 + t / 2, h], [w / 2 - t / 2, h], [w / 2 - t / 2, t], [0, t]]],
    O: [[[c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]], [[t, t], [w - t, t], [w - t, h - t], [t, h - t]]], N: [[[0, 0], [t, 0], [w - t, h * 0.55], [w - t, 0], [w, 0], [w, h], [w - t, h], [t, h * 0.45], [t, h], [0, h]]], E: [[[0, 0], [w, 0], [w, t * 0.85], [t, t * 0.85], [t, h * 0.38], [w * 0.88, h * 0.38], [w * 0.88, h * 0.62], [t, h * 0.62], [t, h - t * 0.85], [w, h - t * 0.85], [w, h], [0, h]]],
  };
  g.fillStyle = ink; ['LAST', 'ONE'].forEach((word, row) => { [...word].forEach((ch, i) => { const ox = x + i * w * 1.1, oy = y + row * h * 1.12; g.beginPath(); for (const p of L[ch]) { p.forEach(([a, b], k) => { const px = ox + a + (2.12 * h - (b + row * h * 1.12)) * 0.2, py = oy + b; if (k) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); } g.fill('evenodd'); }); });
}
/** 磨白的盒角、撕一半的標價貼紙 */
function worn(g: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  let s = seed * 7919 + 3; const r = () => (s = (s * 48271) % 2147483647) / 2147483647; g.fillStyle = 'rgba(225,215,200,.7)';
  for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]]) for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(cx + (r() - 0.5) * 40, cy + (r() - 0.5) * 40, r() * 6, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(225,215,200,.45)'; for (let i = 0; i < 9; i++) { const x = r() * w; g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.moveTo(x, 1); g.lineTo(x + r() * 60, 1); g.stroke(); }
  if (seed % 3) { const x = w * 0.1 + r() * w * 0.3, y = h * 0.8; g.fillStyle = '#efe9dc'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 92, y); g.lineTo(x + 78, y + 14); g.lineTo(x + 96, y + 26); g.lineTo(x + 70, y + 44); g.lineTo(x, y + 44); g.fill(); g.fillStyle = '#222'; g.font = `700 24px ${SANS}`; g.textAlign = 'left'; g.fillText(['350', '420', '480', '39'][seed % 4], x + 10, y + 31); }
}
/** 紙盒正面，2.2：1：左 64% 跟著車色，右 36% 深灰，車頭朝左壓在交界上 */
export function boxFace(l: Label) {
  const c = document.createElement('canvas'), w = (c.width = 1100), h = (c.height = 500), g = c.getContext('2d')!, dark = lum(l.color) < 0.02, grey = dark ? '#5d6164' : '#2b2e30', cut = w * 0.64;
  g.fillStyle = l.color; g.fillRect(0, 0, w, h); g.fillStyle = grey; g.fillRect(cut, 0, w - cut, h); logo(g, 44, 42, 92, grey);
  g.fillStyle = '#fff'; g.textAlign = 'right'; g.font = `500 25px ${SANS}`; g.fillText(l.maker, w - 34, 62, w - cut - 60); g.fillText(l.name, w - 34, 94, w - cut - 60); g.fillRect(w - 34 - 250, 110, 250, 1.5); g.font = `400 20px ${SANS}`; g.fillText(l.livery, w - 34, 140); g.fillText(`最後一台 No.${String(l.no).padStart(4, '0')}`, w - 34, h - 26);
  const k = (w * 0.66) / l.side.width; g.drawImage(l.side, w * 0.29, h - 22 - l.side.height * k * 0.82, l.side.width * k, l.side.height * k); g.textAlign = 'left'; g.fillStyle = grey; g.font = `600 19px ${SANS}`; g.fillText('這真的是最後一台', 46, h - 26); worn(g, w, h, l.no); return c;
}
/** 吊卡的情境背卡，四種背景輪流 */
function backCard(l: Label) {
  const c = document.createElement('canvas'), w = (c.width = 640), h = (c.height = 1024), g = c.getContext('2d')!, kind = l.no % 4; g.fillStyle = ['#16202e', '#4a4038', '#7c93a6', '#6b5840'][kind]; g.fillRect(0, 0, w, h);
  if (kind === 0) for (let i = 0; i < 9; i++) { g.fillStyle = ['#0d141e', '#111b28'][i % 2]; g.fillRect(i * 78 - 10, 120 + ((i * 53) % 120), 74, 500); g.fillStyle = '#e8b04a'; for (let k = 0; k < 14; k++) if ((i * 7 + k * 5) % 3 === 0) g.fillRect(i * 78 + 4 + (k % 3) * 20, 170 + Math.floor(k / 3) * 52 + ((i * 53) % 120), 10, 16); }
  if (kind === 1) for (let i = 0; i < 16; i++) { g.save(); g.translate((i * 137) % w, 140 + ((i * 91) % 380)); g.rotate(((i % 5) - 2) * 0.2); g.fillStyle = ['#c43a2a', '#2f7f86', '#d9a531', '#7b4a8c'][i % 4]; g.font = `900 ${70 + (i % 3) * 34}px ${SANS}`; g.fillText(['64', 'LAST', '最後', 'ONE', '一台'][i % 5], -60, 0); g.restore(); }
  if (kind === 2) { g.fillStyle = '#dfe8ee'; for (const [x, y, s] of [[60, 240, 300], [300, 170, 380], [520, 260, 260]]) { g.beginPath(); g.moveTo(x - s, 620); g.lineTo(x, y); g.lineTo(x + s, 620); g.fill(); } g.fillStyle = '#5b7082'; for (const [x, y, s] of [[180, 380, 220], [470, 360, 260]]) { g.beginPath(); g.moveTo(x - s, 640); g.lineTo(x, y); g.lineTo(x + s, 640); g.fill(); } }
  if (kind === 3) { g.fillStyle = '#a98a5e'; g.fillRect(70, 250, 500, 400); for (let i = 0; i < 7; i++) g.fillRect(70 + i * 76, 216, 44, 40); g.fillStyle = '#3c2f22'; g.beginPath(); g.arc(320, 480, 78, Math.PI, 0); g.fillRect(242, 480, 156, 170); g.fill(); }
  g.fillStyle = 'rgba(20,18,17,.85)'; g.fillRect(0, 560, w, 464); const k = (w * 0.94) / l.hero.width; g.drawImage(l.hero, w * 0.03, 560 - l.hero.height * k * 0.72, l.hero.width * k, l.hero.height * k); logo(g, 34, 34, 46, '#fff'); return c;
}
const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
/** 模型車的盒子：紙盒或吊卡。立著，正面朝 +Z */
function carBox(l: Label, blister: boolean) {
  const g = new THREE.Group(), grey = new THREE.MeshPhysicalMaterial({ color: lum(l.color) < 0.02 ? 0x5d6164 : 0x2b2e30, roughness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.2 }), front = new THREE.MeshPhysicalMaterial({ map: tex(boxFace(l)), roughness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.12 });
  const paper = (w: number, h: number, d: number) => { const b = new THREE.Group(), core = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [grey, new THREE.MeshPhysicalMaterial({ color: l.color, roughness: 0.5, clearcoat: 0.8 }), grey, grey, front, front]); b.add(core); return b; };
  if (!blister) { const b = paper(1.36, 0.618, 0.52); b.position.y = 0.309; g.add(b); g.userData.lid = b; }
  else {
    const w = 0.94, h = w * 1.6, card = new THREE.Mesh(new THREE.BoxGeometry(w - 0.05, h - 0.05, 0.012), [grey, grey, grey, grey, new THREE.MeshStandardMaterial({ map: tex(backCard(l)), roughness: 0.6 }), grey]), clear = seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xdfe6ea, transparent: true, opacity: 0.16, roughness: 0.06, clearcoat: 1, depthWrite: false })); card.position.y = h / 2;
    const shape = new THREE.Shape(), r = 0.06, x = w / 2; shape.moveTo(-x + r, 0); shape.lineTo(x - r, 0); shape.quadraticCurveTo(x, 0, x, r); shape.lineTo(x, h - r); shape.quadraticCurveTo(x, h, x - r, h); shape.lineTo(-x + r, h); shape.quadraticCurveTo(-x, h, -x, h - r); shape.lineTo(-x, r); shape.quadraticCurveTo(-x, 0, -x + r, 0); const hole = new THREE.Path(); hole.moveTo(-0.07, h - 0.07); hole.lineTo(0.07, h - 0.07); hole.lineTo(0, h - 0.03); shape.holes.push(hole);
    const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false }), clear), dome = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.36, 0.34, 4, 0.05).translate(0, 0.62, 0.18), clear), tab = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.07, 0.03, 3, 0.012).translate(0, -0.02, 0.02), clear), small = paper(0.8, 0.364, 0.2); small.position.set(0, 0.21, 0.12);
    const lid = new THREE.Group(); lid.add(plate, dome, tab); g.add(card, small, lid); g.userData.lid = lid; const hero = new THREE.Mesh(new THREE.PlaneGeometry(0.8, (0.8 * l.side.height) / l.side.width), new THREE.MeshBasicMaterial({ map: tex(l.side), alphaTest: 0.5, color: 0xe8e0d6 })); hero.position.set(0, 0.6, 0.2); g.add(hero);
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}

function paperTexture(kind: 'news' | 'mag') {
  const c = document.createElement('canvas'), w = (c.width = c.height = 512), g = c.getContext('2d')!; g.fillStyle = kind === 'news' ? '#cfc8b8' : '#d8d4cc'; g.fillRect(0, 0, w, w);
  if (kind === 'news') { g.fillStyle = '#26241f'; g.font = `900 46px ${SANS}`; g.fillText('模型日報', 22, 56); g.font = `800 25px ${SANS}`; g.fillText('男子再度宣稱：真的是最後一台', 22, 100, 460); g.fillStyle = '#6d685d'; for (let y = 124; y < 500; y += 11) for (let k = 0; k < 3; k++) { if (k === 1 && y > 180 && y < 330) continue; g.fillRect(22 + k * 160, y, 130 - ((y * 7 + k * 31) % 40), 4); } g.fillStyle = '#8f897c'; g.fillRect(182, 186, 134, 140); }
  else { g.fillStyle = '#b9371f'; g.fillRect(0, 0, w, 300); g.fillStyle = '#fff'; g.font = `900 62px ${SANS}`; g.fillText('開起來', 26, 92); g.fillText('像沒在開', 26, 164); g.fillStyle = '#1a1a1a'; g.beginPath(); g.ellipse(270, 262, 200, 44, 0, 0, 7); g.fill(); g.fillStyle = '#e7e3da'; g.beginPath(); g.moveTo(80, 250); g.lineTo(150, 214); g.lineTo(230, 184); g.lineTo(340, 186); g.lineTo(420, 224); g.lineTo(456, 256); g.fill(); g.fillStyle = '#333'; g.font = `700 25px ${SANS}`; g.fillText('KUROSE 全車系，貸款 640 期', 26, 346, 460); g.fillStyle = '#8b867c'; for (let y = 372; y < 500; y += 14) g.fillRect(26, y, 440 - ((y * 13) % 120), 5); }
  return tex(c);
}
/** 揉皺的一張紙，蓋在盒子上 */
function sheet(t: THREE.Texture, seed: number) {
  const g = new THREE.PlaneGeometry(2.0, 1.34, 40, 28).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.sin(x * 9 + seed) * Math.sin(z * 11 + seed * 2), b = Math.abs(Math.sin(x * 5.3 + z * 7.1 + seed * 3)); p.setY(i, a * 0.02 + b * 0.05 - (Math.abs(x) ** 4) * 0.12 - (Math.abs(z) ** 4) * 0.6); }
  const q = g.toNonIndexed(); q.computeVertexNormals(); const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; return m;
}
interface Wad { o: THREE.Object3D; v: THREE.Vector3; t: number }
type Phase = 'cut' | 'open' | 'pack' | 'note' | 'boxes' | 'out' | 'idle' | 'tape' | 'gone';

/** 紙箱：割膠帶、開箱蓋、拿掉包材、看紙條、拿車。交件時反過來 */
export class Unbox {
  phase: Phase = 'idle'; dist = 6; private o!: Order; private g = new THREE.Group(); private tray = buildTray(); private knife = buildTools().sand; private flaps: THREE.Group[] = []; private tapeM!: THREE.Mesh; private wraps: THREE.Object3D[] = []; private bubbles: THREE.InstancedMesh | null = null; private cars: THREE.Group[] = []; private paper!: THREE.Mesh; private box!: THREE.Group; private seal!: THREE.Mesh;
  private wads: Wad[] = []; private cut = 0; private lid = 0; private t = 0; private hold: { x: number; y: number; x0: number; y0: number; far: number } | null = null; private speed = 0; private quiet = 0; private hinted = false; private pulled = 0; private out = 0; private cam = { d: 0, y: 0 }; private blade!: THREE.Group; private ray = new THREE.Raycaster(); private popped = 0; private rubT = 0;
  constructor(private x: { stage: Stage; camera: THREE.PerspectiveCamera; sound: Sound; note(o: Order, done: () => void): void; opened(o: Order): void; stepped(o: Order): void; sent(o: Order): void; again: boolean }) { this.knife.visible = false; this.g.visible = false; x.stage.scene.add(this.g); }
  get on() { return this.phase !== 'idle'; }
  private build(o: Order, labels: Label[]) {
    this.g.clear(); this.o = o; this.g.visible = true; this.g.position.set(0, MAT_Y, 0); this.wads = []; this.wraps = []; this.bubbles = null; this.hold = null; this.quiet = 0; this.hinted = false; this.cam.d = 0; this.x.stage.bench(true); this.tray.show(true);
    const kraft = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.92, side: THREE.DoubleSide }), t = 0.026, wall = (w: number, h: number, d: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), kraft); m.position.set(x, y, z); return m; }; this.box = new THREE.Group(); this.g.add(this.box);
    this.box.add(wall(W, t, Z, 0, t / 2, 0), wall(W, H, t, 0, H / 2, Z / 2), wall(W, H, t, 0, H / 2, -Z / 2), wall(t, H, Z, W / 2, H / 2, 0), wall(t, H, Z, -W / 2, H / 2, 0));
    const label = document.createElement('canvas'); label.width = 512; label.height = 280; const q = label.getContext('2d')!; q.fillStyle = '#e9e5db'; q.fillRect(0, 0, 512, 280); q.fillStyle = '#111'; q.font = `800 44px ${SANS}`; q.fillText('收件人：你', 28, 66); q.font = `600 30px ${SANS}`; q.fillText(`寄件人：${o.who}`, 28, 116); q.fillText('內容物：真的不是模型車', 28, 160); for (let i = 0; i < 60; i++) q.fillRect(28 + i * 7.4, 190, 1 + ((i * 7) % 5), 62); const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.43), new THREE.MeshStandardMaterial({ map: tex(label), roughness: 0.7 })); lab.position.set(-0.5, 0.52, Z / 2 + t / 2 + 0.002); this.box.add(lab);
    // 四片箱蓋：前後兩片在外面，左右兩片在裡面。繞著箱緣轉
    this.flaps = []; for (const [w, d, x, z, ry] of [[Z - 0.02, W * 0.3, W / 2, 0, Math.PI / 2], [Z - 0.02, W * 0.3, -W / 2, 0, -Math.PI / 2], [W, Z / 2 - 0.002, 0, Z / 2, 0], [W, Z / 2 - 0.002, 0, -Z / 2, Math.PI]] as number[][]) { const h = new THREE.Group(), f = new THREE.Mesh(new THREE.BoxGeometry(w, t * 0.7, d), kraft); f.position.z = -d / 2; const k = new THREE.Group(); k.add(f); h.add(k); h.position.set(x, H + (this.flaps.length < 2 ? 0 : t * 0.75), z); h.rotation.y = ry; this.box.add(h); this.flaps.push(k); }
    const tm = seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xb98f55, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.9 })); this.tapeM = new THREE.Mesh(new THREE.BoxGeometry(W + 0.01, 0.004, 0.2), tm); this.tapeM.position.set(0, H + t * 1.3, 0); this.box.add(this.tapeM); this.seal = new THREE.Mesh(new THREE.BoxGeometry(1, 0.005, 0.016), new THREE.MeshBasicMaterial({ color: 0x1b120a })); this.seal.position.set(-W / 2, H + t * 1.3 + 0.002, 0); this.seal.visible = false; this.box.add(this.seal);
    this.cars = labels.map((l, i) => { const b = carBox(l, o.card[i] === 'blister'); this.g.add(b); this.lay(b, i, labels.length); return b; });
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe6e0cf, roughness: 0.9, side: THREE.DoubleSide })); this.paper.position.set(0.6, H * 0.86, 0.16); this.paper.rotation.y = 0.25; this.g.add(this.paper);
    if (!this.blade) { const b = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: 0xb9b7b2, metalness: 1, roughness: 0.3 }), red = new THREE.MeshStandardMaterial({ color: 0xe5381b, roughness: 0.5 }); const s = new THREE.Shape([[0, 0], [0.05, 0.05], [0.05, 0.3], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y))); b.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }), metal), new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.62, 0.05, 3, 0.02).translate(0.025, 0.56, 0.003), red)); b.rotation.set(0.5, 0, -0.55); b.traverse((c) => { c.castShadow = true; }); this.blade = new THREE.Group(); this.blade.add(b); } this.blade.visible = false; this.g.add(this.blade);
    this.box.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true; });
  }
  /** 平躺在箱子裡 */
  private lay(b: THREE.Group, i: number, n: number) { b.visible = true; b.scale.setScalar(n > 1 ? 0.78 : 1); b.rotation.set(-Math.PI / 2, 0, 0); const tall = this.o.card[i] === 'blister'; b.position.set(n > 1 ? (i ? 0.5 : -0.5) : 0, 0.32, tall ? 0.62 : 0.3); if (tall) { b.rotation.set(-Math.PI / 2, 0, Math.PI / 2); b.position.set(n > 1 ? (i ? 0.98 : -0.1) : 0.7, 0.18, n > 1 ? 0 : 0); } }
  start(o: Order, labels: Label[]) { this.build(o, labels); this.cut = 0; this.lid = 0; this.out = 0; this.popped = 0; this.wrap(); this.go((['cut', 'open', 'pack', 'note', 'boxes'] as Phase[])[Math.min(4, o.step)]); }
  private wrap() {
    if (this.o.pack === 'bubble') {
      const g = new THREE.Group(), film = seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xcfdbe0, transparent: true, opacity: 0.28, roughness: 0.12, clearcoat: 1, depthWrite: false })), body = new THREE.Mesh(new RoundedBoxGeometry(W * 0.9, 0.4, Z * 0.84, 4, 0.12), film); g.add(body); const NX = 22, NZ = 14, m = new THREE.Matrix4(); this.bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 12, 7, 0, 7, 0, Math.PI / 2), seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xe4eef2, transparent: true, opacity: 0.42, roughness: 0.05, clearcoat: 1, depthWrite: false })), NX * NZ);
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.bubbles.setMatrixAt(j * NX + i, m.makeTranslation((i / (NX - 1) - 0.5) * W * 0.82 + (j % 2 ? 0.02 : -0.02), 0.2, (j / (NZ - 1) - 0.5) * Z * 0.74)); g.add(this.bubbles); g.position.y = H * 0.56; this.g.add(g); this.wraps = [g];
    } else { const t = paperTexture(this.o.pack); this.wraps = [0, 1, 2].map((i) => { const s = sheet(t, i * 1.7 + 1); s.position.y = H * 0.62 + i * 0.07; s.rotation.y = (i - 1) * 0.12; this.g.add(s); return s; }); }
  }
  private items(): TrayItem[] { return this.x.again && ['cut', 'open', 'pack', 'boxes'].includes(this.phase) ? [{ text: '快轉', kind: 'line', run: () => this.skip() }] : []; }
  private go(p: Phase) {
    this.phase = p; this.t = 0; this.quiet = 0; this.hinted = false; this.pulled = 0; this.hold = null; const i = ['cut', 'open', 'pack', 'note', 'boxes'].indexOf(p); if (i >= 0 && this.o.state === 'box' && this.o.step !== i) { this.o.step = i; this.x.stepped(this.o); }
    this.tapeM.visible = p === 'cut' || p === 'gone'; this.paper.visible = p !== 'boxes' && p !== 'out' && p !== 'tape' && p !== 'gone'; for (const w of this.wraps) w.visible = ['cut', 'open', 'pack'].includes(p); if (i > 1) this.lid = 1;
    this.tray.note(i >= 0 ? `開箱 ${i + 1}/5` : p === 'tape' ? '交件' : '', { cut: '太快會刮到裡面的盒子', open: '手指往上滑', pack: '', note: '客人要改什麼都寫在上面', boxes: '', tape: '封好就寄回去收錢' }[p as 'cut'] ?? ''); this.tray.say({ cut: '用美工刀沿著膠帶割開，慢一點', open: '往上撥，打開箱蓋', pack: this.o.pack === 'bubble' ? '戳泡泡，或直接往上拉開泡泡紙' : '一張一張撥開', note: '有一張紙條，點開看', boxes: '點盒子，拿出車', out: '', tape: '往右拉，把箱子封起來', gone: '寄出去了', idle: '' }[p] || null); this.tray.set(this.items());
  }
  /** 點兩下或按快轉：直接看紙條、拿車 */
  private skip() { if (this.phase === 'boxes') { this.go('out'); return; } this.x.sound.rip(0.8); this.go(this.phase === 'note' ? 'boxes' : 'note'); }
  /** 交件：車放回盒子、裝箱、封膠帶 */
  pack(o: Order, labels: Label[]) { this.build(o, labels); this.lid = 0; this.cut = 0; this.go('tape'); this.tapeM.visible = true; this.tapeM.scale.x = 0.001; }
  /** 再示範一次手勢 */
  again() { this.hinted = false; this.quiet = 0.6; }
  leave() { this.phase = 'idle'; this.g.visible = false; this.g.clear(); this.tray.show(false); this.x.sound.rub(0); this.x.stage.bench(false); }

  // ---------- 手指 ----------
  private last = 0;
  down(x: number, y: number) { const now = performance.now(); if (this.x.again && now - this.last < 280 && this.phase !== 'note' && this.phase !== 'tape') { this.last = 0; this.skip(); return; } this.last = now; this.hold = { x, y, x0: x, y0: y, far: 0 }; this.quiet = 0; this.tray.hint(null); if (this.phase === 'pack' && this.bubbles) this.pop(x, y); }
  drag(dx: number, dy: number, x: number, y: number) { const h = this.hold; if (!h) return; h.x = x; h.y = y; h.far = Math.max(h.far, Math.hypot(x - h.x0, y - h.y0)); this.speed += Math.hypot(dx, dy); if (this.phase === 'pack' && this.bubbles && this.pulled < 0.2) this.pop(x, y); }
  release() {
    const h = this.hold; this.hold = null; this.x.sound.rub(0); if (!h) return; const tap = h.far < 14;
    if (this.phase === 'note' && tap) { this.phase = 'idle'; this.x.sound.pop(900, 0.5); this.x.note(this.o, () => { this.phase = 'note'; this.go('boxes'); }); return; }
    if (this.phase === 'boxes' && (tap || h.y0 - h.y > 40)) { this.x.sound.clunk(0.5); this.go('out'); }
    if (this.phase === 'open' && tap) this.pulled = 1;
  }
  private pop(x: number, y: number) {
    const b = this.bubbles!, r = this.ray, m = new THREE.Matrix4(); r.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.x.camera); const hit = r.intersectObject(b, false)[0]; if (hit?.instanceId === undefined) return; b.getMatrixAt(hit.instanceId, m); if (m.elements[5] < 0.5) return; m.scale(new V(1.1, 0.12, 1.1)); b.setMatrixAt(hit.instanceId, m); b.instanceMatrix.needsUpdate = true; this.x.sound.pop(700 + Math.random() * 900, 0.9); if (++this.popped === 20) this.x.sound.ding([4]);
  }
  private px(p: THREE.Vector3) { const v = p.clone().add(this.g.position).project(this.x.camera); return new THREE.Vector2(((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight); }
  private toss(o: THREE.Object3D) { this.wads.push({ o, v: new V((Math.random() - 0.5) * 2 + 2.2, 2.6, 0.5), t: 0 }); }

  // ---------- 每一格 ----------
  frame(dt: number) {
    this.camera(dt); this.t += dt; const h = this.hold, L = this.px(new V(-W / 2, H, 0)), R = this.px(new V(W / 2, H, 0)), v = this.speed / Math.max(dt, 1 / 120) / Math.min(innerWidth, 560); this.speed = 0; this.quiet = h ? 0 : this.quiet + dt; this.blade.visible = false;
    for (const w of this.wads) { w.t += dt; w.v.y -= 7 * dt; w.o.position.addScaledVector(w.v, dt); w.o.rotation.x += dt * 5; w.o.rotation.z -= dt * 4; w.o.scale.multiplyScalar(Math.exp(-dt * 1.6)); if (w.t > 1) w.o.removeFromParent(); } this.wads = this.wads.filter((w) => w.t < 1);
    if (this.phase === 'cut') {
      if (h) { const u = THREE.MathUtils.clamp((h.x - L.x) / (R.x - L.x), 0, 1), near = Math.abs(h.y - L.y) < 110; this.blade.visible = near; this.blade.position.set((u - 0.5) * W, H + 0.03, 0); if (near && u > this.cut - 0.02 && u < this.cut + 0.22) { if (u > this.cut) this.cut = u; const deep = v > 3.2; this.x.sound.rub(Math.min(1, v * 0.5 + (v > 0.05 ? 0.15 : 0)), deep ? 1400 : 3200, 1.6); if (deep && !this.o.nick && this.cut > 0.15) { this.o.nick = true; this.x.sound.slip(); this.tray.say('太用力，刮到裡面的盒子了'); } } }
      this.seal.visible = this.cut > 0.01 && this.cut <= 0.93; this.seal.scale.x = this.cut * W; this.seal.position.x = -W / 2 + (this.cut * W) / 2; if (this.cut > 0.93) { this.x.sound.rub(0); this.x.sound.pop(500, 0.7); this.go('open'); this.cut = 0; }
    } else if (this.phase === 'open') {
      if (h) this.pulled = Math.max(this.pulled, THREE.MathUtils.clamp((h.y0 - h.y) / (innerHeight * 0.13), 0, 1)); if (this.pulled >= 1) { if (!this.lid) this.x.sound.clunk(0.7); this.lid = Math.min(1, this.lid + dt * 2.4); if (this.lid >= 1) this.go('pack'); } else this.lid = Math.min(0.25, this.pulled * 0.25);
    } else if (this.phase === 'pack') {
      const top = this.wraps[this.wraps.length - 1]; if (!top) this.go('note');
      else if (h) { this.pulled = THREE.MathUtils.clamp(Math.hypot(h.x - h.x0, h.y - h.y0) / (innerHeight * (this.bubbles ? 0.2 : 0.12)), 0, 1); const u = this.bubbles ? Math.max(0, (this.pulled - 0.5) * 2) : this.pulled; top.position.y = (this.bubbles ? H * 0.56 : H * 0.62 + (this.wraps.length - 1) * 0.07) + u * 0.3; if ((this.rubT += dt) > 0.05 && v > 0.1) { this.rubT = 0; if (this.bubbles ? u > 0.05 : true) this.x.sound.rip(Math.min(1, v)); } if (this.pulled >= 1) { this.wraps.pop(); this.toss(top); this.bubbles = null; this.hold = null; this.pulled = 0; this.x.sound.pop(320, 0.8); this.x.sound.ding([this.wraps.length ? 1 : 3]); this.quiet = 0; this.hinted = false; } }
    } else if (this.phase === 'out') {
      this.out = Math.min(1, this.t / 1.1); if (this.out >= 1) { const { o } = this; this.leave(); this.x.opened(o); return; }
    } else if (this.phase === 'tape') {
      if (h) { const u = THREE.MathUtils.clamp((h.x - L.x) / (R.x - L.x), 0, 1); if (u > this.cut && u < this.cut + 0.3) { if ((this.rubT += dt) > 0.04) { this.rubT = 0; this.x.sound.rip(0.7); } this.cut = u; } } this.tapeM.scale.x = Math.max(0.001, this.cut); this.tapeM.position.x = (-W / 2) * (1 - this.cut); if (this.cut > 0.94) { this.tapeM.scale.x = 1; this.tapeM.position.x = 0; this.x.sound.clunk(); this.go('gone'); }
    } else if (this.phase === 'gone') { const u = Math.max(0, this.t - 0.35); this.g.position.x = u * u * 9; if (u > 0.9) { const { o } = this; this.leave(); this.x.sent(o); return; } }
    if (this.phase === 'cut' || this.phase === 'open') for (const o of [...this.wraps, ...this.cars, this.paper]) o.visible = this.lid > 0.12; // 蓋著的時候裡面的東西不要穿出來
    this.pose(); if (this.phase !== 'idle' && !h && this.quiet > 0.7 && !this.hinted) { this.hinted = true; const m = { cut: ['slide', new V(0, H, 0)], open: ['up', new V(0, H, 0.2)], pack: ['up', new V(0, H, 0)], note: ['tap', this.paper.position], boxes: ['tap', new V(0, 0.62, 0)], tape: ['slide', new V(0, H, 0)] }[this.phase as 'cut'] as ['up', THREE.Vector3] | undefined; if (m) { const p = this.px(m[1]); this.tray.hint(m[0], p.x, p.y); } } if (this.quiet > 6) { this.quiet = 1; this.hinted = false; }
    this.x.stage.refreshShadow();
  }
  private pose() {
    const e = THREE.MathUtils.smoothstep(this.lid, 0, 1); this.flaps.forEach((f, i) => { f.rotation.x = (i < 2 ? THREE.MathUtils.smoothstep(this.lid, 0.35, 1) : e) * 3.6; }); // 往外翻開，垂在箱子外面
    if (this.phase === 'boxes' || this.phase === 'out') { const k = Math.min(1, this.phase === 'out' ? 1 : this.t / 0.5), u = k * k * (3 - 2 * k), n = this.cars.length; this.box.visible = u < 0.5; this.cars.forEach((b, i) => { const x = n > 1 ? (i ? 0.62 : -0.62) : 0; b.visible = true; b.scale.setScalar(this.o.card[i] === 'box' ? (n > 1 ? 0.84 : 1.25) : n > 1 ? 0.9 : 1.05); b.position.set(x, 0.005 + (1 - u) * 0.6, 0.2); b.rotation.set(0, (n > 1 ? 0 : 0.22) * (1 - this.out), 0); const lid = b.userData.lid as THREE.Object3D, o = this.out * this.out; lid.position.y = (this.o.card[i] === 'box' ? 0.309 : 0) + o * 1.5; lid.rotation.x = -o * 0.7; if (this.out > 0.7) b.scale.multiplyScalar(1 - (this.out - 0.7) * 2); }); }
    else { this.box.visible = true; if (this.phase === 'tape' || this.phase === 'gone') for (const b of this.cars) b.visible = false; }
  }
  private camera(dt: number) {
    const tallCard = this.o.card.includes('blister'), c = this.x.camera, th = Math.tan((c.fov * D) / 2), A = innerWidth / innerHeight, r = this.tray.room(), close = this.phase === 'boxes' || this.phase === 'out', w = close ? (this.cars.length > 1 ? 2.7 : 2.2) : this.phase === 'cut' || this.phase === 'tape' ? 2.75 : 3.3, d = Math.max(w / 2 / (th * A) / (r.w / innerWidth), (close ? (tallCard ? 2 : 1.7) : 2.4) / 2 / th / (r.h / innerHeight)), k = this.cam.d ? 1 - Math.exp(-dt * 5) : 1; this.cam.d += (d - this.cam.d) * k; const elv = close ? 16 : 47; this.cam.y += (elv - this.cam.y) * k;
    const at = new V(0, MAT_Y + (close ? (tallCard ? 0.8 : 0.5) : 0.55), 0); c.aspect = A; c.setViewOffset(innerWidth, innerHeight, innerWidth * (0.5 - (r.x + r.w / 2) / innerWidth), innerHeight * (0.5 - (r.y + r.h / 2) / innerHeight), innerWidth, innerHeight); c.position.set(0, Math.sin(this.cam.y * D), Math.cos(this.cam.y * D)).multiplyScalar(this.cam.d).add(at); c.lookAt(at); c.updateMatrixWorld(); this.dist = this.cam.d;
  }
}
