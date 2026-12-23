import * as THREE from 'three';
import type { Label } from './boxart';
import { Carton, H, W } from './carton';
import type { Doll } from './doll';
import { aim, newShot, type Look, type Shot } from './framing';
import { InHand, type Held, type Spot } from './inhand';
import { buildTray, type HintKind, type TrayItem } from './mod/tray';
import type { Order } from './orders';
import { BOX, Blister, PaperBox, type Pack, type Tug } from './packs';
import type { Sound } from './sound';
import { MAT_Y, type Stage } from './stage';
import { TEXT } from './text';
import { size } from './size';

const V3 = THREE.Vector3, D = Math.PI / 180, { clamp, lerp, smoothstep } = THREE.MathUtils, T = TEXT.unbox;
const flat = (yaw = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, yaw * D, 'XYZ')), stood = (yaw: number) => new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), yaw * D);
/** 這一箱的其中一台：盒子上印什麼、出廠樣子的替身、把真的車換成這一台 */
export interface Goods { label: Label; doll: Doll; lend(): Held }
/** cut 割膠帶、open 開箱蓋、pack 拿包材、note 看紙條、pick 從箱子裡拿起來、hand 拿在手上開、aside 放旁邊換下一盒、grab 直接從箱子拿車殼、grip 插上握把；stow 裝回去、load 放進箱子、tape 封箱、gone 寄走 */
type Phase = 'idle' | 'cut' | 'open' | 'pack' | 'note' | 'pick' | 'hand' | 'aside' | 'grab' | 'grip' | 'stow' | 'load' | 'tape' | 'gone';
const FIRST: Phase[] = ['cut', 'open', 'pack', 'note'], TUGS: Record<Tug, number> = { flap: 1, peel: 1, slide: 2, lid: 3, take: 4 }, RIGHT = { box: 0.92, blister: 0.567 };
interface Move { o: THREE.Object3D; t: number; secs: number; from: Spot; to: Spot; arc: number; then?: () => void }

/** 收到一箱：割膠帶、開箱蓋、拿掉包材、看紙條，再一盒一盒拿起來開。交件時反過來 */
export class Unbox {
  phase: Phase = 'idle'; readonly shot = newShot(); readonly hands: InHand;
  private o!: Order; private goods: Goods[] = []; private packs: Pack[] = []; private seq: number[] = []; private k = 0; private g = new THREE.Group(); private carton!: Carton; private tray = buildTray(); 
  private wads: { o: THREE.Object3D; v: THREE.Vector3; t: number }[] = []; private moves: Move[] = []; private cut = 0; private t = 0; private touch: { x: number; y: number; x0: number; y0: number; far: number } | null = null; private speed = 0; private quiet = 0; private hinted = false; private pulled = 0; private ray = new THREE.Raycaster(); private popped = 0; private rubT = 0; private car: Held | null = null; private offer = false; /** 車殼拿起來之後，留在箱子裡的底盤 */ private rest: THREE.Object3D | null = null; private dock: Spot = { p: new V3(), q: new THREE.Quaternion(), s: 1 };
  constructor(private x: { stage: Stage; camera: THREE.PerspectiveCamera; sound: Sound; note(o: Order, done: () => void): void; opened(o: Order): void; stepped(o: Order): void; sent(o: Order): void; gleam(): void; /** 握把上，車該在的位置 */ grip(): Spot; again: boolean }) {
    x.stage.scene.add(this.g); this.hands = new InHand({ scene: x.stage.scene, sound: x.sound, gleam: () => x.gleam(), next: (tug) => { this.save(TUGS[tug]); this.fresh(); }, grabbed: () => this.clear(), out: () => this.out() });
  }
  get on() { return this.phase !== 'idle'; }
  /** 景深對焦的距離 */
  get dist() { return this.shot.d || 6; }

  // ---------- 進出 ----------
  private build(o: Order, goods: Goods[], from: Shot | null) {
    this.o = o; this.goods = goods; this.cut = 0; this.t = 0; this.popped = 0; this.fast = this.auto = false; this.moves = []; this.wads = []; this.touch = null; this.shot.d = 0; if (from) Object.assign(this.shot, from, { at: from.at.clone() });
    this.x.stage.bench(true); this.x.stage.lamp.visible = false; this.tray.show(true); this.carton = new Carton(o); this.carton.root.position.set(0, MAT_Y, 0); this.g.add(this.carton.root);
    this.packs = goods.map((q, i) => (o.card[i] === 'blister' ? new Blister(q.label) : new PaperBox(q.label))); this.packs.forEach((p, i) => { p.pose(); this.put(p.root, this.lay(i)); this.g.add(p.root); });
  }
  /** 新手第一張：沒有盒子，車殼就放在底盤上 */
  startBare(o: Order, car: Held, rest: THREE.Object3D) {
    this.build(o, [], null); this.car = car; this.rest = rest; this.g.add(car.root); this.put(car.root, { p: new V3(0, MAT_Y + 0.03 + car.stand, 0), q: stood(0), s: 1 }); this.go(o.step ? 'grab' : 'cut');
  }
  start(o: Order, goods: Goods[], from: Shot | null = null) {
    this.build(o, goods, from); this.seq = goods.map((_, i) => goods.length - 1 - i); this.k = Math.min(goods.length - 1, Math.max(0, (o.step - 4) >> 3)); const sub = o.step < 4 ? 0 : (o.step - 4) & 7; if (o.step < 3) this.carton.wrap(o.pack);
    this.seq.forEach((i, at) => { if (at > this.k || (at === this.k && sub === 0)) this.fill(i); }); if (o.step < 4) { this.go(FIRST[o.step]); return; } this.carton.lid = 1; if (sub === 0 && this.k === 0) { this.go('pick'); return; }
    // 接著上次：前面開過的車停在旁邊，還沒開的等在後面
    this.carton.root.visible = false; this.seq.forEach((i, at) => { if (at < this.k) { this.packs[i].root.visible = false; this.park(i); } else if (at > this.k) this.put(this.packs[i].root, this.wait(i)); }); const i = this.seq[this.k], p = this.packs[i], tug = p.tugs.find((q) => TUGS[q] === sub) ?? p.tugs[0]; this.hold(i, tug, null);
  }
  /** 吊卡看得到裡面的車：還沒輪到的先放替身 */
  private fill(i: number) { const p = this.packs[i], { root } = this.goods[i].doll; if (p.kind !== 'blister') return; const b = new THREE.Box3(); root.updateMatrixWorld(true); for (const m of root.children as THREE.Mesh[]) b.union(new THREE.Box3().copy(m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox!)).applyMatrix4(m.matrix)); const k = p.fit(b.getSize(new V3())), c = b.getCenter(new V3()); root.scale.setScalar(k); root.position.set(-c.x * k, -b.min.y * k, -c.z * k); root.rotation.set(0, 0, 0); p.seat.add(root); }
  /** 交件：車裝回盒子、放進箱子、封膠帶。i 是現在桌上那台 */
  pack(o: Order, goods: Goods[], i: number, from: Shot | null, bare: Held | null = null) {
    this.build(o, goods, from); if (bare) { this.car = bare; this.carton.lid = 1; this.carton.root.position.x = -5; this.g.add(bare.root); this.put(bare.root, { p: new V3(0, MAT_Y + bare.stand, 0), q: stood(bare.yaw), s: 1 }); this.go('stow'); this.load(bare.root, { p: new V3(0, MAT_Y + 0.03 + bare.stand, 0), q: stood(0), s: 1 }); return; } this.seq = [i]; goods.forEach((_, q) => { if (q !== i) this.fill(q); }); this.carton.lid = 1; this.carton.root.position.x = -5; this.packs.forEach((p, q) => { if (q !== i) { this.carton.root.attach(p.root); this.put(p.root, this.lay(q, true)); } }); this.car = goods[i].lend(); this.car.root.position.set(0, MAT_Y + this.car.stand, 0); this.car.root.quaternion.copy(stood(this.car.yaw)); this.car.root.scale.setScalar(1); this.x.stage.scene.add(this.car.root); this.hands.stow(this.packs[i], this.car); this.go('stow');
  }
  leave() {
    if (this.phase === 'idle') return; this.phase = 'idle'; this.x.sound.rub(0); if (this.rest && this.car) { this.car.root.add(this.rest); this.rest.position.set(0, 0, 0); this.rest.quaternion.identity(); this.rest.scale.setScalar(1); } this.rest = null; this.car?.root.removeFromParent(); this.hands.drop(); this.car = null; this.tray.show(false); this.tray.note(); this.x.stage.bench(false); this.x.stage.lamp.visible = true; for (const q of this.goods) q.doll.root.removeFromParent();
    for (const w of this.wads) w.o.removeFromParent(); for (const p of this.packs) p.free(); this.carton.free(); this.packs = []; this.moves = []; this.wads = []; this.g.clear();
  }
  resize() { this.shot.d = 0; }
  /** 再示範一次手勢 */
  again() { this.hinted = false; this.quiet = 0.6; }

  // ---------- 擺放 ----------
  private put(o: THREE.Object3D, s: Spot) { o.position.copy(s.p); o.quaternion.copy(s.q); o.scale.setScalar(s.s); }
  private spot(o: THREE.Object3D): Spot { return { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.x }; }
  /** 躺在箱子裡。inside：用箱子的座標 */
  private lay(i: number, inside = false): Spot {
    const card = this.o.card[i] === 'blister', n = this.goods.length, mixed = n > 1 && this.o.card[0] !== this.o.card[1], s = RIGHT[card ? 'blister' : 'box'], x = n < 2 ? 0 : mixed ? (card ? -0.63 : 0.44) : card ? (i ? 0.52 : -0.52) : 0, z = n > 1 && !mixed && !card ? (i ? 0.31 : -0.31) : 0;
    return { p: new V3(x, (inside ? 0 : MAT_Y) + (card ? 0.055 : 0.034 + (BOX.d / 2) * s), z - (card ? 0.04 : 0)), q: flat(), s };
  }
  /** 還沒輪到的，先放在桌子後面 */
  private wait(i: number): Spot { return this.o.card[i] === 'blister' ? { p: new V3(1.2, MAT_Y + 0.03, -0.75), q: flat(-16), s: 0.52 } : { p: new V3(1.22, MAT_Y + 0.24, -0.95), q: stood(-24), s: 0.8 }; }
  /** 開好的車停在旁邊，換替身 */
  private park(i: number) { const d = this.goods[i].doll; this.g.add(d.root); this.put(d.root, this.side(i)); }
  /** 最後一台拿出來了：旁邊開好的先滑出畫面，等一下換工作桌 */
  private clear() { if (this.k < this.seq.length - 1) return; this.seq.slice(0, this.k).forEach((i) => { const r = this.goods[i].doll.root, s = this.spot(r); s.p.x -= 4; this.move(r, s, 0.9); }); }
  private side(i: number): Spot { return { p: new V3(-2.35, MAT_Y + (this.stands[i] ?? 0.1), -2.1), q: stood(-48), s: 1 }; }
  private stands: Record<number, number> = {};
  private move(o: THREE.Object3D, to: Spot, secs: number, arc = 0, then?: () => void) { this.moves = this.moves.filter((m) => m.o !== o); this.moves.push({ o, t: 0, secs, from: this.spot(o), to, arc, then }); }

  // ---------- 流程 ----------
  /** 做到第幾步、總共幾步 */
  private count(): [number, number] { if (this.o.bare) return [this.phase === 'cut' ? 1 : 2, 2]; let all = 4, at = FIRST.indexOf(this.phase) + 1; this.seq.forEach((i, n) => { const t = this.packs[i].tugs.length + (n ? 0 : 1); if (!at && n === this.k) at = all + (this.phase === 'pick' ? 1 : this.packs[i].tugs.indexOf(this.hands.tug) + (n ? 1 : 2)); all += t; }); return [at, all]; }
  private save(sub: number) { const s = 4 + this.k * 8 + sub; if (this.o.state === 'box' && this.o.step !== s) { this.o.step = s; this.x.stepped(this.o); } }
  private items(): TrayItem[] {
    const out: TrayItem[] = [], fast = this.x.again && (FIRST.indexOf(this.phase) >= 0 ? this.phase !== 'note' : !this.fast && (this.phase === 'pick' || this.phase === 'hand' || this.phase === 'stow')); if (this.offer) out.push({ text: T.help, kind: 'accent', run: () => this.assist() }); if (fast) out.push({ text: T.fast, kind: 'line', run: () => this.skip() }); return out;
  }
  /** 這一步的字和按鈕 */
  private fresh() {
    this.tray.hint(null); this.quiet = 0; this.hinted = false; this.offer = false; this.pulled = 0; const [a, b] = this.count(), p = this.phase, key = p === 'hand' ? this.hands.tug : p === 'pack' ? (this.o.pack === 'bubble' ? 'bubble' : 'sheet') : p, [line, tip] = (T.steps as Record<string, string[]>)[key] ?? ['', '']; this.tray.note(['tape', 'stow', 'load', 'gone'].includes(p) ? T.back : a ? T.step(a, b) : '', tip); this.tray.say(line || null); this.tray.set(this.items());
  }
  private go(p: Phase) {
    this.phase = p; this.t = 0; this.touch = null; const i = FIRST.indexOf(p); if (i >= 0 && this.o.state === 'box' && this.o.step !== i) { this.o.step = i; this.x.stepped(this.o); } if (p === 'pick') this.save(0); if (p === 'grab' && !this.o.step) { this.o.step = 1; this.x.stepped(this.o); }
    const c = this.carton; c.tape.visible = p === 'cut' || p === 'gone'; c.paper.visible = i >= 0; for (const w of c.wraps) w.visible = i >= 0 && i < 3; if (i > 1 || p === 'pick') c.lid = 1; if (p === 'tape') { c.lid = 0; this.cut = 0; c.stick(0); } this.fresh();
  }
  /** 拿起第 i 盒 */
  private hold(i: number, tug: Tug, from: Spot | null) { const c = this.goods[i].lend(); this.car = c; this.stands[i] = c.stand; this.goods[i].doll.root.removeFromParent(); this.hands.take(this.packs[i], c, tug, from); if (this.fast) this.hands.hurry(); this.phase = 'hand'; this.t = 0; this.save(TUGS[tug]); this.fresh(); }
  private lift() {
    const i = this.seq[this.k], p = this.packs[i].root; this.x.sound.pop(240, 0.5); this.x.stage.scene.attach(p); const from = this.spot(p); if (this.carton.root.visible) { this.move(this.carton.root, { p: new V3(-5.2, MAT_Y, -0.4), q: new THREE.Quaternion(), s: 1 }, 0.8, 0, () => { this.carton.root.visible = false; }); this.x.sound.card(0.5); }
    this.seq.slice(this.k + 1).forEach((q) => this.move(this.packs[q].root, this.wait(q), 0.7, 0.3)); this.hold(i, this.packs[i].tugs[0], from);
  }
  /** 車放到桌上了：還有下一盒就先停到旁邊，沒有就開始改 */
  private out() {
    const i = this.seq[this.k]; this.packs[i].root.visible = false; if (this.k >= this.seq.length - 1) { const { o } = this; this.leave(); this.x.opened(o); return; }
    this.phase = 'aside'; this.tray.say(null); this.tray.note(); this.tray.set([]); this.move(this.car!.root, this.side(i), 0.55, 0.12, () => { this.hands.drop(); this.park(i); this.k++; this.save(0); this.lift(); });
  }
  /** 幫玩家做這一步（箱子的部分），或剩下的都做完（拿在手上的部分） */
  private assist() { this.offer = false; this.tray.set(this.items()); if (this.phase === 'hand') this.hands.auto(); else this.nudge(); }
  /** 不用拖，直接完成現在這一步：點一下、按 Enter、按「幫我開」都走這裡 */
  nudge() {
    if (this.phase === 'cut' || this.phase === 'tape') this.auto = true; else if (this.phase === 'open') this.pulled = 1; else if (this.phase === 'pack') this.peelWrap(); else if (this.phase === 'note') this.read(); else if (this.phase === 'pick') this.lift(); else if (this.phase === 'grab') this.toGrip(); else if (this.phase === 'hand') this.hands.auto(true);
  }
  private auto = false; /** 按過快轉：後面幾盒也一起快轉 */ private fast = false;
  /** 點兩下或按快轉：箱子的部分直接到看紙條，盒子的部分幾秒內開完 */
  private skip() {
    if (this.phase === 'stow') { this.hands.rush = 5; return; } if (this.phase === 'pick') { this.fast = true; this.lift(); return; } if (this.phase === 'hand') { this.fast = true; this.hands.hurry(); this.offer = false; this.tray.set([]); return; } this.x.sound.rip(0.8); this.go('note');
  }
  /** 車殼從箱子裡拿起來，桌子降下去、握把露出來，插上去 */
  private toGrip() {
    if (this.carton.lid < 1 || !this.car) return; const { root } = this.car, to = (this.dock = this.x.grip()), high: Spot = { p: to.p.clone().add(new V3(0, 0.62, 0.2)), q: to.q, s: 1 }; if (this.rest) this.carton.root.attach(this.rest); this.x.sound.pop(240, 0.6); this.phase = 'grip'; this.t = 0; this.touch = null; this.tray.hint(null); this.tray.say(null); this.tray.note(); this.tray.set([]);
    this.move(root, high, 0.75, 0.1, () => { this.move(root, high, 0.12, 0, () => this.move(root, to, 0.3, 0, () => { this.x.sound.clunk(0.9); this.x.sound.pop(420, 0.6); const { o } = this; this.leave(); this.x.opened(o); })); });
  }
  private read() { this.phase = 'idle'; this.x.sound.pop(900, 0.5); this.x.note(this.o, () => { this.phase = 'note'; this.go('pick'); }); }
  /** 放進箱子：箱子從旁邊過來，東西飛進去 */
  private load(o: THREE.Object3D, to: Spot) { this.phase = 'load'; this.t = 0; this.fresh(); this.move(this.carton.root, { p: new V3(0, MAT_Y, 0), q: new THREE.Quaternion(), s: 1 }, 0.55); this.move(o, to, 0.85, 0.75, () => { this.x.sound.card(0.7); }); }
  private peelWrap() { const c = this.carton, top = c.wraps.pop(); if (!top) return; this.wads.push({ o: top, v: new V3((Math.random() - 0.5) * 2 + 2.2, 2.6, 0.5), t: 0 }); c.bubbles = null; this.touch = null; this.pulled = 0; this.x.sound.pop(320, 0.8); this.x.sound.ding([c.wraps.length ? 1 : 3]); this.quiet = 0; this.hinted = false; }

  // ---------- 手指 ----------
  private last = 0;
  down(x: number, y: number) {
    const now = performance.now(); if (this.x.again && now - this.last < 280 && !['note', 'tape', 'load', 'gone', 'aside'].includes(this.phase)) { this.last = 0; this.skip(); return; } this.last = now; this.touch = { x, y, x0: x, y0: y, far: 0 }; this.quiet = 0; this.tray.hint(null);
    if (this.phase === 'hand') this.hands.down(x, y, this.px(this.hands.grip())); if (this.phase === 'pack' && this.carton.bubbles) this.pop(x, y);
  }
  drag(dx: number, dy: number, x: number, y: number) { const h = this.touch; if (!h) return; h.x = x; h.y = y; h.far = Math.max(h.far, Math.hypot(x - h.x0, y - h.y0)); this.speed += Math.hypot(dx, dy); if (this.phase === 'hand') this.hands.drag(dx, dy); if (this.phase === 'pack' && this.carton.bubbles && this.pulled < 0.2) this.pop(x, y); }
  release() {
    const h = this.touch; this.touch = null; this.x.sound.rub(0); if (!h) return; const tap = h.far < 14; if (this.phase === 'hand') this.hands.up(tap); if (this.phase === 'note' && tap) this.read(); if (tap || h.y0 - h.y > 40) { if (this.phase === 'pick') this.lift(); else if (this.phase === 'grab') this.toGrip(); } if (this.phase === 'open' && tap) this.pulled = 1;
  }
  /** 鍵盤：Enter 做這一步，方向鍵轉著看 */
  key(k: string) { if (!this.on) return false; if (k === 'Enter' || k === ' ') { this.nudge(); return true; } const a = { ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[k]; if (a && this.phase === 'hand') { this.hands.spin(a[0], a[1]); return true; } return false; }
  private pop(x: number, y: number) {
    const b = this.carton.bubbles!, r = this.ray, m = new THREE.Matrix4(); r.setFromCamera(new THREE.Vector2((x / size.w) * 2 - 1, 1 - (y / size.h) * 2), this.x.camera); const hit = r.intersectObject(b, false)[0]; if (hit?.instanceId === undefined) return; b.getMatrixAt(hit.instanceId, m); if (m.elements[5] < 0.5) return; m.scale(new V3(1.1, 0.12, 1.1)); b.setMatrixAt(hit.instanceId, m); b.instanceMatrix.needsUpdate = true; this.x.sound.pop(700 + Math.random() * 900, 0.9); if (++this.popped === 20) this.x.sound.ding([4]);
  }
  private px(p: THREE.Vector3) { const v = p.clone().project(this.x.camera); return new THREE.Vector2(((v.x + 1) / 2) * size.w, ((1 - v.y) / 2) * size.h); }
  private edge(x: number) { return this.px(new V3(x, MAT_Y + H, 0)); }

  // ---------- 每一格 ----------
  frame(dt: number) {
    this.t += dt; const h = this.touch, L = this.edge(-W / 2), R = this.edge(W / 2), c = this.carton, { sound } = this.x, v = this.speed / Math.max(dt, 1 / 120) / Math.min(size.w, 560), was = this.phase; this.speed = 0; this.quiet = h ? 0 : this.quiet + dt; c.blade.visible = false;
    for (const w of this.wads) { w.t += dt; w.v.y -= 7 * dt; w.o.position.addScaledVector(w.v, dt); w.o.rotation.x += dt * 5; w.o.rotation.z -= dt * 4; w.o.scale.multiplyScalar(Math.exp(-dt * 1.6)); if (w.t > 1) w.o.removeFromParent(); } this.wads = this.wads.filter((w) => w.t < 1);
    const now = this.moves; for (const m of now) { m.t = Math.min(1, m.t + dt / m.secs); const e = smoothstep(m.t, 0, 1); m.o.position.lerpVectors(m.from.p, m.to.p, e).y += Math.sin(e * Math.PI) * m.arc; m.o.quaternion.slerpQuaternions(m.from.q, m.to.q, e); m.o.scale.setScalar(lerp(m.from.s, m.to.s, e)); } this.moves = this.moves.filter((m) => m.t < 1); for (const m of now) if (m.t >= 1) m.then?.();
    if (this.phase === 'cut') {
      let u = -1, near = false; if (h) { u = clamp((h.x - L.x) / (R.x - L.x), 0, 1); near = Math.abs(h.y - L.y) < 110; } else if (this.auto) { u = this.cut + dt * 0.9; near = true; }
      if (near) { c.blade.visible = true; c.blade.position.set((clamp(u, 0, 1) - 0.5) * W, H + 0.03, 0); if (u > this.cut - 0.02 && u < this.cut + 0.22) { this.cut = Math.max(this.cut, u); const deep = v > 3.2; sound.rub(Math.min(1, v * 0.5 + (v > 0.05 || this.auto ? 0.15 : 0)), deep ? 1400 : 3200, 1.6); if (deep && !this.o.nick && this.cut > 0.15) { this.o.nick = true; sound.slip(); this.tray.say(T.slip); } } }
      c.slit(this.cut); if (this.cut > 0.93) { this.auto = false; sound.rub(0); sound.pop(500, 0.7); this.go(this.o.bare ? 'grab' : 'open'); c.slit(0); this.cut = 0; }
    } else if (this.phase === 'open') {
      if (h) this.pulled = Math.max(this.pulled, clamp((h.y0 - h.y) / (size.h * 0.13), 0, 1)); if (this.pulled >= 1) { if (c.lid < 0.3) sound.card(); c.lid = Math.min(1, c.lid + dt * 2.4); if (c.lid >= 1) this.go('pack'); } else c.lid = Math.min(0.25, this.pulled * 0.25);
    } else if (this.phase === 'pack') {
      const top = c.wraps[c.wraps.length - 1], bubbly = !!c.bubbles; if (!top) this.go('note');
      else if (h) { this.pulled = clamp(Math.hypot(h.x - h.x0, h.y - h.y0) / (size.h * (bubbly ? 0.2 : 0.12)), 0, 1); const u = bubbly ? Math.max(0, (this.pulled - 0.5) * 2) : this.pulled; top.position.y = (bubbly ? H * 0.72 : H * 0.66 + (c.wraps.length - 1) * 0.07) + u * 0.3; if ((this.rubT += dt) > 0.05 && v > 0.1) { this.rubT = 0; if (!bubbly || u > 0.05) sound.rip(Math.min(1, v)); } if (this.pulled >= 1) this.peelWrap(); }
    } else if (this.phase === 'hand' || this.phase === 'stow') {
      this.hands.frame(dt); if (this.phase === 'stow' && this.hands.stowed) { const i = this.seq[0], p = this.packs[i].root; this.x.stage.scene.attach(p); this.hands.drop(); this.load(p, this.lay(i)); }
    } else if (this.phase === 'grab') { if (c.lid < 1) { if (!c.lid) sound.card(); c.lid = Math.min(1, c.lid + dt * 2.4); } else if (h) this.pulled = clamp((h.y0 - h.y) / (size.h * 0.13), 0, 1); if (this.car) this.car.root.position.y = MAT_Y + 0.03 + this.car.stand + this.pulled * 0.12; if (this.pulled >= 1) this.toGrip();
    } else if (this.phase === 'grip') { const e = smoothstep(this.t, 0.3, 1.0); this.x.stage.blend(1 - e); c.root.position.x = -6 * smoothstep(this.t, 0.05, 0.75); if (this.t > 0.05 && this.t - dt <= 0.05) sound.card(0.5);
    } else if (this.phase === 'load') {
      if (!this.moves.length) { c.lid = Math.max(0, c.lid - dt * 2.6); if (c.lid <= 0) { sound.clunk(0.6); this.go('tape'); } }
    } else if (this.phase === 'tape') {
      let u = -1; if (h) u = clamp((h.x - L.x) / (R.x - L.x), 0, 1); else if (this.auto) u = this.cut + dt * 0.9; if (u > this.cut && u < this.cut + 0.3) { if ((this.rubT += dt) > 0.04) { this.rubT = 0; sound.rip(0.7); } this.cut = u; } c.stick(this.cut); if (this.cut > 0.94) { this.auto = false; c.stick(1); sound.clunk(); this.go('gone'); }
    } else if (this.phase === 'gone') { const u = Math.max(0, this.t - 0.35); c.root.position.x = u * u * 9; if (u > 0.9) { const { o } = this; this.leave(); this.x.sent(o); return; } }
    if (!this.on) return; // 車拿出來了，換工作桌接手
    const shut = c.lid < 0.12; for (const w of [...c.wraps, c.paper]) if (shut) w.visible = false; else if (FIRST.includes(this.phase)) w.visible = true; if (this.phase !== 'hand' && this.phase !== 'aside' && this.phase !== 'stow') for (const p of this.packs) p.root.visible = !shut; if (this.car && this.o.bare) this.car.root.visible = !shut || this.phase === 'grip'; c.pose(); // 蓋著的時候裡面的東西不要穿出來
    aim(this.x.camera, this.shot, this.look(), this.tray.room(), 1 - Math.exp(-dt * 5)); if (was !== this.phase) return;
    if (!h && this.quiet > 0.7 && !this.hinted) { const m = this.pointer(); if (m) { this.hinted = true; const p = this.px(m[1]); this.tray.hint(m[0], p.x, p.y); } } if (this.quiet > 6) { this.quiet = 1; this.hinted = false; } if (this.quiet > 5 && !this.offer && this.canHelp()) { this.offer = true; this.tray.set(this.items()); } this.x.stage.refreshShadow();
  }
  /** 停太久才會出現「幫我開」 */
  private canHelp() { return ['cut', 'open', 'pack', 'pick', 'tape', 'grab'].includes(this.phase) || (this.phase === 'hand' && !this.hands.busy); }
  private pointer(): [HintKind, THREE.Vector3] | null {
    if (this.phase === 'hand') return this.hands.hint(); const at = (x: number, y: number, z: number) => new V3(x, MAT_Y + y, z), i = this.seq[this.k]; if (this.phase === 'pick') return ['up', this.lay(i).p.add(new V3(0, 0.2, 0))]; if (this.phase === 'grab') return this.carton.lid < 1 ? null : ['up', at(0, 0.3, 0)];
    return ({ cut: ['slide', at(0, H, 0)], open: ['up', at(0, H, 0.2)], pack: ['up', at(0, H, 0)], note: ['tap', this.carton.paper.position.clone().add(at(0, 0, 0))], tape: ['slide', at(0, H, 0)] } as Record<string, [HintKind, THREE.Vector3]>)[this.phase] ?? null;
  }
  private look(): Look {
    if (this.phase === 'grip') return { at: this.dock.p.clone().add(new V3(0, 0.12 + 0.3 * (1 - smoothstep(this.t, 0.6, 1.2)), 0)), w: 2.5, h: 1.5, el: 14 };
    if (this.phase === 'hand' || this.phase === 'stow') return this.hands.look(); if (this.phase === 'aside') return { at: new V3(0, MAT_Y + 0.55, 0), w: 2.4, h: 1.5, el: 18 }; const near = this.phase === 'cut' || this.phase === 'tape', pick = this.phase === 'pick' || this.phase === 'grab';
    return { at: new V3(0, MAT_Y + (pick ? 0.35 : 0.55), 0), w: near ? 2.75 : pick ? 2.6 : 3.3, h: 2.4, el: pick ? 54 : 47 };
  }
}
