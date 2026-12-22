import * as THREE from 'three';
import type { CarModel } from '../carModel';
import { MAT_Y, type Stage } from '../stage';
import type { Sound } from '../sound';
import { MAT } from '../cars/kit';
import { PART_NAMES } from '../names';
import { commit, save, type ModSave, type Step } from '../save';
import { tuning } from '../tuning';
import { FOOT_Z, STARTER, WHEELS, WINGS, axle, freshMod, mm, rubs, wing } from './parts';
import { ModView, screw } from './view';
import { Dust, buildTools, type ToolName } from './tools';
import { judgeMod, type ModReview } from './judge';
import { buildTray, type HintKind, type TrayItem } from './tray';

const D = Math.PI / 180, V = THREE.Vector3, FLIP = new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.PI);
const clamp = THREE.MathUtils.clamp, ease = THREE.MathUtils.smoothstep;
const turned = (yaw: number) => new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw * D);
interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
interface View { at: THREE.Vector3; w: number; h: number; el: number }
interface Touch { x: number; y: number; x0: number; y0: number; lift: number; far: number }
/** 每一步各自管：鏡頭看哪、下面放什麼、手指按下拖曳放開、每一格 */
interface Act {
  view(): View; tray?(): TrayItem[]; hint?(): [HintKind, THREE.Vector3] | null;
  enter?(): void; down?(t: Touch): void; drag?(t: Touch, dx: number, dy: number, dt: number): void; up?(t: Touch): void; frame?(dt: number, t: Touch | null): void;
}

/** 這台車的改裝進度；第一次打開時送一盒起手零件 */
export function modOf(id: string): ModSave {
  let m = save.mods[id];
  if (!m) { m = save.mods[id] = freshMod(); for (const k in STARTER) save.parts[k] = (save.parts[k] ?? 0) + STARTER[k]; }
  else save.mods[id] = m = { ...freshMod(), ...m };
  return m;
}
const have = (id: string, n: number) => { save.parts[id] = Math.max(0, (save.parts[id] ?? 0) + n); };

export class Bench {
  m!: ModSave; view!: ModView; on = false;
  /** 鏡頭離焦點多遠，景深用 */
  dist = 5;
  private model!: CarModel;
  private tray = buildTray(); private tools = buildTools(); private dust = new Dust(); private extra = new THREE.Group();
  private t: Touch | null = null; private quiet = 0; private hinted = false; private pose: { shell: Pose; chassis: Pose } = { shell: { p: new V(), q: new THREE.Quaternion() }, chassis: { p: new V(), q: new THREE.Quaternion() } };
  private cam = { at: new V(), d: 0, el: 30, sx: 0, sy: 0 }; private ray = new THREE.Raycaster(); private yaw = -36; private spinV = 0;
  private flying: { o: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; keep?: () => void }[] = [];
  private acts: Record<Step, Act>;

  constructor(private x: { stage: Stage; camera: THREE.PerspectiveCamera; sound: Sound; ring(x: number, y: number, r: number, hot?: boolean): void; photo(o: THREE.Object3D): string; done(r: ModReview): void }) {
    x.stage.scene.add(this.extra); this.extra.add(...Object.values(this.tools), this.dust.mesh); this.extra.visible = false; this.dust.floor = MAT_Y + 0.004;
    this.acts = this.build();
  }

  // ---------- 進出 ----------
  enter(id: string, model: CarModel, view: ModView) {
    this.model = model; this.view = view; this.m = modOf(id); this.on = true; this.t = null; this.cam.d = 0; this.yaw = -36; this.spinV = 0;
    save.bench = id; this.x.stage.bench(true); this.extra.visible = true; this.socket(false);
    this.x.stage.scene.add(model.root); model.root.position.set(0, 0, 0); model.root.rotation.set(0, 0, 0);
    view.deck.load(this.m.field); this.check(); view.sync(this.m); this.tray.show(true); this.go(this.m.step); this.settle(1);
    for (const o of ['shell', 'chassis'] as const) { const g = view.car[o], q = this.pose[o]; g.position.copy(q.p); g.quaternion.copy(q.q); }
  }
  leave() {
    if (!this.on) return;
    this.release(); this.keep(); this.on = false; save.bench = null; commit(); this.stop(); this.clear(); this.tray.show(false); this.extra.visible = false; this.x.stage.bench(false); this.x.ring(0, 0, 0); this.socket(true);
    for (const f of this.flying) f.o.removeFromParent(); this.flying = [];
    for (const g of [this.view.car.shell, this.view.car.chassis]) { g.position.set(0, 0, 0); g.quaternion.identity(); }
    // 拆到一半離開：首頁看到的是拼好的樣子，進度照舊
    this.view.sync(this.m);
  }
  private socket(v: boolean) { const s = this.model.root.getObjectByName('socket'); if (s) s.visible = v; }
  /** 存檔裡互相矛盾的狀態（舊版、手動改過）退回安全的一步，零件不會不見 */
  private check() {
    const m = this.m, wheels = !!(m.axles[0] && m.axles[1]), want: Partial<Record<Step, boolean>> = {
      pull: m.open, wheels: m.open && !m.axles[0] && !m.axles[1], fit: m.open && !!m.rims, shut: m.open && wheels, unscrew: !m.open && wheels, lift: !m.open && wheels, screw: !m.open && wheels, flick: !m.open && wheels, arch: !m.open && wheels,
      saw: !!m.wing && !m.open, smooth: !m.wing && !m.open, wing: !m.wing && !m.open, glue: !m.wing && !!m.pick, place: !m.wing && !!m.pick, tidy: !!m.wing && !m.open, hub: !!m.wing && wheels && !m.open,
    };
    if (want[m.step]) return;
    m.step = m.open ? (wheels ? 'shut' : m.rims ? 'fit' : m.axles[0] || m.axles[1] ? 'pull' : 'wheels') : !m.wing ? (m.pick ? 'glue' : 'smooth') : 'hub';
  }
  private go(s: Step) {
    this.clear(); this.m.step = s; this.hinted = false; this.quiet = 0; this.acts[s].enter?.(); this.view.sync(this.m); this.keep(); this.fresh();
  }
  private fresh() { this.tray.set(this.acts[this.m.step].tray?.() ?? []); }
  /** 存檔。每個步驟做完、每次放開手指都會存 */
  private keep() { this.m.field = this.view.deck.save(); commit(); }
  /** 收掉這一步臨時擺出來的東西 */
  private temp: THREE.Object3D[] = [];
  private put<T extends THREE.Object3D>(o: T, to: THREE.Object3D = this.extra) { o.traverse((c) => { c.castShadow = true; }); to.add(o); this.temp.push(o); return o; }
  private clear() { for (const o of this.temp) o.removeFromParent(); this.temp = []; for (const k in this.tools) this.tools[k as ToolName].visible = false; this.x.ring(0, 0, 0); this.x.sound.rub(0); }
  private stop() { this.x.sound.rub(0); }

  // ---------- 座標 ----------
  private px(p: THREE.Vector3) { const v = p.clone().project(this.x.camera); return new THREE.Vector2(((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight); }
  /** 焦點處一個單位有幾 px */
  private get scale() { return innerHeight / 2 / Math.tan((this.x.camera.fov * D) / 2) / this.dist; }
  /** 螢幕點打到「通過 p、法線 n」的平面上哪裡；沒給 n 就用正對鏡頭的平面 */
  private onPlane(x: number, y: number, p: THREE.Vector3, n?: THREE.Vector3) {
    this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.x.camera);
    return this.ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n ?? this.x.camera.getWorldDirection(new V()).negate(), p), new V()) ?? p.clone();
  }
  private world(o: 'shell' | 'chassis', p: number[]) { return this.view.car[o].localToWorld(new V(...(p as [number, number, number]))); }
  private tip(t: Touch) { return new THREE.Vector2(t.x, t.y - t.lift); }
  /** 手指底下那點，換成車殼座標 */
  private onDeck(t: Touch) { const { deck } = this.view.car, tip = this.tip(t); return this.view.car.shell.worldToLocal(this.onPlane(tip.x, tip.y, this.world('shell', deck.mount), new V(0, 1, 0))); }
  private get wheelR() { return Math.max(...this.m.axles.map((a) => (a ? WHEELS[a].r : 0))); }

  // ---------- 擺放 ----------
  private place() {
    const m = this.m, s = m.step, { shell, chassis } = this.pose, w = this.view.car.wheels, r = this.wheelR, stand = r ? r - w.y : 0.225;
    if (m.open) {
      chassis.p.set(0, MAT_Y + stand, 0.42); chassis.q.identity(); shell.p.set(0, MAT_Y + 0.212, -0.62); shell.q.identity(); return;
    }
    const flip = s === 'unscrew' || s === 'lift' || s === 'screw';
    if (flip) { shell.p.set(0, MAT_Y + 0.345, 0); shell.q.copy(FLIP); }
    else { shell.p.set(0, MAT_Y + stand, 0); shell.q.copy(turned(s === 'hub' ? this.yaw : s === 'flick' || s === 'arch' ? 0 : 90)); }
    chassis.p.copy(shell.p); chassis.q.copy(shell.q);
  }
  /** k = 1 直接到位 */
  private settle(k: number) {
    this.place();
    for (const o of ['shell', 'chassis'] as const) { const g = this.view.car[o], q = this.pose[o]; g.position.lerp(q.p, k); g.quaternion.slerp(q.q, k); }
    this.model.root.updateMatrixWorld(true);
  }
  private camera(dt: number) {
    const c = this.x.camera, v = this.acts[this.m.step].view(), r = this.tray.room(), W = innerWidth, H = innerHeight, th = Math.tan((c.fov * D) / 2), k = this.cam.d ? 1 - Math.exp(-dt * 5.5) : 1, q = this.cam;
    const d = Math.max(v.w / 2 / ((th * W) / H) / (r.w / W), v.h / 2 / th / (r.h / H));
    q.at.lerp(v.at, k); q.d += (d - q.d) * k; q.el += (v.el - q.el) * k; q.sx += (0.5 - (r.x + r.w / 2) / W - q.sx) * k; q.sy += (0.5 - (r.y + r.h / 2) / H - q.sy) * k;
    c.aspect = W / H; c.setViewOffset(W, H, W * q.sx, H * q.sy, W, H);
    c.position.set(0, Math.sin(q.el * D), Math.cos(q.el * D)).multiplyScalar(q.d).add(q.at); c.lookAt(q.at); c.updateMatrixWorld(); this.dist = q.d;
    return Math.abs(d - q.d) < 0.04 * d && q.at.distanceTo(v.at) < 0.03 * d;
  }
  resize() { this.cam.d = 0; }
  /** 零件自己飛走（收進零件盒、掉下去） */
  private fly(o: THREE.Object3D, by: THREE.Vector3) { this.x.stage.scene.attach(o); this.flying.push({ o, from: o.position.clone(), to: o.position.clone().add(by), t: 0 }); }

  // ---------- 主迴圈 ----------
  ready = false;
  frame(dt: number) {
    this.flush(dt); this.settle(1 - Math.exp(-dt * 9)); this.ready = this.camera(dt);
    const lamps = this.view.car.lamps, up = this.m.lamps ? this.view.car.lampUp : 0; lamps.rotation.z += (up - lamps.rotation.z) * (1 - Math.exp(-dt * 12));
    this.acts[this.m.step].frame?.(dt, this.t);
    for (const f of this.flying) { f.t = Math.min(1, f.t + dt / 0.5); f.o.position.lerpVectors(f.from, f.to, f.t * f.t).y += Math.sin(f.t * Math.PI) * 0.25; f.o.rotation.x += dt * 2; if (f.t >= 1) f.o.removeFromParent(); }
    this.flying = this.flying.filter((f) => f.t < 1);
    this.view.deck.bloom.value = Math.min(1, this.view.deck.bloom.value + dt / 1.6); this.view.deck.update(); this.dust.update(dt);
    // 沒人動手時示範手勢，碰到就收起來
    this.quiet = this.t ? 0 : this.quiet + dt;
    if (!this.t && this.ready && !this.hinted && this.quiet > (this.m.step === 'hub' ? 1e9 : 0.7)) { this.hinted = true; const h = this.acts[this.m.step].hint?.(); if (h) { const p = this.px(h[1]); this.tray.hint(h[0], p.x, p.y); } }
    if (this.quiet > 6) { this.hinted = false; this.quiet = 1; }
    if (this.t || this.quiet < 1.5 || this.flying.length || this.m.step === 'hub' || this.m.step === 'flick') this.x.stage.refreshShadow();
  }

  // ---------- 手指 ----------
  down(x: number, y: number, touch: boolean) { this.pend = { x: 0, y: 0, on: false }; this.t = { x, y, x0: x, y0: y, lift: touch ? tuning.touchLift : 0, far: 0 }; this.tray.hint(null); this.tray.dim(true); this.acts[this.m.step].down?.(this.t); }
  /** 拖曳先攢著，每一格處理一次：速度用畫面時間算，不受事件頻率影響 */
  private pend = { x: 0, y: 0, on: false };
  drag(dx: number, dy: number, x: number, y: number) { const t = this.t; if (!t) return; t.x = x; t.y = y; t.far = Math.max(t.far, Math.hypot(x - t.x0, y - t.y0)); this.pend.x += dx; this.pend.y += dy; this.pend.on = true; }
  private flush(dt: number) { const p = this.pend; if (!p.on) return; const { x, y } = p; p.x = p.y = 0; p.on = false; if (this.t) this.acts[this.m.step].drag?.(this.t, x, y, Math.max(dt, 1 / 120)); }
  release() { this.flush(1 / 60); const t = this.t; if (!t) return; this.acts[this.m.step].up?.(t); this.t = null; this.tray.dim(false); this.x.sound.rub(0); this.keep(); }
  private get ref() { return Math.min(innerWidth, 560); }

  // ---------- 每一步 ----------
  private build(): Record<Step, Act> {
    const { sound } = this.x, at = (x: number, y: number, z: number) => new V(x, MAT_Y + y, z);
    const m = () => this.m, car = () => this.view.car, tool = (n: ToolName) => this.tools[n];
    const names = (k: Record<string, unknown>) => Object.keys(k).filter((id) => (save.parts[id] ?? 0) > 0);
    const deckAt = (x: number, z = 0) => this.world('shell', car().deck.at(x, z));

    // ----- 螺絲：dir = 1 鬆開、-1 鎖緊 -----
    const turning = (step: 'unscrew' | 'screw'): Act => {
      let seat: THREE.Vector2 | null = null, last: number | null = null, sx = 0, sy = 0, tick = 0, spin = 0, jumped = false, miss = 0;
      const out = step === 'unscrew', cur = () => m().screws.findIndex((s) => (out ? s < 1 : s > 0)), head = (i: number) => this.world('chassis', [car().screws[i][0], this.view.screws[i].position.y - 0.007, car().screws[i][2]]);
      const reset = () => { seat = null; last = null; jumped = false; miss = 0; };
      const trySeat = (t: Touch) => {
        const i = cur(); if (i < 0 || seat || jumped) return;
        if (this.tip(t).distanceTo(this.px(head(i))) < tuning.screwSnap) { seat = new THREE.Vector2(t.x, t.y); last = null; sx = t.x; sy = t.y; sound.pop(1500, 0.5); }
      };
      const loose: THREE.Object3D[] = [];
      return {
        view: () => { const i = Math.max(0, cur()); return { at: at(car().screws[i][0] * 0.72, 0.5, 0), w: 1.15, h: 1.05, el: 58 }; },
        hint: () => { const i = cur(); return i < 0 ? null : [out ? 'ccw' : 'cw', head(i)]; },
        enter: () => {
          reset(); loose.length = 0;
          if (!out) m().screws.forEach((s, i) => { if (s >= 1) m().screws[i] = 0.999; });
          else for (const i of [0, 1]) { const s = this.put(screw()); s.position.set(car().screws[i][0] * 0.6 + 0.1, MAT_Y + 0.02, 0.62); s.rotation.set(1.45, 0, i + 0.4); loose.push(s); }
        },
        down: (t) => { reset(); trySeat(t); },
        drag: (t, dx, dy) => {
          if (!seat) {
            trySeat(t);
            // 沒對準就開始轉：起子在旁邊打滑
            if (!seat && !jumped && cur() >= 0 && this.tip(t).distanceTo(this.px(head(cur()))) < 90 && (miss += Math.hypot(dx, dy)) > 170) { miss = 0; m().slips++; sound.slip(); }
            if (!seat) return;
          }
          if (Math.hypot(t.x - seat.x, t.y - seat.y) > tuning.screwReach) { seat = null; jumped = true; m().slips++; sound.slip(); return; }
          const d = Math.hypot(t.x - sx, t.y - sy); if (d < 6) return;
          const a = Math.atan2(t.y - sy, t.x - sx); sx = t.x; sy = t.y;
          let turn = last === null ? 0 : ((((a - last) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; last = a; if (Math.abs(turn) > 1.5) turn = 0;
          const i = cur(), was = m().screws[i], s = clamp(was - turn / (2 * Math.PI * tuning.screwTurns), 0, 1); m().screws[i] = s; spin -= turn;
          if (Math.floor((tick += Math.abs(s - was) * tuning.screwTurns * 8)) >= 1) { tick = 0; sound.tick(0.2 + 0.4 * (out ? s : 1 - s)); }
          this.view.setScrew(i, Math.min(s, out ? 1 : 0.999));
          if (s !== (out ? 1 : 0)) return;
          reset(); jumped = true; if (out) sound.pop(900, 0.8); else sound.clunk();
          if (cur() < 0) this.go(out ? 'lift' : 'flick'); else { this.keep(); this.hinted = false; }
        },
        up: reset,
        frame: (_, t) => {
          loose.forEach((s, i) => { s.visible = m().screws[i] >= 1; });
          const g = tool('driver'), i = cur(); g.visible = !!t && i >= 0; if (!t || i < 0) return;
          const h = head(i), tip = this.tip(t); g.position.copy(seat ? h : this.onPlane(tip.x, tip.y, h, new V(0, 1, 0))); g.rotation.set(seat ? 0 : 0.22, spin, seat ? 0 : -0.12, 'XZY');
        },
      };
    };

    // ----- 往上拉開：拉一點會黏住，過頭就「啵」一聲 -----
    const pullUp = (t: Touch, share: number) => { const u = clamp((t.y0 - t.y) / (innerHeight * share), 0, 1); return { u, lift: u < 0.7 ? u * 0.05 : 0.035 + (u - 0.7) * 0.9 }; };
    const chassisView = (): View => ({ at: at(0, 0.1, 0.5), w: 2.25, h: 1.35, el: 52 });

    // ----- 裝輪軸 -----
    let loose: (THREE.Group | null)[] = [null, null], held = -1;
    const slot = (i: number) => this.world('chassis', [i ? car().wheels.xr : car().wheels.xf, car().wheels.y, 0]), rest = (i: number) => at(i ? car().wheels.xr : car().wheels.xf, WHEELS[m().rims!].r, 1.18);
    const swap: TrayItem = { text: '換一組', kind: 'line', run: () => { const s = m(), id = s.rims ?? s.axles[0]!; have(id, 1); s.rims = null; s.axles = [null, null]; sound.pop(); this.go('wheels'); } };
    const washers = (): TrayItem => ({ text: '墊片', kind: 'line', on: m().washers, run: () => { m().washers = !m().washers; sound.pop(1800, 0.5); this.go(m().step); } });
    // ----- 撥輪子 -----
    const w = [0, 0], a = [0, 0], went = [0, 0], good = [false, false], bad: ('arch' | 'side' | null)[] = [null, null]; let which = -1, rubT = 0;
    const flicked = () => m().axles.map((_, i) => rubs(car(), m(), i as 0 | 1));
    const marks: THREE.Object3D[] = [];
    const reopen: TrayItem = { text: '拆開', kind: 'line', run: () => { this.go('unscrew'); } };

    // ----- 砂紙、補土 -----
    let using: 'sand' | 'putty' = 'sand', near = new V(), stroke = 0;
    const toolItem = (id: 'sand' | 'putty', text: string): TrayItem => ({ text, kind: 'line', on: using === id, run: () => { using = id; sound.pop(1200, 0.4); this.fresh(); } });
    const rubbing: Pick<Act, 'down' | 'drag' | 'frame'> = {
      down: (t) => { near = this.onDeck(t); stroke = 0; if (using === 'putty') sound.pop(320, 0.5); },
      drag: (t, _dx, _dy, dt) => {
        const p = this.onDeck(t), len = Math.hypot(p.x - near.x, p.z - near.z), n = Math.min(12, Math.ceil(len / 0.02)) || 1, { deck } = this.view; let took = 0;
        for (let i = 1; i <= n; i++) {
          const x = near.x + ((p.x - near.x) * i) / n, z = near.z + ((p.z - near.z) * i) / n;
          if (using === 'sand') took += deck.sand(x, z, tuning.sandSize, (len / n) * tuning.sandRate * 4); else deck.smear(x, z, 0.05, (len / n) * 14);
        }
        near = p; const v = len / dt; stroke += len;
        if (using === 'sand') { sound.rub(Math.min(1, v * 0.7), 2600 + 1400 * Math.min(1, v * 0.4), 0.7); if (took > 0.0002 && stroke > 0.03) { stroke = 0; this.dust.puff(deckAt(p.x, p.z), 3, 0xb9b4aa, 0.08); } } else sound.rub(Math.min(0.25, v * 0.2), 500, 0.8);
      },
      frame: (dt, t) => {
        const g = tool(using); tool(using === 'sand' ? 'putty' : 'sand').visible = false; g.visible = !!t; if (!t) return;
        const p = this.onDeck(t), { deck } = car(); p.x = clamp(p.x, deck.x0 - 0.02, deck.x1 + 0.05); p.z = clamp(p.z, -0.36, 0.36); g.position.copy(deckAt(p.x, p.z)); g.rotation.set(0, 0, 0);
        if (using === 'putty') this.view.deck.fill(p.x, p.z, 0.036, tuning.puttyRate * dt); else sound.rub(0);
      },
    };
    const deckView = (width: number, el: number, up = 0.02): View => ({ at: this.poseAt(car().deck.mount, up), w: width, h: 0.56, el });

    // ----- 膠、壓尾翼 -----
    let ghost: THREE.Group | null = null, blobs: THREE.Mesh[] = [], hang = { x: 0, z: 0 }, grab = new V(), press = 0, still = new THREE.Vector2();
    const foot = (i: number) => (i ? -FOOT_Z : FOOT_Z), shine = new THREE.MeshPhysicalMaterial({ color: 0xdfe6ea, roughness: 0.05, transparent: true, opacity: 0.62, clearcoat: 1 });
    const showGlue = () => blobs.forEach((b, i) => { const g = m().glue[i], { hx, hz } = WINGS[m().pick!], k = Math.sqrt(g / tuning.glueMax); b.visible = g > 0.02; b.scale.set((hx + 0.009) * k, 0.011 * Math.cbrt(g), (hz + 0.009) * k); }); // 剛好填滿框 = 再多就會溢出來
    const addGlue = () => { blobs = [0, 1].map((i) => { const b = this.put(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), shine), car().shell); b.castShadow = false; b.position.set(...car().deck.at(car().deck.mount[0], foot(i))); return b; }); showGlue(); };
    /** 腳座該黏在哪：四個角的框 */
    const marksOnDeck = (id: string) => { const { hx, hz } = WINGS[id]; for (const i of [0, 1]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [lx, lz] of [[0.012, 0.0025], [0.0025, 0.012]]) { const x = car().deck.mount[0] + sx * (hx + 0.009) - (lx > lz ? (sx * lx) / 2 : 0), z = foot(i) + sz * (hz + 0.009) - (lz > lx ? (sz * lz) / 2 : 0), o = this.put(new THREE.Mesh(new THREE.BoxGeometry(lx, 0.0015, lz), new THREE.MeshBasicMaterial({ color: 0x9a2410 })), car().shell); o.castShadow = false; o.position.set(...car().deck.at(x, z)); o.position.y += 0.0012; } };
    const lineUp = () => { const p = car().deck.at(car().deck.mount[0] + hang.x, 0), far = Math.hypot(hang.x, hang.z); ghost!.position.set(p[0], p[1] + 0.004 + 0.17 * ease(far, 0.03, 0.13), hang.z); };

    // ----- 線鋸 -----
    let wob = 0, side = 0, ref = 0, dir = 0;
    const cutX = (c: number) => { const { hx } = WINGS[m().wing!]; return car().deck.mount[0] + m().pos[0] - hx - 0.006 + c * (hx * 2 + 0.012); }, lineY = () => car().deck.at(cutX(0), FOOT_Z)[1] + tuning.sawStub;

    return {
      hub: {
        view: () => ({ at: at(0, 0.3, 0), w: 2.2, h: 1.45, el: 24 }),
        enter: () => { this.spinV = 0; },
        tray: () => [
          { text: '換輪框', kind: 'line', run: () => this.go('unscrew') }, { text: '換尾翼', kind: 'line', run: () => { m().cut = 0; m().off = 0; this.go('saw'); } },
          { text: '完成', kind: 'accent', off: !m().did.wheels && !m().did.wing, run: () => this.finish() },
        ],
        down: () => { this.spinV = 0; },
        drag: (_, dx, _dy, dt) => { const d = (dx / this.ref) * tuning.yawPerScreen; this.yaw += d; this.spinV += (d / dt - this.spinV) * 0.4; },
        up: (t) => {
          if (t.far > 9) return;
          this.spinV = 0; // 點跳燈：掀開、收起來
          if ([-1, 1].some((s) => this.px(this.world('shell', [car().lamps.position.x + 0.06, car().lamps.position.y, s * 0.227])).distanceTo(new THREE.Vector2(t.x, t.y)) < 46)) { m().lamps = !m().lamps; sound.clunk(0.5); }
        },
        frame: (dt, t) => { if (!t) { this.yaw += clamp(this.spinV, -500, 500) * dt; this.spinV *= Math.exp(-dt * 5); } },
      },
      unscrew: turning('unscrew'), screw: turning('screw'),
      lift: {
        view: () => ({ at: at(0, 0.42, 0), w: 2.3, h: 1.5, el: 36 }), hint: () => ['up', at(0, 0.55, 0.1)],
        drag: (t) => { if (pullUp(t, 0.2).u < 1) return; m().open = true; sound.clunk(0.8); sound.pop(500, 0.9); this.go('pull'); this.t = null; this.tray.dim(false); },
        frame: (_, t) => { if (t) { const { u, lift } = pullUp(t, 0.2); car().chassis.position.y = this.pose.chassis.p.y + lift; car().chassis.rotation.z = u * 0.05; } },
      },
      pull: {
        view: chassisView, hint: () => ['up', slot(m().axles[0] ? 0 : 1)],
        down: (t) => { held = [0, 1].filter((i) => m().axles[i] && this.px(slot(i)).distanceTo(new THREE.Vector2(t.x, t.y)) < innerWidth * 0.32).sort((p, q) => this.px(slot(p)).distanceTo(new THREE.Vector2(t.x, t.y)) - this.px(slot(q)).distanceTo(new THREE.Vector2(t.x, t.y)))[0] ?? -1; },
        drag: (t) => {
          if (held < 0) return;
          const { u, lift } = pullUp(t, 0.16), g = this.view.axles[held]!; g.position.y = car().wheels.y + lift; g.rotation.x = u * 0.06 * Math.sin(t.y);
          if (u < 1) return;
          const id = m().axles[held]!; this.fly(g, new V(0, -0.3, 2.4)); this.view.axles[held] = null; m().axles[held] = null; held = -1; sound.pop(600, 0.9); sound.clunk(0.4);
          if (!m().axles[0] && !m().axles[1]) { have(id, 1); this.go('wheels'); } else { this.view.sync(m()); this.keep(); this.hinted = false; }
        },
        up: () => { held = -1; this.view.sync(m()); },
      },
      wheels: {
        view: chassisView,
        tray: () => names(WHEELS).map((id) => { const k = WHEELS[id]; return { text: PART_NAMES[id], sub: `${mm(k.r * 2).toFixed(1)}×${mm(k.z * 2).toFixed(0)}`, kind: 'part', img: this.thumb(id), count: save.parts[id], run: () => { have(id, -1); m().rims = id; sound.clunk(0.5); this.go('fit'); } }; }),
      },
      fit: {
        view: () => ({ at: at(0, 0.05, 0.78), w: 2.25, h: 1.95, el: 56 }), hint: () => { const i = m().axles[0] ? 1 : 0; return ['up', rest(i)]; },
        enter: () => { held = -1; loose = [0, 1].map((i) => { if (m().axles[i]) return null; const g = this.put(axle(m().rims!, m().washers)); g.position.copy(rest(i)); return g; }); },
        tray: () => [swap, washers()],
        down: (t) => { const p = new THREE.Vector2(t.x, t.y), d = (i: number) => (loose[i] ? this.px(loose[i]!.position).distanceTo(p) : 1e9); held = d(0) < d(1) ? 0 : 1; if (d(held) > innerWidth * 0.3) held = -1; else { const g = loose[held]!; grab = g.position.clone().sub(this.onPlane(t.x, t.y, g.position)); sound.pop(1100, 0.3); } },
        drag: (t) => {
          if (held < 0) return;
          const g = loose[held]!, s = slot(held), y = Math.max(0, 0.32 - g.position.distanceTo(s)); g.position.copy(this.onPlane(t.x, t.y, rest(held)).add(grab)); g.position.y = Math.max(MAT_Y + WHEELS[m().rims!].r, g.position.y) + y * 0.2;
          if (this.px(g.position).distanceTo(this.px(s)) > 34) return;
          m().axles[held] = m().rims; g.removeFromParent(); loose[held] = null; held = -1; sound.clunk(); this.view.sync(m());
          if (m().axles[0] && m().axles[1]) { m().rims = null; this.go('shut'); } else { this.keep(); this.hinted = false; }
        },
        up: () => { held = -1; },
        frame: (dt) => loose.forEach((g, i) => { if (g && i !== held) g.position.lerp(rest(i), 1 - Math.exp(-dt * 10)); }),
      },
      shut: {
        view: () => ({ at: at(0, 0.2, -0.05), w: 2.3, h: 2.05, el: 46 }), hint: () => ['down', at(0, 0.45, -0.6)], tray: () => [swap, washers()],
        frame: (_, t) => {
          if (!t) return;
          const from = this.pose.shell.p, to = this.pose.chassis.p, span = this.px(to).y - this.px(from).y, u = clamp((t.y - t.y0) / Math.max(60, span * 0.9), 0, 1);
          car().shell.position.lerpVectors(from, to, ease(u, 0, 0.8)).y += Math.sin(ease(u, 0, 1) * Math.PI) * 0.42; car().shell.quaternion.identity();
          if (u < 1) return;
          m().open = false; m().screws = [0.999, 0.999]; sound.clunk(); this.t = null; this.tray.dim(false); this.go('screw');
        },
      },
      flick: {
        view: () => ({ at: at(0, 0.24, 0.35), w: 2.2, h: 0.95, el: 14 }), hint: () => { const i = good[0] ? 1 : 0; return ['flick', slot(i).add(new V(0, 0, 0.35))]; },
        enter: () => { for (const i of [0, 1]) { w[i] = went[i] = 0; good[i] = false; bad[i] = null; } marks.length = 0; },
        tray: () => { const b = bad.find((q) => q); return !b ? [] : b === 'arch' ? [{ text: '磨輪拱', kind: 'line', run: () => this.go('arch') }, reopen] : [reopen]; },
        down: (t) => { const p = new THREE.Vector2(t.x, t.y), d = [0, 1].map((i) => this.px(slot(i).add(new V(0, 0, 0.35))).distanceTo(p)); which = d[0] < d[1] ? 0 : 1; if (d[which] > innerWidth * 0.26) which = -1; else w[which] = 0; },
        drag: (_, dx, _dy, dt) => { if (which < 0) return; const v = -dx / Math.min(this.scale, 200) / WHEELS[m().axles[which]!].r / dt; w[which] += (clamp(v, -60, 60) - w[which]) * 0.5; },
        up: () => { if (which >= 0) { went[which] = 0; which = -1; } },
        frame: (dt, t) => {
          let noise = 0;
          for (const i of [0, 1] as const) {
            const g = this.view.axles[i]; if (!g) continue;
            const why = flicked()[i], fast = Math.abs(w[i]), was = a[i];
            a[i] += w[i] * dt; for (const c of [0, 1]) g.children[c].rotation.z = a[i];
            if (t && which === i) { w[i] *= Math.exp(-dt * 6); continue; }
            went[i] += fast * dt; w[i] *= Math.exp(-dt / (why ? tuning.wheelRub : tuning.wheelCoast)); if (Math.abs(w[i]) < 0.35) w[i] = 0;
            if (why && fast > 3) {
              noise = Math.max(noise, Math.min(1, fast / 14)); rubT += dt;
              const r = WHEELS[m().axles[i]!].r; if (rubT > 0.05) { rubT = 0; this.dust.puff(slot(i).add(why === 'arch' ? new V((Math.random() - 0.5) * 0.12, r, 0.37) : new V(0, -r * 0.4, 0.3)), 3, why === 'arch' ? 0x1b1b1b : 0x8a8780, 0.03, 0.1); }
              if (!bad[i]) { bad[i] = why; this.scuff(i, why); this.fresh(); }
            } else if (!why && Math.floor(was / 0.9) !== Math.floor(a[i] / 0.9)) sound.tick(Math.min(0.5, fast / 60));
            if (!why && !good[i] && went[i] > Math.PI * 2.2) { good[i] = true; this.hinted = false; this.quiet = 0; sound.ding([i ? 3 : 1]); }
          }
          sound.rub(noise * 0.8, 900 + 500 * noise, 2.5);
          if (good[0] && good[1] && Math.abs(w[0]) + Math.abs(w[1]) < 12) { m().did.wheels = true; sound.ding([2, 4]); this.go('hub'); }
        },
      },
      arch: {
        view: () => { const i = flicked()[0] === 'arch' ? 0 : 1; return { at: slot(i).add(new V(0, 0.07, 0.35)), w: 0.85, h: 0.6, el: 12 }; },
        hint: () => { const i = flicked()[0] === 'arch' ? 0 : 1; return ['saw', slot(i).add(new V(0, 0.17, 0.37))]; },
        enter: () => { [0, 1].forEach((i) => { if (flicked()[i]) this.scuff(i, 'arch'); }); }, tray: () => [reopen],
        drag: (t, dx, dy, dt) => {
          const why = flicked(), i = why[0] === 'arch' ? 0 : 1; if (why[i] !== 'arch') return;
          const c = this.px(slot(i).add(new V(0, 0, 0.37))), d = this.tip(t).distanceTo(c) / this.scale, len = Math.hypot(dx, dy) / this.scale; if (d < 0.08 || d > 0.3) return;
          if (i) m().arch = Math.max(0.5, m().arch); m().arch = Math.min(i ? 1 : 0.5, m().arch + len * tuning.archRate * 0.5); this.view.setArch(m());
          sound.rub(Math.min(1, (len / dt) * 0.8), 3000, 0.7); if ((stroke += len) > 0.05) { stroke = 0; const p = this.tip(t); this.dust.puff(this.onPlane(p.x, p.y, slot(i).add(new V(0, 0, 0.4))), 4, 0xc9c5bb, 0.03, 0.1); }
          if (rubs(car(), m(), i)) return;
          sound.ding([i ? 3 : 1]); this.clear(); if (i || flicked()[1] !== 'arch') { if (!i) m().arch = Math.max(m().arch, 0); this.t = null; this.tray.dim(false); this.go('flick'); } else { m().arch = 0.5; this.scuff(1, 'arch'); this.keep(); }
        },
        frame: (_, t) => { const g = tool('sand'); g.visible = !!t; if (!t) return; const i = flicked()[0] === 'arch' ? 0 : 1, p = this.tip(t), c = slot(i).add(new V(0, 0, 0.4)); g.position.copy(this.onPlane(p.x, p.y, c)); const q = g.position.clone().sub(c); g.rotation.set(Math.PI / 2 - 0.5, 0, 0); g.rotateY(-Math.atan2(q.y, q.x) + Math.PI / 2); },
      },
      saw: {
        view: () => ({ at: this.poseAt(car().deck.mount, 0.05), w: 1.0, h: 0.6, el: 20 }), hint: () => ['saw', this.world('shell', [cutX(0), lineY(), 0])],
        enter: () => { wob = 0; side = 0; for (let i = -12; i <= 12; i++) { const o = this.put(new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.0028, 0.013), new THREE.MeshBasicMaterial({ color: 0xe5381b })), car().shell); o.castShadow = false; o.position.set(cutX(0) - 0.002, lineY(), i * 0.026); } },
        tray: () => (m().cut > 0 ? [] : [{ text: '先不改', kind: 'line', run: () => this.go('hub') }]),
        down: (t) => { const y = this.px(this.world('shell', [cutX(0), lineY(), 0])).y, d = this.tip(t).y - y; ref = Math.abs(d) < 34 ? this.tip(t).y : y + Math.sign(d) * 34; dir = 0; if (!m().cut) this.tray.set([]); },
        drag: (t, dx, _dy, dt) => {
          const s = m(); if (!s.wing) return;
          const v = Math.abs(dx) / this.ref / dt, over = Math.max(0, v - 2.6), was = s.cut, step = (Math.abs(dx) / this.ref / tuning.sawLength) * Math.min(1, 3.2 / Math.max(v, 1e-3));
          // 鋸片跟著手的高低走；拉太快會自己飄
          wob = clamp(wob + (Math.random() - 0.5) * over * tuning.sawWander * Math.sqrt(dt), -0.02, 0.02);
          const want = clamp(((ref - this.tip(t).y) / this.scale) * tuning.sawFollow + wob, -0.026, 0.026); s.off += (want - s.off) * (1 - Math.exp(-step * 26));
          s.cut = Math.min(1, s.cut + step); side = clamp(side + dx / this.scale, -0.24, 0.24);
          this.view.deck.saw(was ? cutX(was) : -9, cutX(s.cut), tuning.sawStub + s.off, WINGS[s.wing], car().deck.mount[0] + s.pos[0], s.pos[1]);
          sound.rub(Math.min(1, 0.2 + v * 0.35), dx > 0 ? 1900 : 1350, 2.2); if (Math.sign(dx) && Math.sign(dx) !== dir) { dir = Math.sign(dx); sound.pop(dir > 0 ? 1300 : 950, 0.25); navigator.vibrate?.(5); }
          if ((stroke += Math.abs(dx) / this.ref) > 0.05) { stroke = 0; for (const z of [-FOOT_Z, FOOT_Z]) this.dust.puff(this.world('shell', [cutX(s.cut) - 0.02, lineY() + s.off, z]), 2, 0xcfcbc2, 0.03, 0.12); }
          if (s.cut < 1) return;
          const g = this.view.wing!; this.view.wing = null; this.fly(g, new V(0.5, -0.1, 2.2)); this.x.sound.clunk(0.7); sound.pop(520, 0.9); have(s.wing, 1); s.wing = null; s.pos = [0, 0]; s.cut = s.off = 0; s.did.wing = true; using = 'sand'; this.t = null; this.tray.dim(false); sound.rub(0); this.go('smooth');
        },
        up: () => this.fresh(),
        frame: (_, t) => { const g = tool('saw'); g.visible = !!t || m().cut > 0; if (!m().wing) { g.visible = false; return; } g.position.copy(this.world('shell', [cutX(m().cut), lineY() + m().off, 0])); g.position.x += side; g.rotation.set(-0.25, 0, 0); if (t) sound.rub(0); },
      },
      smooth: {
        view: () => deckView(0.82, 50), hint: () => ['saw', deckAt(car().deck.mount[0], FOOT_Z)], ...rubbing,
        tray: () => [toolItem('sand', '砂紙'), toolItem('putty', '補土'), { text: '裝尾翼', kind: 'accent', run: () => this.go('wing') }],
      },
      tidy: {
        view: () => deckView(0.82, 50), hint: () => ['saw', deckAt(car().deck.mount[0] - 0.05, FOOT_Z)], ...rubbing, enter: () => { using = 'sand'; },
        tray: () => [toolItem('sand', '砂紙'), { text: '好了', kind: 'accent', run: () => this.go('hub') }],
      },
      wing: {
        view: () => deckView(1.0, 34),
        tray: () => [...names(WINGS).map((id): TrayItem => ({ text: PART_NAMES[id], kind: 'part', img: this.thumb(id), count: save.parts[id], run: () => { have(id, -1); m().pick = id; m().glue = [0, 0]; sound.clunk(0.5); this.go('glue'); } })), { text: '再磨一下', kind: 'line', run: () => this.go('smooth') }],
      },
      glue: {
        view: () => deckView(0.82, 46), hint: () => ['hold', deckAt(car().deck.mount[0], foot(m().glue[0] > tuning.glueMin ? 1 : 0))],
        enter: () => { marksOnDeck(m().pick!); addGlue(); },
        tray: () => [{ text: '換一片', kind: 'line', run: () => { have(m().pick!, 1); m().pick = null; m().glue = [0, 0]; this.go('wing'); } }, { text: '黏上去', kind: 'accent', off: !m().glue.some((g) => g > 0.05), run: () => this.go('place') }],
        up: () => this.fresh(),
        frame: (dt, t) => {
          const g = tool('glue'); g.visible = !!t; if (!t) return;
          const p = this.onDeck(t), i = p.z > 0 ? 0 : 1, { hx, hz } = WINGS[m().pick!], on = Math.abs(p.x - car().deck.mount[0]) < hx + 0.035 && Math.abs(p.z - foot(i)) < hz + 0.045;
          p.x = clamp(p.x, car().deck.x0, car().deck.x1); p.z = clamp(p.z, -0.29, 0.29); g.position.copy(on ? deckAt(car().deck.mount[0], foot(i)) : deckAt(p.x, p.z)); g.position.y += on ? 0.012 * Math.cbrt(m().glue[i]) : 0; g.rotation.set(0, 0, 0);
          if (on) { const was = m().glue[i]; m().glue[i] = Math.min(4, was + tuning.glueRate * dt); if (Math.floor(was * 6) !== Math.floor(m().glue[i] * 6)) sound.pop(380 + 160 * was, 0.3); showGlue(); }
          else if ((stroke += dt) > 0.15) { stroke = 0; m().spill += 0.05; this.view.deck.spill(p.x, p.z, 0.25, { hx: 0.004, hz: 0.004 }); sound.pop(420, 0.25); } // 擠到外面去了
        },
      },
      place: {
        view: () => deckView(1.0, 36, 0.05), hint: () => ['hold', deckAt(car().deck.mount[0], 0)],
        enter: () => { marksOnDeck(m().pick!); addGlue(); press = 0; ghost = this.put(wing(m().pick!, car().paint), car().shell); hang = { x: -0.05, z: 0.11 }; lineUp(); },
        tray: () => [{ text: '再擠一點膠', kind: 'line', run: () => this.go('glue') }],
        down: (t) => { const p = this.onDeck(t); grab.set(hang.x - p.x, 0, hang.z - p.z); press = 0; still.set(t.x, t.y); },
        // k：靠近時有一點吸力
        drag: (t) => { const p = this.onDeck(t); let x = p.x + grab.x, z = p.z + grab.z; const far = Math.hypot(x, z), k = far < 0.012 ? 0.5 : far < 0.05 ? 0.5 + (0.5 * (far - 0.012)) / 0.038 : 1; x *= k; z *= k; if (press > 0.25 && still.distanceTo(new THREE.Vector2(t.x, t.y)) < 7) return; hang = { x: clamp(x, -0.2, 0.2), z: clamp(z, -0.4, 0.4) }; if (still.distanceTo(new THREE.Vector2(t.x, t.y)) >= 7) { press = 0; still.set(t.x, t.y); } },
        up: () => { press = 0; this.x.ring(0, 0, 0); },
        frame: (dt, t) => {
          if (!ghost) return; lineUp();
          const down = Math.hypot(hang.x, hang.z) < 0.055; if (!t || !down) { this.x.ring(0, 0, 0); return; }
          if (!press) sound.pop(260, 0.5); press += dt; const u = press / tuning.pressSeconds, c = this.px(deckAt(car().deck.mount[0], 0)); this.x.ring(c.x, c.y, 74 - 40 * Math.min(1, u), true); ghost.position.y -= 0.004 * Math.min(1, u * 3);
          if (u >= 1) this.stick();
        },
      },
    };
  }
  private poseAt(p: number[], up: number) { return new V(...(p as [number, number, number])).applyQuaternion(this.pose.shell.q).add(this.pose.shell.p).add(new V(0, up, 0)); }
  /** 壓滿時間：膠夠就黏牢，不夠就掉；太多會溢出來起白霧 */
  private stick() {
    const m = this.m, { sound } = this.x, { mount } = this.view.car.deck, ghost = this.temp.find((o) => o.type === 'Group' && o.children.length)!; this.t = null; this.tray.dim(false); this.x.ring(0, 0, 0);
    if (Math.min(...m.glue) < tuning.glueMin) { this.fly(ghost, new V(0.25, -0.35, 0.6)); this.temp = this.temp.filter((o) => o !== ghost); sound.slip(); m.glue = [0, 0]; this.go('glue'); return; }
    m.pos = [ghost.position.x - mount[0], ghost.position.z]; const over = m.glue.map((g) => Math.max(0, g - tuning.glueMax));
    over.forEach((v, i) => { if (v > 0) this.view.deck.spill(mount[0] + m.pos[0], (i ? -FOOT_Z : FOOT_Z) + m.pos[1], 0.25 + v, m.pick === 'duck' ? { hx: 0.052, hz: 0.06 } : WINGS[m.pick!]); }); this.view.deck.bloom.value = 0;
    m.wing = m.pick; m.pick = null; m.glue = [0, 0]; m.spill += over[0] + over[1]; m.did.wing = true; sound.clunk(); sound.ding([1, 3]);
    this.go(this.view.deck.flaws(m.wing).haze > 0.05 ? 'tidy' : 'hub');
  }
  /** 磨到的地方留下刮痕 */
  private scuff(i: number, why: 'arch' | 'side') {
    const { wheels: w, side } = this.view.car, x = i ? w.xr : w.xf;
    for (const s of [-1, 1]) { const o = this.put(new THREE.Mesh(why === 'arch' ? new THREE.TorusGeometry(Math.max(w.arch + 0.004, WHEELS[this.m.axles[i]!].r + 0.007), 0.005, 6, 30, 1.5).rotateZ(Math.PI / 2 - 0.75) : new THREE.TorusGeometry(0.09, 0.004, 6, 30, 2.4).rotateZ(0.4), MAT.steel), why === 'arch' ? this.view.car.shell : this.view.car.chassis); o.position.set(x, w.y, s * (why === 'arch' ? 0.386 : side + 0.004)); }
  }
  private finish() {
    const m = this.m, r = judgeMod(m, this.view.deck); this.leave();
    m.did = { wheels: false, wing: false }; m.slips = 0; m.spill = 0; commit(); this.x.done(r);
  }
  /** 零件小圖，第一次用到才拍 */
  private pics = new Map<string, string>();
  private thumb(id: string) {
    let s = this.pics.get(id);
    if (!s) { const g = new THREE.Group(); if (WHEELS[id]) { const a = axle(id).children[1].clone(); a.position.set(0, 0, 0); a.rotation.y = -0.5; a.scale.setScalar(3.3); g.add(a); } else { const q = wing(id, this.view.car.paint); q.rotation.y = -2.25; q.scale.setScalar(1.95); q.position.y = id === 'gt' ? -0.2 : -0.07; g.add(q); } s = this.x.photo(g); this.pics.set(id, s); }
    return s;
  }
}
