import * as THREE from 'three';
import type { Look } from './framing';
import type { HintKind } from './mod/tray';
import { BOX, type Blister, type Pack, type PaperBox, type Tug } from './packs';
import type { Sound } from './sound';
import { MAT_Y } from './stage';
import { size } from './size';

const V3 = THREE.Vector3, D = Math.PI / 180, { clamp, lerp, smoothstep } = THREE.MathUtils, UP = new V3(0, 1, 0);
/** 真的車：放進包裝、拿出來。box 是外框（車自己的座標），stand、yaw：放到桌上時原點多高、轉幾度 */
export interface Held { root: THREE.Object3D; box: THREE.Box3; stand: number; yaw: number }
export interface Spot { p: THREE.Vector3; q: THREE.Quaternion; s: number }
/** 包裝拿在手上時放哪、多大 */
const HAND = new V3(0, MAT_Y + 0.95, 0.35), SIZE = { box: 1, blister: 0.63 };
/** 每一步怎麼拿：轉幾度、鏡頭看多寬多高、看的點往哪偏 */
const HOLD: Record<Tug, { yaw: number; pitch: number; w: number; h: number; x: number; y: number }> = {
  flap: { yaw: -38, pitch: 8, w: 1.8, h: 1.1, x: 0.1, y: 0 }, slide: { yaw: -26, pitch: 12, w: 2.05, h: 1.15, x: 0.12, y: 0 }, lid: { yaw: -20, pitch: 17, w: 1.65, h: 1.4, x: 0, y: 0.15 },
  peel: { yaw: -16, pitch: 2, w: 1.2, h: 1.85, x: 0, y: -0.03 }, take: { yaw: -20, pitch: 14, w: 1.7, h: 1.4, x: 0, y: 0.1 },
}, IN_CARD: (typeof HOLD)['take'] = { yaw: -16, pitch: 7, w: 1.2, h: 1.3, x: 0, y: -0.18 };
/** 往哪邊拉（畫面方向）、拉多遠算滿（畫面短邊的幾倍）、拉到幾成就會自己完成、自動做的時候幾秒 */
const PULL: Record<Tug, { x: number; y: number; far: number; go: number; secs: number; hint: HintKind }> = {
  flap: { x: 1, y: 0, far: 0.26, go: 1, secs: 0.7, hint: 'slide' }, slide: { x: 1, y: 0.1, far: 0.6, go: 0.66, secs: 0.85, hint: 'slide' }, lid: { x: 0, y: -1, far: 0.28, go: 0.6, secs: 0.5, hint: 'up' }, peel: { x: 0, y: -1, far: 0.32, go: 1, secs: 0.85, hint: 'up' }, take: { x: 0, y: -1, far: 0.12, go: 1, secs: 0.15, hint: 'up' },
};
/** 過了那一點之後，自己彈開要幾秒 */
const SPRING: Record<Tug, number> = { flap: 0.55, slide: 0.8, lid: 0.45, peel: 1.05, take: 0 };
/** 拿出來：升起來、停在光裡、放到桌上 */
const RISE = 0.6, SHOW = 0.75, DROP = 0.42;

/** 拿在手上的一盒：轉著看、推盒舌、抽內襯、掀上蓋、掀凸耳、把車拿出來。每一步的進度 0..1 跟著手指走 */
export class InHand {
  rig = new THREE.Group(); tug: Tug = 'flap'; /** 這一步做到哪 0..1；放手自己彈開的時間 */ p = 0; private spring = -1; /** 幫玩家做：這一步、全部 */ private help: 0 | 1 | 2 = 0; rush = 1;
  private pack: Pack | null = null; private car: Held | null = null; private from: Spot | null = null; private t = 0; private yaw = 0; private pitch = 0; private vy = 0; private idle = 9; private turning = false; private pulling = false; private far = 0; private speed = 0; private shift = 0; private heard = 0; private start = 0; private lift: { t: number; from: Spot; lit: boolean } | null = null;
  constructor(private x: { scene: THREE.Object3D; sound: Sound; /** 光掃過車身 */ gleam(): void; /** 換下一步了 */ next(t: Tug): void; /** 車離開包裝了 */ grabbed(): void; /** 車放到桌上了 */ out(): void }) { x.scene.add(this.rig); }
  get on() { return !!this.pack; }
  /** 正在自己動，還不能拉 */
  get busy() { return this.spring >= 0 || !!this.lift || !!this.back || this.stowed || this.help > 0; }
  private get box() { return this.pack as PaperBox; }
  private get card() { return this.pack as Blister; }
  /** 拿起一盒。from：從哪裡拿起來的（沒給就直接在手上）；tug：從哪一步接著做 */
  take(pack: Pack, car: Held, tug: Tug, from: Spot | null) {
    this.pack = pack; this.car = car; this.seat(); this.rig.add(pack.root); pack.root.position.set(0, 0, 0); pack.root.quaternion.identity(); pack.root.scale.setScalar(1); pack.root.visible = this.rig.visible = true;
    const i = pack.tugs.indexOf(tug); if (pack.kind === 'box') { this.box.flapped = i > 0 ? 2 : 0; this.box.slid = this.box.away = i > 1 ? 1 : 0; this.box.lifted = i > 2 ? 1 : 0; } else { this.card.peeled = i > 0 ? 2 : 0; this.card.away = i > 0 ? 1 : 0; this.card.loose = i > 0 ? 1 : 0; }
    this.shift = i > 1 ? BOX.w + 0.1 : 0; this.tug = tug; this.reset(); this.help = 0; this.rush = 1; this.yaw = this.pitch = this.vy = 0; this.lift = null; this.from = from; this.t = 0; this.eased = { yaw: this.held.yaw, pitch: this.held.pitch }; this.pose(1); pack.pose();
  }
  /** 車縮小，坐進包裝裡 */
  private seat() { const { root, box } = this.car!, k = this.pack!.fit(box.getSize(new V3())), m = box.getCenter(new V3()); root.removeFromParent(); this.pack!.seat.add(root); root.visible = true; root.rotation.set(0, 0, 0); root.scale.setScalar(k); root.position.set(-m.x * k, -box.min.y * k, -m.z * k); }
  private reset() { this.p = 0; this.spring = -1; this.pulling = false; this.turning = false; this.heard = 0; this.start = this.pack?.kind === 'box' ? (this.tug === 'slide' ? this.box.slid : this.box.lifted) : 0; }
  /** 收掉包裝。車已經交出去了 */
  drop() { this.pack = null; this.car = null; this.from = null; this.lift = null; this.back = null; this.stowed = false; this.rig.clear(); }
  /** 寄回：桌上的車放回包裝、蓋好、推回去。簡短版，全部自己動。做完 stowed 會是 true */
  stow(pack: Pack, car: Held) {
    this.pack = pack; this.car = car; this.tug = 'take'; this.reset(); this.help = 0; this.rush = 1; this.yaw = this.pitch = this.vy = 0; this.from = null; this.lift = null; this.stowed = false; this.rig.add(pack.root); pack.root.position.set(0, 0, 0); pack.root.quaternion.identity(); pack.root.scale.setScalar(1); this.rig.visible = true;
    if (pack.kind === 'box') { this.box.flapped = 2; this.box.slid = this.box.away = this.box.lifted = 1; this.shift = BOX.w + 0.1; } else { this.card.peeled = 2; this.card.away = this.card.loose = 1; } this.eased = { yaw: this.held.yaw, pitch: this.held.pitch }; this.back = { t: 0, from: { p: car.root.position.clone(), q: car.root.quaternion.clone(), s: 1 }, beat: 0 }; this.pose(1); pack.pose(); this.rig.position.y -= 1.8;
  }
  stowed = false; private back: { t: number; from: Spot; beat: number } | null = null;
  private putBack(dt: number) {
    const b = this.back!, pack = this.pack!, c = this.car!, { sound } = this.x, box = pack.kind === 'box', T1 = 0.75, T2 = T1 + 0.4, T3 = T2 + (box ? 0.6 : 0), T4 = T3 + (box ? 0.45 : 0); b.t += dt; const t = b.t, beat = (n: number, at: number, f: () => void) => { if (b.beat < n && t >= at) { b.beat = n; f(); } };
    if (box) { this.box.lifted = 1 - smoothstep(t, T1, T2); this.box.away = 1 - smoothstep(t, T2, T2 + 0.3); this.box.slid = 1 - smoothstep(t, T2 + 0.12, T3); this.box.flapped = t < T3 ? 2 : t < T3 + 0.25 ? 2 - smoothstep(t, T3, T3 + 0.25) : 1 - smoothstep(t, T3 + 0.25, T4); }
    else { this.card.loose = 1 - smoothstep(t, T1, T1 + 0.2); this.card.away = 1 - smoothstep(t, T1 - 0.15, T1 + 0.15); this.card.peeled = t < T2 ? 2 - smoothstep(t, T1, T2) : 0; }
    this.pose(1 - Math.exp(-dt * 11)); this.rig.position.y -= 1.8 * (1 - smoothstep(t, 0, T1)); pack.pose();
    if (b.beat < 1) { // 車縮小、飛進包裝裡
      const e = smoothstep(t, 0.12, T1), k = pack.fit(c.box.getSize(new V3())), m = c.box.getCenter(new V3()); this.rig.updateMatrixWorld(true); const to = new THREE.Matrix4().multiplyMatrices(pack.seat.matrixWorld, new THREE.Matrix4().compose(new V3(-m.x * k, -c.box.min.y * k, -m.z * k), new THREE.Quaternion(), new V3(k, k, k))), p = new V3(), q = new THREE.Quaternion(), s = new V3(); to.decompose(p, q, s); c.root.position.lerpVectors(b.from.p, p, e).y += Math.sin(e * Math.PI) * 0.35; c.root.quaternion.slerpQuaternions(b.from.q, q, e); c.root.scale.setScalar(lerp(1, s.x, e));
    }
    beat(1, T1, () => { this.seat(); sound.pop(420, 0.5); }); beat(2, T2 - 0.03, () => sound.snap(0.8)); if (box) { sound.rub(t > T2 + 0.15 && t < T3 - 0.05 ? 0.4 : 0, 1500, 0.8); beat(3, T3 + 0.22, () => sound.card(0.6)); beat(4, T4 - 0.04, () => sound.card(0.9)); } if (t > T4 + 0.12) { sound.rub(0); this.back = null; this.stowed = true; }
  }

  // ---------- 給外面看的 ----------
  look(): Look {
    if (this.back && this.back.t < 0.55) return { at: new V3(0, MAT_Y + 0.6, 0.1), w: 2.2, h: 1.6, el: 18 }; if (this.lift && this.car) { const T = this.car.box.max.y - this.car.box.min.y; return this.lift.t < RISE + SHOW * 0.8 ? { at: new V3(0, HAND.y, 0.4), w: 2.35, h: 1.1 + T, el: 14 } : { at: new V3(0, MAT_Y + 0.13 + T * 0.4, 0), w: 2.2, h: 1.1 + T, el: 24 }; }
    const h = this.held; return { at: HAND.clone().add(new V3(h.x, h.y, 0)), w: h.w, h: this.tug === 'peel' ? this.pack!.h * SIZE.blister * 1.24 : h.h, el: 12 };
  }
  private get held() { return this.tug === 'take' && this.pack?.kind === 'blister' ? IN_CARD : HOLD[this.tug]; }
  grip() { return this.rig.localToWorld(this.pack!.grip(this.tug).add(this.pack!.root.position)); }
  hint(): [HintKind, THREE.Vector3] | null { return this.busy || this.from || !this.pack ? null : [PULL[this.tug].hint, this.grip()]; }

  // ---------- 手指 ----------
  private get ref() { return Math.min(size.w, 560); }
  /** at：這一步要拉的地方在畫面上哪裡。離它夠近是動手，其他地方是轉著看 */
  down(x: number, y: number, at: THREE.Vector2) { if (this.busy) return; const free = this.tug === 'flap' || this.tug === 'peel', near = Math.hypot(x - at.x, y - at.y) < Math.max(84, this.ref * 0.24); this.far = 0; if (near || !free) this.pulling = true; else { this.turning = true; this.vy = 0; } }
  drag(dx: number, dy: number) {
    if (this.turning) { this.yaw += (dx / this.ref) * 210; this.pitch = clamp(this.pitch + (dy / this.ref) * 150, -78, 78); this.vy = this.vy * 0.6 + ((dx / this.ref) * 210) * 0.4 * 60; this.idle = 0; return; }
    if (!this.pulling || this.busy) return; const u = PULL[this.tug], d = dx * u.x + dy * u.y; this.far += Math.abs(dx) + Math.abs(dy); this.p = clamp(this.p + d / (this.ref * u.far), 0, 1); this.speed += Math.abs(d); if (this.p >= u.go) this.over();
  }
  /** tap：只是點一下。點在要拉的地方，就幫玩家做這一步 */
  up(tap: boolean) { this.turning = false; if (this.pulling && tap && !this.busy) this.help = 1; this.pulling = false; this.x.sound.rub(0); }
  /** 按「幫我開」：剩下的都自動做完；one：只做這一步 */
  auto(one = false) { if (!this.busy) this.help = one ? 1 : 2; }
  /** 快轉 */
  hurry() { this.rush = 4.5; this.help = 2; this.from = null; }
  /** 用鍵盤轉 */
  spin(yaw: number, pitch: number) { this.yaw += yaw; this.pitch = clamp(this.pitch + pitch, -78, 78); this.idle = 0; }

  /** 過了那一點：剩下的自己彈開 */
  private over() {
    if (this.spring >= 0) return; const { sound } = this.x; this.spring = 0; sound.rub(0); if (this.tug === 'flap') sound.card(); if (this.tug === 'peel') sound.snap(); if (this.tug === 'take') this.grab();
  }
  /** 車離開包裝，跟著手上去 */
  private grab() { const c = this.car!; c.root.updateWorldMatrix(true, false); const p = new V3(), q = new THREE.Quaternion(), s = new V3(); c.root.matrixWorld.decompose(p, q, s); this.x.scene.add(c.root); c.root.position.copy(p); c.root.quaternion.copy(q); c.root.scale.copy(s); this.lift = { t: 0, from: { p, q, s: s.x }, lit: false }; this.x.sound.pop(420, 0.5); this.x.grabbed(); }
  private step(t: Tug) { this.tug = t; const h = this.help; this.reset(); this.help = h === 1 ? 0 : h; this.x.next(t); }

  // ---------- 每一格 ----------
  frame(dt: number) {
    const { pack } = this; if (!pack) return; dt *= this.rush; const { sound } = this.x, u = PULL[this.tug], v = this.speed / Math.max(dt, 1 / 120) / this.ref; this.speed = 0; if (this.from && (this.t += dt / 0.75) >= 1) { this.from = null; sound.pop(260, 0.35); }
    if (this.back) { this.putBack(dt); return; } if (this.stowed) return; if (this.lift) { this.raise(dt); return; }
    if (this.help && !this.from && this.spring < 0) { this.p = Math.min(1, this.p + dt / u.secs); this.rubs(1.2); if (this.p >= u.go) this.over(); }
    else if (this.pulling && this.spring < 0) this.rubs(v); else if (this.spring < 0) { if (this.tug !== 'slide') this.p *= Math.exp(-dt * 9); sound.rub(0); } // 沒拉到底就放手：彈回去
    if (this.spring >= 0) { this.spring = Math.min(1, this.spring + dt / Math.max(0.01, SPRING[this.tug])); }
    if (this.apply()) return; this.pose(1 - Math.exp(-dt * 11)); if (!this.turning) { this.idle += dt; this.yaw += this.vy * dt; this.vy *= Math.exp(-dt * 3.2); const back = this.pulling || this.help || this.spring >= 0 ? 14 : this.idle > 2.2 ? 3.5 : 0, k = Math.exp(-dt * back), home = Math.round(this.yaw / 360) * 360; this.yaw = home + (this.yaw - home) * k; this.pitch *= k; } pack.pose();
  }
  /** 紙板、塑膠摩擦的聲音，跟著拉的速度走 */
  private rubs(v: number) {
    const { sound } = this.x, soft = Math.min(1, v * 0.6); if (this.tug === 'flap') sound.rub(this.p > 0.02 ? soft : 0, 850 + this.p * 500, 0.7); if (this.tug === 'slide') sound.rub(this.p > 0.01 ? 0.1 + soft * 0.8 : 0, 1500, 0.8);
    if (this.tug === 'peel' && this.p - this.heard > 0.09) { this.heard = this.p; sound.pop(2300 + this.p * 1800, 0.1 + this.p * 0.16); } if (this.p < this.heard - 0.1) this.heard = this.p;
    if (this.tug === 'lid' && this.p > 0.22 && !this.heard) { this.heard = 1; sound.snap(0.8); }
  }
  /** 進度換成包裝的樣子。這一步做完了就換下一步，回傳 true 表示已經換了 */
  private apply() {
    const s = this.spring, on = s >= 0, e = 1 - (1 - Math.max(0, s)) ** 3, { p } = this;
    if (this.tug === 'flap') { this.box.flapped = on ? 1 + s : p; if (s >= 1) { this.box.flapped = 2; this.step('slide'); return true; } }
    else if (this.tug === 'slide') {
      const raw = (q: number) => (q < 0.3 ? q * 0.5 : 0.15 + ((q - 0.3) / 0.7) * 0.85); if (!on) this.box.slid = Math.max(this.start, raw(p)); else { const a = raw(PULL.slide.go); this.box.slid = Math.max(this.box.slid, lerp(a, 1, smoothstep(s, 0, 0.6))); this.box.away = smoothstep(s, 0.4, 1) ** 1.5; }
      if (s >= 1) { this.box.slid = 1; this.box.away = 1; this.x.sound.pop(300, 0.4); this.step('lid'); return true; }
    } else if (this.tug === 'lid') { const open = p < 0.22 ? p * 0.12 : 0.026 + ((p - 0.22) / 0.78) * 0.9; this.box.lifted = on ? lerp(0.026 + ((PULL.lid.go - 0.22) / 0.78) * 0.9, 1, e) + Math.sin(e * Math.PI) * 0.05 : open; if (s >= 1) { this.box.lifted = 1; this.step('take'); return true; } }
    else if (this.tug === 'peel') {
      this.card.peeled = on ? 1 + Math.min(1, s * 1.5) : p; this.card.whip = on ? Math.sin(s * 26) * Math.exp(-s * 6) * 0.12 : 0; this.card.away = on ? smoothstep(s, 0.45, 1) : 0; const l = on ? smoothstep(s, 0.3, 0.8) : 0; if (l > 0.5 && this.card.loose <= 0.5) this.x.sound.card(0.6); this.card.loose = l;
      if (s >= 1) { this.card.peeled = 2; this.card.away = 1; this.card.loose = 1; this.card.whip = 0; this.step('take'); return true; }
    }
    return false;
  }
  /** 包裝擺在手上的位置。k = 1 直接到位 */
  private pose(k: number) {
    const h = this.held, { rig } = this, pack = this.pack!, size = SIZE[pack.kind]; this.eased.yaw += (h.yaw - this.eased.yaw) * k; this.eased.pitch += (h.pitch - this.eased.pitch) * k; if (pack.kind === 'box') { const want = (this.box.slid * (BOX.w + 0.1)) * (this.tug === 'slide' ? lerp(0.55, 1, Math.max(0, this.spring)) : 1); this.shift += (want - this.shift) * k; pack.root.position.x = -this.shift; }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((this.eased.pitch + this.pitch) * D, (this.eased.yaw + this.yaw) * D, 0, 'XYZ')); if (!this.from) { rig.position.copy(HAND); rig.quaternion.copy(q); rig.scale.setScalar(size); return; }
    const a = this.from, e = smoothstep(this.t, 0, 1); rig.position.lerpVectors(a.p, HAND, e).y += Math.sin(e * Math.PI) * 0.16; rig.quaternion.slerpQuaternions(a.q, q, smoothstep(this.t, 0.15, 1)); rig.scale.setScalar(lerp(a.s, size, e));
  }
  private eased = { yaw: HOLD.flap.yaw, pitch: HOLD.flap.pitch };
  /** 車升起來、轉過來、光掃過、停半秒、放到桌上 */
  private raise(dt: number) {
    const l = this.lift!, c = this.car!, { root } = c; l.t += dt; const m = c.box.getCenter(new V3()), a = smoothstep(l.t, 0, RISE), b = smoothstep(l.t, RISE + SHOW, RISE + SHOW + DROP), end = 360 + c.yaw, start = 180 + HOLD.take.yaw, yaw = lerp(start, end, smoothstep(l.t, 0.08, RISE + SHOW)), show = new THREE.Quaternion().setFromAxisAngle(UP, yaw * D), k = lerp(l.from.s, 1, a);
    root.quaternion.slerpQuaternions(l.from.q, show, smoothstep(l.t, 0, 0.3)); root.scale.setScalar(k); const top = m.multiplyScalar(-k).applyQuaternion(root.quaternion).add(new V3(HAND.x, HAND.y + 0.05, 0.4)); root.position.lerpVectors(l.from.p, top, a).y += Math.sin(a * Math.PI) * 0.12; root.position.lerp(new V3(0, MAT_Y + c.stand, 0), b);
    this.rig.position.copy(HAND).add(new V3(0, -1.9 * a * a, -0.5 * a)); if (a > 0.98) this.rig.visible = false; if (!l.lit && l.t > RISE * 0.8) { l.lit = true; if (this.rush < 2) this.x.gleam(); }
    if (l.t >= RISE + SHOW + DROP || (this.rush > 2 && l.t > RISE + SHOW)) { root.position.set(0, MAT_Y + c.stand, 0); root.quaternion.setFromAxisAngle(UP, end * D); root.scale.setScalar(1); this.x.sound.clunk(0.7); this.lift = null; this.x.out(); }
  }
}
