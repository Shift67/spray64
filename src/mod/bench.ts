import * as THREE from 'three';
import { seeThrough } from '../post';
import type { CarModel } from '../carModel';
import { MAT_Y, type Stage } from '../stage';
import type { Sound } from '../sound';
import { MAT, type Insert } from '../cars/kit';
import { PART_NAMES } from '../names';
import { TIPS, jobOf } from '../guide';
import type { Todo } from '../orders';
import { commit, save, type ModSave, type Step } from '../save';
import { tuning } from '../tuning';
import { CANS, MIX, mixPaint, nearestCan, type Can } from '../cans';
import { DryMark } from '../drymark';
import { GATHER } from '../film';
import type { Painter } from '../painter';
import { modOf, isBare } from '../garage';
import { TEXT } from '../text';
import { opacity } from '../coat';
import { FOOT_Z, KITS, WHEELS, WINGS, aero, axle, fitText, mm, rubs, sizeOf, wing, type Skins } from './parts';
import { ModView, screw } from './view';
import { glow } from '../paintMaterial';
import { Dust, buildTools, type ToolName } from './tools';
import { buildTray, type HintKind, type TrayItem } from './tray';
import type { KitSlot, ModCar } from './car';
import { aim, newShot, type Look, type Shot } from '../framing';
import { size } from '../size';

const D = Math.PI / 180, V = THREE.Vector3, FLIP = new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.PI);
const clamp = THREE.MathUtils.clamp, ease = THREE.MathUtils.smoothstep;
const turned = (yaw: number) => new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw * D);
interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
/** 玻璃和車燈照這個順序推出來最順手；車殼轉幾度，那一片才會朝著玩家；拆下來放桌上第幾格 */
const PLUGS: Insert[] = ['front', 'head', 'left', 'cabin', 'rear', 'tail', 'right'], FACE: Record<Insert, number> = { front: -58, head: -62, left: -16, cabin: -30, rear: 58, tail: 62, right: 162 };
const CELL: Record<Insert, [number, number]> = { left: [-1, 0], front: [0, 0], right: [1, 0], head: [-1, 1], rear: [0, 1], tail: [1, 1], cabin: [0, 0.5] }, ASIDE: Record<Insert, [number, number]> = { left: [0, 0], right: [1, 0], front: [0, 1], rear: [1, 1], head: [0, 2], tail: [1, 2], cabin: [0.5, 0.5] }; // 橫的畫面：放在車子右邊
const PLUG_NAME: Record<Insert, string> = { front: '前擋玻璃', rear: '後擋玻璃', left: '左邊車窗', right: '右邊車窗', head: '頭燈', tail: '尾燈', cabin: '座艙' };
interface Touch { x: number; y: number; x0: number; y0: number; lift: number; far: number }
/** 每一步各自管：鏡頭看哪、下面放什麼、手指按下拖曳放開、每一格 */
interface Act {
  view(): Look; tray?(): TrayItem[]; hint?(): [HintKind, THREE.Vector3] | null;
  enter?(): void; down?(t: Touch): void; drag?(t: Touch, dx: number, dy: number, dt: number): void; up?(t: Touch): void; frame?(dt: number, t: Touch | null): void;
}

const have = (id: string, n: number) => { save.parts[id] = Math.max(0, (save.parts[id] ?? 0) + n); };

const PLAIN = { car: new THREE.MeshStandardMaterial({ color: 0xb9b7b2, roughness: 0.4, side: THREE.DoubleSide }), resin: new THREE.MeshStandardMaterial({ color: 0x8b8d8c, roughness: 0.65, side: THREE.DoubleSide }), carbon: new THREE.MeshStandardMaterial({ color: 0x26272a, roughness: 0.35, side: THREE.DoubleSide }) };
const plain: Skins = (k) => PLAIN[k];
type Why = 'arch' | 'side' | 'bent' | 'fluff';
/** 輪胎踩在桌墊上時，車的原點離桌墊多高 */
export function standOf(car: ModCar, m: ModSave) { const r = Math.max(...m.axles.map((a) => (a ? sizeOf(car, a).r : 0))); return r ? r - car.wheels.y : -car.low; }
/** 停在工作桌上等玩家決定改哪裡的樣子：車轉幾度、鏡頭看哪裡。roof 是車頂多高 */
export const HUB = { yaw: -36, look: (roof: number): Look => ({ at: new V(0, MAT_Y + 0.13 + roof * 0.5, 0), w: 2.2, h: 1.11 + roof, el: 24 }) };
export class Bench {
  m!: ModSave; view!: ModView; on = false;
  /** 鏡頭離焦點多遠，景深用 */
  dist = 5;
  private model!: CarModel;
  private dry: DryMark; private tray = buildTray(); private tools = buildTools(); private dust = new Dust(); private extra = new THREE.Group();
  private t: Touch | null = null; private quiet = 0; private hinted = false; private roof = 0.34; key = ''; private pose: { shell: Pose; chassis: Pose } = { shell: { p: new V(), q: new THREE.Quaternion() }, chassis: { p: new V(), q: new THREE.Quaternion() } };
  /** 鏡頭現在的位置。交件、開箱時接著用，畫面才不會跳 */ readonly shot = newShot(); private ray = new THREE.Raycaster(); private yaw = -36; private spinV = 0;
  private flying: { o: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; keep?: () => void }[] = [];
  private acts: Record<Step, Act>;

  constructor(private x: { stage: Stage; camera: THREE.PerspectiveCamera; sound: Sound; ring(x: number, y: number, r: number, hot?: boolean): void; photo(o: THREE.Object3D): string; painter: Painter; prep(): void; paint(): void; done(): void; saveFilm(): void; mark(): void; useCan(can: Can): boolean; todo(): Todo | null; /** 新手第一張：裝回去全部自動，工作桌只剩噴漆和交件 */ simple(): boolean }) {
    x.stage.scene.add(this.extra); this.extra.add(...Object.values(this.tools), this.dust.mesh); this.extra.visible = false; this.dust.floor = MAT_Y + 0.004;
    this.dry = new DryMark(x.sound); this.dry.root.classList.add('over'); document.getElementById('bench')!.append(this.dry.root); this.acts = this.build();
  }

  // ---------- 進出 ----------
  /** from：鏡頭從哪裡接過來；沒給就直接到位 */
  enter(id: string, model: CarModel, view: ModView, roof: number, from: Shot | null = null) {
    this.key = id; this.roof = roof; this.model = model; this.view = view; this.m = modOf(id, view.car); this.look(); this.on = true; this.t = null; this.shot.d = 0; if (from) Object.assign(this.shot, from, { at: from.at.clone() }); this.yaw = -36; this.spinV = 0;
    save.bench = id; this.x.stage.bench(true); this.extra.visible = true; view.where = 'bench'; this.script = []; this.spinTo = null; this.slide = -1; this.tweens = [];
    this.x.stage.scene.add(model.root); model.root.position.set(0, 0, 0); model.root.rotation.set(0, 0, 0);
    view.deck.load(this.m.field); this.check(); view.sync(this.m); this.tray.show(true); this.go(this.m.step); this.settle(1); this.shelve(1);
    for (const o of ['shell', 'chassis'] as const) { const g = view.car[o], q = this.pose[o]; g.position.copy(q.p); g.quaternion.copy(q.q); }
    if (this.x.simple() && this.m.goal === 'paint') { this.quickClose(0.8); this.caption(); }
  }
  leave() {
    if (!this.on) return;
    this.release(); this.keep(); this.on = false; commit(); this.stop(); this.clear(); this.tray.show(false); this.extra.visible = false; this.x.stage.bench(false); this.x.ring(0, 0, 0); this.script = []; this.spinTo = null; this.tweens = []; this.view.where = 'show';
    for (const f of this.flying) f.o.removeFromParent(); this.flying = [];
    for (const g of [this.view.car.shell, this.view.car.chassis]) { g.position.set(0, 0, 0); g.quaternion.identity(); }
    // 拆到一半離開：首頁看到的是拼好的樣子，進度照舊
    this.view.sync(this.m);
  }
  /** 存檔裡互相矛盾的狀態（舊版、手動改過）退回安全的一步，零件不會不見 */
  private check() {
    const m = this.m, wheels = !!(m.axles[0] && m.axles[1]), want: Partial<Record<Step, boolean>> = {
      pull: m.open, wheels: m.open && !m.axles[0] && !m.axles[1], fit: m.open && !!m.rims, shut: m.open && wheels && !m.pop.length, glass: m.open && wheels, refit: m.open && wheels, unscrew: !m.open && wheels, lift: !m.open && wheels, screw: !m.open && wheels, flick: !m.open && wheels, arch: !m.open && wheels,
      saw: !!m.wing && !m.open, smooth: !m.wing && !m.open, touch: !m.wing && !m.open, kits: wheels && !m.open, kitoff: wheels && !m.open && !!m.kit, clay: wheels && !m.open && !!m.kit, kiton: wheels && !m.open && !!m.kit, wing: !m.wing && !m.open, glue: !m.wing && !!m.pick, place: !m.wing && !!m.pick, tidy: !!m.wing && !m.open, hub: wheels && !m.open,
    };
    if (want[m.step]) return;
    m.step = m.open ? (wheels ? (m.pop.length ? 'refit' : 'shut') : m.rims ? 'fit' : m.axles[0] || m.axles[1] ? 'pull' : 'wheels') : !m.wing ? (m.pick ? 'glue' : 'smooth') : 'hub';
  }
  /** 看看補漆蓋住了多少 */
  private look() { const { deck } = this.view, f = this.x.painter.film; if (!f.ready) return; const d = f.peek(deck.uv, deck.n); for (let i = 0; i < deck.n; i++) deck.cover[i] = opacity(d[i * GATHER]); }
  /** 漆膜資料算好了：重新看看補漆 */
  filmReady() { this.look(); if (this.m.step === 'touch') this.go('touch'); }
  /** 車殼和底盤都停好了嗎：停好才能算噴漆資料 */
  get still() { const { shell, chassis } = this.view.car; return !this.m.open && shell.position.distanceTo(chassis.position) < 0.002 && shell.quaternion.angleTo(chassis.quaternion) < 0.004; }
  private go(s: Step) {
    this.clear(); this.tray.say(null); this.dry.root.hidden = s !== 'touch'; this.m.step = s; this.hinted = false; this.quiet = 0; this.tray.note(jobOf(s, this.m.goal === 'paint'), TIPS[s]); this.acts[s].enter?.(); this.view.sync(this.m); this.keep(); this.fresh(); this.caption();
  }
  /** 全部自動的時候，不要顯示要玩家動手的字 */
  private caption() { if (this.script.length && this.x.simple()) { this.tray.say(TEXT.bench.auto); this.tray.note(); } }
  /** 再示範一次手勢 */
  again() { this.hinted = false; this.quiet = 0.6; }
  private fresh() { this.tray.set(this.script.length ? [] : this.acts[this.m.step].tray?.() ?? []); }
  /** 存檔。每個步驟做完、每次放開手指都會存 */
  private keep() { this.m.field = this.view.deck.save(); commit(); }
  /** 收掉這一步臨時擺出來的東西 */
  private temp: THREE.Object3D[] = [];
  private put<T extends THREE.Object3D>(o: T, to: THREE.Object3D = this.extra) { o.traverse((c) => { c.castShadow = true; }); to.add(o); this.temp.push(o); return o; }
  private clear() { for (const o of this.temp) o.removeFromParent(); this.temp = []; for (const k in this.tools) this.tools[k as ToolName].visible = false; this.x.ring(0, 0, 0); this.x.sound.rub(0); }
  private stop() { this.x.sound.rub(0); }

  // ---------- 座標 ----------
  private px(p: THREE.Vector3) { const v = p.clone().project(this.x.camera); return new THREE.Vector2(((v.x + 1) / 2) * size.w, ((1 - v.y) / 2) * size.h); }
  /** 焦點處一個單位有幾 px */
  private get scale() { return size.h / 2 / Math.tan((this.x.camera.fov * D) / 2) / this.dist; }
  /** 螢幕點打到「通過 p、法線 n」的平面上哪裡；沒給 n 就用正對鏡頭的平面 */
  private onPlane(x: number, y: number, p: THREE.Vector3, n?: THREE.Vector3) {
    this.ray.setFromCamera(new THREE.Vector2((x / size.w) * 2 - 1, 1 - (y / size.h) * 2), this.x.camera);
    return this.ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n ?? this.x.camera.getWorldDirection(new V()).negate(), p), new V()) ?? p.clone();
  }
  private world(o: 'shell' | 'chassis', p: number[]) { return this.view.car[o].localToWorld(new V(...(p as [number, number, number]))); }
  private tip(t: Touch) { return new THREE.Vector2(t.x, t.y - t.lift); }
  /** 手指底下那點，換成車殼座標 */
  private onDeck(t: Touch) { const { deck } = this.view.car, tip = this.tip(t); return this.view.car.shell.worldToLocal(this.onPlane(tip.x, tip.y, this.world('shell', deck.mount), new V(0, 1, 0))); }
  private size(id: string) { return sizeOf(this.view.car, id); }
  /** 這台車多高（輪胎踩地算起） */
  private get tall() { return this.roof + 0.3; }

  // ---------- 擺放 ----------
  private place() {
    const m = this.m, s = m.step, { shell, chassis } = this.pose, stand = standOf(this.view.car, m), kit = s === 'kitoff' || s === 'clay' || s === 'kiton' ? m.kit!.slot : null;
    if (m.open) {
      if (s === 'glass' || s === 'refit') { shell.p.set(0, MAT_Y - this.view.car.sill, -0.16); shell.q.copy(turned(this.face)); chassis.p.set(0, MAT_Y + stand, -1.42); chassis.q.identity(); return; }
      chassis.p.set(0, MAT_Y + stand, 0.42); chassis.q.identity(); shell.p.set(0, MAT_Y - this.view.car.sill, -0.62); shell.q.identity(); return;
    }
    const flip = s === 'unscrew' || s === 'lift' || s === 'screw';
    if (flip) { shell.p.set(0, MAT_Y + this.roof + 0.006, 0); shell.q.copy(FLIP); }
    else { shell.p.set(0, MAT_Y + stand, 0); shell.q.copy(turned(s === 'hub' || s === 'kits' ? this.yaw : kit ? { front: -90, rear: 90, skirt: 0 }[kit] : s === 'flick' || s === 'arch' ? 0 : 90)); }
    chassis.p.copy(shell.p); chassis.q.copy(shell.q);
  }
  /** k = 1 直接到位 */
  private settle(k: number) {
    this.place();
    for (const o of ['shell', 'chassis'] as const) { const g = this.view.car[o], q = this.pose[o]; g.position.lerp(q.p, k); g.quaternion.slerp(q.q, k); }
    this.model.root.updateMatrixWorld(true);
  }
  private camera(dt: number) {
    const there = aim(this.x.camera, this.shot, this.acts[this.m.step].view(), this.tray.room(), 1 - Math.exp(-dt * 5.5)); this.dist = this.shot.d; return there;
  }
  resize() { this.shot.d = 0; }
  /** 零件自己飛走（收進零件盒、掉下去） */
  private fly(o: THREE.Object3D, by: THREE.Vector3) { this.x.stage.scene.attach(o); this.flying.push({ o, from: o.position.clone(), to: o.position.clone().add(by), t: 0 }); }

  // ---------- 玻璃、車燈 ----------
  private face = -30; private tweens: { o: THREE.Object3D; t: number; secs: number; from: Pose & { s: number }; to(): Pose & { s: number }; lift: number; then?(): void }[] = []; private carry: THREE.Object3D | null = null;
  private get plugs() { return PLUGS.filter((k) => this.view.car.inserts[k]); }
  private get model1() { return save.items[this.key].model; }
  /** 拆下來的零件平放在桌邊哪裡。改輪子的時候先收到後面去，不擋路 */
  private cell(id: Insert): Pose & { s: number } {
    const { inserts } = this.view.car, { at, out, size } = inserts[id]!, near = this.m.step === 'glass' || this.m.step === 'refit', [cx, cz] = inserts.cabin && id !== 'cabin' ? [CELL[id][0], 0.5] : CELL[id], s = id === 'cabin' ? 0.62 : 0.64;
    const long = Math.abs(out.z) > 0.6 || id === 'cabin' ? new V(1, 0, 0) : new V(0, 0, 1), L = long.addScaledVector(out, -long.dot(out)).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(L, out, new V().crossVectors(L, out)).transpose()); let low = 0;
    for (let i = 0; i < 8; i++) low = Math.min(low, new V((i & 1 ? 1 : -1) * size.x, (i & 2 ? 1 : -1) * size.y, (i & 4 ? 1 : -1) * size.z).multiplyScalar(s / 2).applyQuaternion(q).y);
    const [ax, az] = ASIDE[id], aside = near && this.sideways, c = new V(aside ? 1.36 + ax * 0.72 : cx * 0.74, MAT_Y + Math.min(0.12, -low) + 0.004, aside ? -0.42 + az * 0.44 : near ? 0.9 + cz * 0.32 : -1.42 - cz * 0.3); return { p: c.sub(at.clone().multiplyScalar(s).applyQuaternion(q)), q, s };
  }
  private get sideways() { const r = this.tray.room(); return r.w > r.h * 1.25; }
  private plugAt(id: Insert) { const { group, at } = this.view.car.inserts[id]!; return group.localToWorld(at.clone()); }
  private glide(o: THREE.Object3D, to: () => Pose & { s: number }, secs: number, lift: number, then?: () => void) { this.tweens = this.tweens.filter((t) => t.o !== o); this.tweens.push({ o, t: 0, secs, from: { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.x }, to, lift, then }); }
  /** 桌上的零件回到自己那一格 */
  private shelve(k: number) {
    for (const id of this.m.pop) { const g = this.view.car.inserts[id]?.group; if (!g || g === this.carry || this.tweens.some((t) => t.o === g)) continue; if (g.parent !== this.extra) this.extra.add(g); const c = this.cell(id); g.position.lerp(c.p, k); g.quaternion.slerp(c.q, k); g.scale.setScalar(g.scale.x + (c.s - g.scale.x) * k); }
  }
  private tweenFrame(dt: number) {
    const done: (() => void)[] = []; for (const w of this.tweens) { w.t = Math.min(1, w.t + dt / w.secs); const e = ease(w.t, 0, 1), to = w.to(); w.o.position.lerpVectors(w.from.p, to.p, e).y += Math.sin(e * Math.PI) * w.lift; w.o.quaternion.slerpQuaternions(w.from.q, to.q, e); w.o.scale.setScalar(w.from.s + (to.s - w.from.s) * e); if (w.t >= 1 && w.then) done.push(w.then); }
    this.tweens = this.tweens.filter((w) => w.t < 1); for (const f of done) f();
  }
  /** 推出來了：飛到桌邊放好。最後一片出來就去噴漆 */
  private popOut(id: Insert) {
    const m = this.m, { group } = this.view.car.inserts[id]!, { sound } = this.x; if (m.pop.includes(id)) return;
    m.pop.push(id); this.extra.attach(group); sound.pop(560, 1); sound.pop(1150, 0.5); navigator.vibrate?.(14); const left = this.plugs.filter((k) => !m.pop.includes(k)); if (left.length) this.face = FACE[left[0]];
    this.glide(group, () => this.cell(id), 0.5, 0.26, () => { sound.clunk(0.22); if (m.step !== 'glass' || this.plugs.some((k) => !m.pop.includes(k)) || this.tweens.length) return; if (!this.x.simple()) save.seen[`apart-${this.model1}`] = 1; this.toPaint(); }); this.hinted = false; this.quiet = 0; this.keep(); this.fresh();
  }
  private toPaint() { this.m.step = 'refit'; this.keep(); this.x.paint(); }
  /** 飛回自己的洞，喀一聲。漆還沒乾就碰，會留指紋 */
  private putBack(id: Insert) {
    const m = this.m, { shell } = this.view.car, { group } = this.view.car.inserts[id]!; if (!m.pop.includes(id)) return; if (this.x.painter.drips.left > 0.05 && !this.x.simple()) this.print(id); m.pop = m.pop.filter((k) => k !== id); const left = this.plugs.filter((k) => m.pop.includes(k)); this.face = FACE[id];
    this.glide(group, () => ({ p: shell.position, q: shell.quaternion, s: 1 }), 0.34, 0.16, () => { shell.add(group); group.position.set(0, 0, 0); group.quaternion.identity(); group.scale.setScalar(1); this.x.sound.pop(1500, 0.4); this.x.sound.clunk(0.4); if (left.length) this.face = FACE[left[0]]; if (m.step === 'refit' && !m.pop.length && !this.tweens.length && !this.script.length) this.go('shut'); }); this.hinted = false; this.quiet = 0; this.keep(); this.fresh();
  }
  /** 指紋：洞口旁邊的漆被按出一圈一圈的紋路 */
  private print(id: Insert) {
    const { at, out, size } = this.view.car.inserts[id]!, { film } = this.x.painter; if (!film.ready) return; const flat = Math.abs(out.y) > 0.85, from = at.clone().addScaledVector(out, 0.4).add(flat ? new V(size.x / 2 + 0.06, 0, 0) : new V(0, -size.y / 2 - 0.1, 0)), h = this.view.car.ray(from.toArray(), out.clone().negate().toArray()); if (!h) return;
    const u = new V(0, 1, 0).addScaledVector(out, -out.y); if (u.lengthSq() < 0.05) u.set(1, 0, 0); u.normalize(); const v = new V().crossVectors(out, u), c = new V(...h), S: THREE.Vector4[] = []; for (const r of [0.006, 0.018, 0.03, 0.042, 0.054]) { const n = Math.ceil(r * 900); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, p = c.clone().addScaledVector(u, Math.cos(a) * r * 1.25).addScaledVector(v, Math.sin(a) * r * 0.85); S.push(new THREE.Vector4(p.x, p.y, p.z, 0.0068)); } }
    film.rub(S, 0, 0.55); this.x.mark(); this.x.sound.slip();
  }
  /** 手指按到哪一片。先看真的碰到誰，小的車燈再放寬一點 */
  private pickPlug(t: Touch, ids: Insert[]): Insert | null {
    const { inserts } = this.view.car, list = ids.map((k) => inserts[k]!.group); this.ray.setFromCamera(new THREE.Vector2((t.x / size.w) * 2 - 1, 1 - (t.y / size.h) * 2), this.x.camera); const hit = this.ray.intersectObjects([...list, ...(this.m.step === 'glass' ? [this.model.body] : [])], true)[0]; for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) { const i = list.indexOf(o as THREE.Group); if (i >= 0) return ids[i]; }
    const p = new THREE.Vector2(t.x, t.y), eye = this.x.camera.position, far = (k: Insert) => { const { group, out } = inserts[k]!, c = this.plugAt(k); return this.m.step === 'glass' && out.clone().transformDirection(group.matrixWorld).dot(eye.clone().sub(c).normalize()) < 0.12 ? 1e9 : this.px(c).distanceTo(p); }, best = ids.map((k) => [k, far(k)] as const).sort((a, b) => a[1] - b[1])[0]; return best && best[1] < (this.m.step === 'glass' ? 46 : 84) ? best[0] : null;
  }

  // ---------- 快拆、快裝 ----------
  /** 照時間排好的動作，做的時候手指先不管。每一步照樣存檔，中途關掉也接得回來 */
  private script: [number, () => void][] = []; private clock = 0; private spinTo: number | null = null; private slide = -1;
  private play(list: [number, () => void][]) { this.release(); this.script = list; this.clock = 0; this.tray.hint(null); this.fresh(); }
  private scriptFrame(dt: number) {
    if (this.spinTo !== null) { const to = this.spinTo, s = this.m.screws; for (const i of [0, 1]) { const was = s[i]; s[i] += clamp(to - was, -dt / 0.42, dt / 0.42); this.view.setScrew(i, s[i]); if (Math.floor(was * 9) !== Math.floor(s[i] * 9)) this.x.sound.tick(0.3); } }
    if (!this.script.length) return; this.clock += dt; while (this.script.length && this.clock >= this.script[0][0]) { this.clock -= this.script[0][0]; const f = this.script.shift()![1]; f(); if (!this.script.length) this.fresh(); }
  }
  private quickOpen() {
    const m = this.m, L: [number, () => void][] = []; if (!m.open) { this.spinTo = 1; L.push([0.5, () => { this.spinTo = null; m.screws = [1, 1]; m.open = true; this.x.sound.clunk(0.8); this.x.sound.pop(500, 0.9); this.go(m.goal === 'paint' ? 'glass' : 'pull'); }]); }
    if (m.goal === 'paint') this.plugs.filter((k) => !m.pop.includes(k)).forEach((id, i) => L.push([i ? 0.16 : 0.22, () => this.popOut(id)])); this.play(L);
  }
  private quickClose(wait = 0) {
    const m = this.m, L: [number, () => void][] = this.plugs.filter((k) => m.pop.includes(k)).map((id) => [0.1, () => this.putBack(id)]); if (m.open) { if (L.length) L.push([0.38, () => this.go('shut')]); L.push([0.05, () => { this.slide = 0; }], [0.5, () => { if (m.open) this.closeUp(); }]); }
    L.push([0.08, () => { this.spinTo = 0; }], [0.42, () => { this.spinTo = null; m.screws = [0, 0]; this.closed(); }]); if (wait) L.unshift([wait, () => {}]); this.play(L);
  }
  /** 車殼蓋回底盤上 */
  private closeUp() { this.slide = -1; this.m.open = false; this.m.screws = [0.999, 0.999]; this.x.sound.clunk(); this.t = null; this.tray.dim(false); this.go('screw'); }
  /** 兩顆螺絲都鎖好了：動過輪子就試轉，不然回工作桌 */
  private closed() { const m = this.m, test = m.test || m.goal !== 'paint'; if (!this.x.simple()) save.seen[`close-${this.model1}`] = 1; m.goal = ''; this.x.prep(); this.go(test ? 'flick' : 'hub'); }
  /** 要噴漆：先翻過來拆底盤，再把玻璃推出來 */
  apart() { this.m.goal = 'paint'; this.go('unscrew'); }

  // ---------- 主迴圈 ----------
  ready = false;
  frame(dt: number) {
    this.flush(dt); this.settle(1 - Math.exp(-dt * 9)); this.scriptFrame(dt); if (!this.on) return; this.tweenFrame(dt); if (!this.on) return; this.shelve(1 - Math.exp(-dt * 9)); this.ready = this.camera(dt);
    const lamps = this.view.car.lamps, up = this.m.lamps ? this.view.car.lampUp : 0; if (lamps) lamps.rotation.z += (up - lamps.rotation.z) * (1 - Math.exp(-dt * 12));
    this.acts[this.m.step].frame?.(dt, this.t);
    for (const f of this.flying) { f.t = Math.min(1, f.t + dt / 0.5); f.o.position.lerpVectors(f.from, f.to, f.t * f.t).y += Math.sin(f.t * Math.PI) * 0.25; f.o.rotation.x += dt * 2; if (f.t >= 1) f.o.removeFromParent(); }
    this.flying = this.flying.filter((f) => f.t < 1);
    this.view.deck.bloom = glow.uBloom.value = Math.min(1, this.view.deck.bloom + dt / 1.6); this.rubSoon(); this.view.deck.update(); this.dust.update(dt);
    // 沒人動手時示範手勢，碰到就收起來
    this.quiet = this.t ? 0 : this.quiet + dt;
    if (!this.t && this.ready && !this.hinted && !this.script.length && !this.tweens.length && this.quiet > (this.m.step === 'hub' ? 1e9 : 0.7)) { this.hinted = true; const h = this.acts[this.m.step].hint?.(); if (h) { const p = this.px(h[1]); this.tray.hint(h[0], p.x, p.y); } }
    if (this.quiet > 6) { this.hinted = false; this.quiet = 1; }
    if (this.t || this.quiet < 1.5 || this.flying.length || this.tweens.length || this.script.length || this.m.step === 'hub' || this.m.step === 'flick') this.x.stage.refreshShadow();
  }

  /** 砂紙也會磨掉噴上去的漆。漆膜還在準備時先記著 */
  private rubs: THREE.Vector4[] = [];
  private rubSoon() { if (!this.rubs.length || !this.x.painter.film.ready) return; const part = this.rubs.splice(0, 24); this.x.painter.film.rub(part, 0.5); }

  // ---------- 手指 ----------
  down(x: number, y: number, touch: boolean) { if (this.script.length) return; this.pend = { x: 0, y: 0, on: false }; this.t = { x, y, x0: x, y0: y, lift: touch ? tuning.touchLift : 0, far: 0 }; this.tray.hint(null); this.tray.dim(this.m.step !== 'hub'); this.acts[this.m.step].down?.(this.t); }
  /** 拖曳先攢著，每一格處理一次：速度用畫面時間算，不受事件頻率影響 */
  private pend = { x: 0, y: 0, on: false };
  drag(dx: number, dy: number, x: number, y: number) { const t = this.t; if (!t) return; t.x = x; t.y = y; t.far = Math.max(t.far, Math.hypot(x - t.x0, y - t.y0)); this.pend.x += dx; this.pend.y += dy; this.pend.on = true; }
  private flush(dt: number) { const p = this.pend; if (!p.on) return; const { x, y } = p; p.x = p.y = 0; p.on = false; if (this.t) this.acts[this.m.step].drag?.(this.t, x, y, Math.max(dt, 1 / 120)); }
  release() { this.flush(1 / 60); const t = this.t; if (!t) return; this.acts[this.m.step].up?.(t); this.t = null; this.tray.dim(false); this.x.sound.rub(0); this.keep(); }
  private get ref() { return Math.min(size.w, 560); }

  // ---------- 每一步 ----------
  private build(): Record<Step, Act> {
    const { sound } = this.x, at = (x: number, y: number, z: number) => new V(x, MAT_Y + y, z);
    const m = () => this.m, car = () => this.view.car, tool = (n: ToolName) => this.tools[n];
    const T = () => this.tall - 0.64, near3 = () => car().wheels.z + 0.014;
    const names = (k: Record<string, unknown>) => Object.keys(k).filter((id) => (save.parts[id] ?? 0) > 0);
    const deckAt = (x: number, z = 0) => this.world('shell', car().deck.at(x, z));

    // ----- 螺絲：dir = 1 鬆開、-1 鎖緊 -----
    const turning = (step: 'unscrew' | 'screw'): Act => {
      let seat: THREE.Vector2 | null = null, last: number | null = null, sx = 0, sy = 0, tick = 0, spin = 0, jumped = false, miss = 0, still = 0;
      const out = step === 'unscrew', cur = () => m().screws.findIndex((s) => (out ? s < 1 : s > 0)), head = (i: number) => this.world('chassis', [car().screws[i][0], this.view.screws[i].position.y - 0.007, car().screws[i][2]]);
      const reset = () => { seat = null; last = null; jumped = false; miss = 0; still = 0; };
      /** 起子轉了 turn 弧度，順時針是正的 */
      const twist = (turn: number) => {
        const i = cur(), was = m().screws[i], s = clamp(was - turn / (2 * Math.PI * tuning.screwTurns), 0, 1); m().screws[i] = s; spin -= turn;
        if (Math.floor((tick += Math.abs(s - was) * tuning.screwTurns * 8)) >= 1) { tick = 0; sound.tick(0.2 + 0.4 * (out ? s : 1 - s)); }
        this.view.setScrew(i, Math.min(s, out ? 1 : 0.999));
        if (s !== (out ? 1 : 0)) return;
        reset(); jumped = true; if (out) sound.pop(900, 0.8); else sound.clunk();
        if (cur() < 0) { if (out) this.go('lift'); else this.closed(); } else { this.keep(); this.hinted = false; }
      };
      const trySeat = (t: Touch) => {
        const i = cur(); if (i < 0 || seat || jumped) return;
        if (this.tip(t).distanceTo(this.px(head(i))) < tuning.screwSnap) { seat = new THREE.Vector2(t.x, t.y); last = null; sx = t.x; sy = t.y; sound.pop(1500, 0.5); }
      };
      const loose: THREE.Object3D[] = [];
      return {
        view: () => { const i = Math.max(0, cur()); return { at: at(car().screws[i][0] * 0.72, 0.5 + T(), 0), w: 1.15, h: 1.05, el: 58 }; },
        hint: () => { const i = cur(); return i < 0 ? null : [out ? 'ccw' : 'cw', head(i)]; },
        enter: () => {
          this.tray.say(out ? '起子對準螺絲，逆時針轉開' : '順時針鎖回去'); reset(); loose.length = 0;
          if (!out) m().screws.forEach((s, i) => { if (s >= 1) m().screws[i] = 0.999; });
          else for (const i of [0, 1]) { const s = this.put(screw()); s.position.set(car().screws[i][0] * 0.6 + 0.1, MAT_Y + 0.02, 0.62 + T() * 0.4); s.rotation.set(1.45, 0, i + 0.4); loose.push(s); }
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
          const d = Math.hypot(t.x - sx, t.y - sy); if (d < 6) return; still = 0;
          const a = Math.atan2(t.y - sy, t.x - sx); sx = t.x; sy = t.y;
          let turn = last === null ? 0 : ((((a - last) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; last = a; if (Math.abs(turn) > 1.5) turn = 0; twist(turn);
        },
        up: reset,
        tray: () => {
          const id = this.model1, L: TrayItem[] = []; if (save.seen[`${out ? 'apart' : 'close'}-${id}`]) L.push({ text: out ? '快拆' : '快裝', kind: 'line', run: () => (out ? this.quickOpen() : this.quickClose()) });
          if (out && !m().screws.some((s) => s > 0)) L.push({ text: '先不拆', kind: 'line', run: () => { m().goal = ''; this.go('hub'); } }); return L;
        },
        frame: (dt, t) => {
          loose.forEach((s, i) => { s.visible = m().screws[i] >= 1; });
          if (t && seat && !this.script.length && (still += dt) > tuning.holdTurn) twist(2 * Math.PI * tuning.holdSpeed * dt * (out ? -1 : 1) * Math.min(1, (still - tuning.holdTurn) * 3)); // 不想畫圈：對準了按著不放，起子自己轉
          if (this.m.step !== step) return;
          const g = tool('driver'), i = cur(); g.visible = !!t && i >= 0; if (!t || i < 0) return;
          const h = head(i), tip = this.tip(t); g.position.copy(seat ? h : this.onPlane(tip.x, tip.y, h, new V(0, 1, 0))); g.rotation.set(seat ? 0 : 0.22, spin, seat ? 0 : -0.12, 'XZY');
        },
      };
    };

    // ----- 往上拉開：拉一點會黏住，過頭就「啵」一聲 -----
    const pullUp = (t: Touch, share: number) => { const u = clamp((t.y0 - t.y) / (size.h * share), 0, 1); return { u, lift: u < 0.7 ? u * 0.05 : 0.035 + (u - 0.7) * 0.9 }; };
    const chassisView = (): Look => ({ at: at(0, 0.1, 0.5), w: 2.25, h: 1.35, el: 52 });

    // ----- 玻璃、車燈 -----
    let grabbed: Insert | null = null, holding: Insert | null = null, told = -1; const nextOut = () => this.plugs.find((k) => !m().pop.includes(k)), nextBack = () => this.plugs.find((k) => m().pop.includes(k)), glassView = (): Look => (this.sideways ? { at: at(0.74, 0.12 + T() * 0.3, -0.14), w: 3.5, h: 1.62 + T() * 0.7, el: 43 } : { at: at(0, 0.1 + T() * 0.3, 0.16), w: 2.24, h: 1.86 + T() * 0.7, el: 43 });

    // ----- 裝輪軸 -----
    let loose: (THREE.Group | null)[] = [null, null], held = -1;
    const slot = (i: number) => this.world('chassis', [i ? car().wheels.xr : car().wheels.xf, car().wheels.y, 0]), rest = (i: number) => at(i ? car().wheels.xr : car().wheels.xf, this.size(m().rims!).r, 1.18);
    const swap: TrayItem = { text: '換一組', kind: 'line', run: () => { const s = m(), id = s.rims ?? s.axles[0]!; if (id !== 'stock') have(id, 1); s.rims = null; s.axles = [null, null]; sound.pop(); this.go('wheels'); } };
    const washers = (): TrayItem => ({ text: '墊片', kind: 'line', on: m().washers, run: () => { m().washers = !m().washers; m().test = true; sound.pop(1800, 0.5); this.go(m().step); } });
    // ----- 撥輪子 -----
    const w = [0, 0], a = [0, 0], went = [0, 0], good = [false, false], bad: (Why | null)[] = [null, null]; let which = -1, rubT = 0;
    const flicked = (): (Why | null)[] => m().axles.map((_, i) => (i && m().fault) || rubs(car(), m(), i as 0 | 1));
    const WHY: Record<Why, string> = { arch: '輪胎太大，刮到輪拱。磨開它，或換小一點的', side: '輪距太窄，內側刮到底盤。拆開加墊片', bent: '輪子左右晃，軸彎了。拆開換一組', fluff: '轉兩下就停，軸上好像卡了東西。拆開看看' };
    const marks: THREE.Object3D[] = [];
    const reopen: TrayItem = { text: '拆開', kind: 'line', run: () => { m().goal = ''; this.go('unscrew'); } };
    /** 底盤都拆開了，要噴漆就接著推玻璃，不用再拆一次 */
    const paintNow = (): TrayItem => ({ text: '接著噴漆', kind: 'line', next: this.x.todo()?.left?.some((k) => k === 'paint' || k === 'coat' || k === 'rough'), run: () => { m().goal = 'paint'; sound.pop(); this.go('glass'); } }), lid = (): Step => (m().pop.length ? 'refit' : 'shut');

    // ----- 砂紙、補土 -----
    let using: 'sand' | 'putty' = 'sand', near = new V(), stroke = 0, state: 'bump' | 'pit' | 'flat' = 'bump';
    const toolItem = (id: 'sand' | 'putty', text: string): TrayItem => ({ text, kind: 'line', on: using === id, run: () => { using = id; sound.pop(1200, 0.4); tellSmooth(); } });
    /** 看看現在最該做什麼，工具也幫忙換好 */
    const checkSmooth = () => { const { deck } = this.view, was = state; state = deck.worst(1) ? 'bump' : deck.worst(-1) ? 'pit' : 'flat'; if (state !== was || state === 'flat') { using = state === 'pit' ? 'putty' : 'sand'; if (state === 'flat' && was !== 'flat') sound.ding([2, 4]); } tellSmooth(); };
    const tellSmooth = () => { this.tray.say(state === 'flat' ? '平了' : using === 'putty' ? '按住，用補土把凹洞填滿' : state === 'pit' ? '凹洞磨不掉，換補土填' : '用砂紙把凸起來的地方磨平'); this.fresh(); };
    /** 圈出還沒弄好的地方 */
    const mark = (w: { x: number; z: number } | null, t: Touch | null) => { if (t || !w || Math.floor(this.quiet * 2.5) % 2) { this.x.ring(0, 0, 0); return; } const p = this.px(deckAt(w.x, w.z)); this.x.ring(p.x, p.y, 26, true); };
    const rubbing: Pick<Act, 'down' | 'drag' | 'frame'> = {
      down: (t) => { near = this.onDeck(t); stroke = 0; if (using === 'putty') sound.pop(320, 0.5); },
      drag: (t, _dx, _dy, dt) => {
        const p = this.onDeck(t), len = Math.hypot(p.x - near.x, p.z - near.z), n = Math.min(12, Math.ceil(len / 0.02)) || 1, { deck } = this.view; let took = 0;
        for (let i = 1; i <= n; i++) {
          const x = near.x + ((p.x - near.x) * i) / n, z = near.z + ((p.z - near.z) * i) / n;
          if (using === 'sand') { const [bx, by, bz] = car().deck.at(x, z); this.rubs.push(new THREE.Vector4(bx, by, bz, tuning.sandSize)); }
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
    const deckView = (width: number, el: number, up = 0.02): Look => ({ at: this.poseAt(car().deck.mount, up), w: width, h: 0.56, el });

    // ----- 膠、壓尾翼 -----
    let ghost: THREE.Group | null = null, blobs: THREE.Mesh[] = [], hang = { x: 0, z: 0 }, grab = new V(), press = 0, still = new THREE.Vector2();
    const foot = (i: number) => (i ? -FOOT_Z : FOOT_Z), shine = seeThrough(new THREE.MeshPhysicalMaterial({ color: 0xdfe6ea, roughness: 0.05, transparent: true, opacity: 0.62, clearcoat: 1 }));
    const showGlue = () => blobs.forEach((b, i) => { const g = m().glue[i], { hx, hz } = WINGS[m().pick!], k = Math.sqrt(g / tuning.glueMax); b.visible = g > 0.02; b.scale.set((hx + 0.009) * k, 0.011 * Math.cbrt(g), (hz + 0.009) * k); }); // 剛好填滿框 = 再多就會溢出來
    const addGlue = () => { blobs = [0, 1].map((i) => { const b = this.put(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), shine), car().shell); b.castShadow = false; b.position.set(...car().deck.at(car().deck.mount[0], foot(i))); return b; }); showGlue(); };
    /** 腳座該黏在哪：四個角的框 */
    const marksOnDeck = (id: string) => { const { hx, hz } = WINGS[id]; for (const i of [0, 1]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [lx, lz] of [[0.012, 0.0025], [0.0025, 0.012]]) { const x = car().deck.mount[0] + sx * (hx + 0.009) - (lx > lz ? (sx * lx) / 2 : 0), z = foot(i) + sz * (hz + 0.009) - (lz > lx ? (sz * lz) / 2 : 0), o = this.put(new THREE.Mesh(new THREE.BoxGeometry(lx, 0.0015, lz), new THREE.MeshBasicMaterial({ color: 0x9a2410 })), car().shell); o.castShadow = false; o.position.set(...car().deck.at(x, z)); o.position.y += 0.0012; } };
    const lineUp = () => { const p = car().deck.at(car().deck.mount[0] + hang.x, 0), far = Math.hypot(hang.x, hang.z); ghost!.position.set(p[0], p[1] + 0.004 + 0.17 * ease(far, 0.03, 0.13), hang.z); };

    // ----- 補漆 -----
    let shades: Can[] = []; const raw = () => { const it = save.items[this.key]; return isBare(it) && !it.painted; }; // 還沒上漆的素車，磨出來一樣是金屬，不用補
    /** 第一杯照切口旁邊的車漆現調：顏色、金屬感、亮度、金油都一樣。後面是倉庫裡最像的幾罐 */
    const matching = () => {
      const { deck } = this.view, f = this.x.painter.film, d = f.ready ? f.peek(deck.uv, deck.n) : null, { uLo, uHi, uSplit, uBaseFin, uBaseRaw } = f.base, sum = [0, 0, 0, 0, 0, 0, 0], F = car().deck.mount; let all = 0;
      if (d) for (let i = 0; i < deck.n; i++) {
        if (deck.bare[i] > 0.1 || deck.putty[i] > 0.05) continue; const g = i * GATHER, k = opacity(d[g]), [x, y, z] = deck.spot(i), b = y > uSplit.value ? uHi.value : uLo.value, clear = d[g + 10], sealed = ease(clear, 0.02, 0.3);
        const w = (0.002 + Math.exp(-((Math.abs(z) - FOOT_Z) ** 2 + (x - F[0]) ** 2) / 0.0128)) * (uBaseRaw.value > 0.5 ? k : 1); all += w; // 離腳座越近越算數
        const mix = [b.x, b.y, b.z, b.w, uBaseFin.value.x + (d[g + 9] - uBaseFin.value.x) * sealed, Math.max(uBaseFin.value.y, clear), 0], coat = [d[g + 4], d[g + 5], d[g + 6], d[g + 7], d[g + 9], clear, d[g + 11]];
        for (let q = 0; q < 7; q++) sum[q] += w * (mix[q] + (coat[q] - mix[q]) * k);
      }
      const c = all > 0.5 ? sum.map((v) => v / all) : [uHi.value.x, uHi.value.y, uHi.value.z, uHi.value.w, uBaseFin.value.x, uBaseFin.value.y, 0]; mixPaint(c[0], c[1], c[2], c[3], c[4], c[5], c[6] > 0.5); this.x.painter.can = MIX;
      return [MIX, ...CANS.filter((q) => (save.cans[q.id] ?? 0) > 0 && (q.kind === 'solid' || q.kind === 'primer')).map((q) => ({ q, d: nearestCan(c[0], c[1], c[2], [q.id]).off })).sort((p, q) => p.d - q.d).slice(0, 3).map((q) => q.q)];
    };
    const tellTouch = () => { const left = this.view.deck.flaws().bare; this.tray.say(left > 0.004 ? '來回噴，把磨出來的地方蓋掉' : '看不出來了'); this.fresh(); };

    // ----- 套件 -----
    let clays: THREE.Mesh[] = [], hold = 0, push = 0, fresh: THREE.Group | null = null;
    /** 三個黏土點：保桿沿著左右、側裙沿著前後 */
    const kitAt = (i: number) => { const q = m().kit!.slot, c = car(), y = c.sill + 0.045, k = (Math.min(2, i) - 1) * 0.24, p = q === 'skirt' ? c.ray([k * 1.2, y, 0.8], [0, 0, -1]) : c.ray([q === 'front' ? 1.6 : -1.6, y + 0.03, k], [q === 'front' ? -1 : 1, 0, 0]); return this.world('shell', p ?? [q === 'front' ? 0.95 : q === 'rear' ? -0.95 : k, y, q === 'skirt' ? c.wheels.z : k]); };
    const kitView = (): Look => { const q = m().kit!.slot; return { at: at(0, 0.12, q === 'skirt' ? 0.4 : 0.9), w: q === 'skirt' ? 1.7 : 1.15, h: 0.75, el: 14 }; };

    // ----- 線鋸 -----
    let wob = 0, side = 0, ref = 0, dir = 0;
    const cutX = (c: number) => { const { hx } = WINGS[m().wing!]; return car().deck.mount[0] + m().pos[0] - hx - 0.006 + c * (hx * 2 + 0.012); }, lineY = () => car().deck.at(cutX(0), FOOT_Z)[1] + tuning.sawStub;

    return {
      hub: {
        view: () => HUB.look(this.roof),
        enter: () => { this.spinV = 0; this.x.prep(); const w = this.x.todo(); this.tray.say(w ? w.text : '想改哪裡，就點哪裡'); this.tray.note(w ? w.title : '', w ? (this.x.simple() && w.go.includes('噴漆') ? TEXT.bench.again : w.tip) : '改好按「完成」看分數'); },
        tray: () => {
          if (this.x.simple()) return [{ text: '噴漆', kind: 'line', next: !this.x.todo()?.go.includes('交件'), run: () => { this.apart(); this.quickOpen(); this.caption(); } }, { text: '交件', kind: 'accent', next: this.x.todo()?.go.includes('交件'), run: () => { this.keep(); this.x.done(); } }];
          const it = save.items[this.key], out: TrayItem[] = [{ text: '輪框', kind: 'line', run: () => { m().goal = ''; this.go('unscrew'); } }, { text: '撥輪子', kind: 'line', run: () => this.go('flick') }];
          out.push(m().wing ? { text: '鋸尾翼', kind: 'line', run: () => { m().cut = 0; m().off = 0; this.go('saw'); } } : { text: '裝尾翼', kind: 'line', run: () => this.go('wing') });
          out.push({ text: '套件', kind: 'line', run: () => this.go('kits') }, { text: '水貼', kind: 'line', run: () => { this.keep(); this.x.paint(); } }, { text: '噴漆', kind: 'line', run: () => this.apart() }, { text: it.order ? '交件' : '完成', kind: 'accent', run: () => { this.keep(); this.x.done(); } });
          const w = this.x.todo(); for (const b of out) if (w?.go.includes(b.text)) b.next = true; return out;
        },
        down: () => { this.spinV = 0; },
        drag: (_, dx, _dy, dt) => { const d = (dx / this.ref) * tuning.yawPerScreen; this.yaw += d; this.spinV += (d / dt - this.spinV) * 0.4; },
        up: (t) => {
          if (t.far > 9) return;
          this.spinV = 0; // 點跳燈：掀開、收起來
          const lamp = car().lamps; if (lamp && [-1, 1].some((s) => this.px(this.world('shell', [lamp.position.x + 0.06, lamp.position.y, s * 0.227])).distanceTo(new THREE.Vector2(t.x, t.y)) < 46)) { m().lamps = !m().lamps; sound.clunk(0.5); }
        },
        frame: (dt, t) => { if (!t) { this.yaw += clamp(this.spinV, -500, 500) * dt; this.spinV *= Math.exp(-dt * 5); } },
      },
      unscrew: turning('unscrew'), screw: turning('screw'),
      lift: {
        view: () => ({ at: at(0, 0.42 + T() * 0.7, 0), w: 2.3, h: 1.5 + T(), el: 36 }), hint: () => ['up', at(0, 0.55 + T(), 0.1)], enter: () => this.tray.say('往上拉，拆開底盤'),
        drag: (t) => { if (pullUp(t, 0.2).u < 1) return; m().open = true; sound.clunk(0.8); sound.pop(500, 0.9); this.go(m().goal === 'paint' ? 'glass' : 'pull'); this.t = null; this.tray.dim(false); },
        frame: (_, t) => { if (t) { const { u, lift } = pullUp(t, 0.2); car().chassis.position.y = this.pose.chassis.p.y + lift; car().chassis.rotation.z = u * 0.05; } },
      },
      pull: {
        view: chassisView, hint: () => ['up', m().fault === 'fluff' ? slot(1) : slot(m().axles[0] ? 0 : 1)],
        enter: () => this.tray.say(m().fault === 'fluff' ? '後軸卡了毛屑，捏住往上拉出來' : '把舊輪子往上拔'),
        tray: () => (m().axles[0] && m().axles[1] ? [{ text: '蓋回去', kind: 'line', run: () => this.go(lid()) }, washers(), paintNow()] : []),
        down: (t) => { if (m().fault === 'fluff' && this.px(this.view.fluff.getWorldPosition(new V())).distanceTo(this.tip(t).setY(t.y)) < 74) { held = -2; return; } held = [0, 1].filter((i) => m().axles[i] && this.px(slot(i)).distanceTo(new THREE.Vector2(t.x, t.y)) < size.w * 0.32).sort((p, q) => this.px(slot(p)).distanceTo(new THREE.Vector2(t.x, t.y)) - this.px(slot(q)).distanceTo(new THREE.Vector2(t.x, t.y)))[0] ?? -1; },
        drag: (t) => {
          if (held === -2) { const { u, lift } = pullUp(t, 0.12); this.view.fluff.position.y = car().wheels.y + lift * 1.5; if (u < 1) return; const f = this.view.fluff.clone(); this.view.fluff.parent!.add(f); this.fly(f, new V(0.4, 0.3, 1.6)); m().fault = null; m().test = true; held = -1; sound.pop(900, 0.8); sound.ding([2]); this.view.fluff.position.y = car().wheels.y; this.tray.say('毛屑拿掉了，蓋回去'); this.view.sync(m()); this.keep(); return; }
          if (held < 0) return;
          const { u, lift } = pullUp(t, 0.16), g = this.view.axles[held]!; g.position.y = car().wheels.y + lift; g.rotation.x = u * 0.06 * Math.sin(t.y);
          if (u < 1) return;
          const id = m().axles[held]!; this.fly(g, new V(0, -0.3, 2.4)); this.view.axles[held] = null; m().axles[held] = null; m().test = true; held = -1; sound.pop(600, 0.9); sound.clunk(0.4);
          if (!m().axles[0] && !m().axles[1]) { if (id !== 'stock') have(id, 1); this.go('wheels'); } else { this.view.sync(m()); this.keep(); this.hinted = false; }
        },
        up: () => { held = -1; this.view.sync(m()); },
      },
      wheels: {
        view: chassisView,
        enter: () => this.tray.say('挑一組輪框'),
        tray: () => {
          const card = (id: string): TrayItem => { const k = this.size(id), bad = fitText(car(), m(), id); return { text: PART_NAMES[id], sub: `${mm(k.r * 2).toFixed(1)}mm・${bad}`, warn: bad !== '剛好', kind: 'part', img: this.thumb(id), count: id === 'stock' ? undefined : save.parts[id], run: () => { if (id !== 'stock') have(id, -1); m().rims = id; m().arch = m().arch || 0; if (m().fault === 'bent') m().fault = null; sound.clunk(0.5); this.go('fit'); } }; };
          const it = save.items[this.key], old: TrayItem[] = it.order ? [{ text: it.keepOld ? '舊輪框：我留著' : '舊輪框：還客人', kind: 'line', run: () => { it.keepOld = !it.keepOld; sound.pop(); this.fresh(); } }] : [];
          return [card('stock'), ...names(WHEELS).map(card), ...old];
        },
      },
      fit: {
        view: () => ({ at: at(0, 0.05, 0.78), w: 2.25, h: 1.95, el: 56 }), hint: () => { const i = m().axles[0] ? 1 : 0; return ['up', rest(i)]; },
        enter: () => { this.tray.say('拖到軸座上，喀一聲就好'); held = -1; loose = [0, 1].map((i) => { if (m().axles[i]) return null; const g = this.put(axle(car(), m().rims!, m().washers)); g.position.copy(rest(i)); return g; }); },
        tray: () => [swap, washers()],
        down: (t) => { const p = new THREE.Vector2(t.x, t.y), d = (i: number) => (loose[i] ? this.px(loose[i]!.position).distanceTo(p) : 1e9); held = d(0) < d(1) ? 0 : 1; if (d(held) > size.w * 0.3) held = -1; else { const g = loose[held]!; grab = g.position.clone().sub(this.onPlane(t.x, t.y, g.position)); sound.pop(1100, 0.3); } },
        drag: (t) => {
          if (held < 0) return;
          const g = loose[held]!, s = slot(held), y = Math.max(0, 0.32 - g.position.distanceTo(s)); g.position.copy(this.onPlane(t.x, t.y, rest(held)).add(grab)); g.position.y = Math.max(MAT_Y + this.size(m().rims!).r, g.position.y) + y * 0.2;
          if (this.px(g.position).distanceTo(this.px(s)) > 34) return;
          m().axles[held] = m().rims; g.removeFromParent(); loose[held] = null; held = -1; sound.clunk(); this.view.sync(m());
          if (m().axles[0] && m().axles[1]) { m().rims = null; this.go(lid()); } else { this.keep(); this.hinted = false; }
        },
        up: () => { held = -1; },
        frame: (dt) => loose.forEach((g, i) => { if (g && i !== held) g.position.lerp(rest(i), 1 - Math.exp(-dt * 10)); }),
      },
      shut: {
        view: () => ({ at: at(0, 0.2, -0.05), w: 2.3, h: 2.05, el: 46 }), hint: () => ['down', at(0, 0.45, -0.6)], enter: () => { this.slide = -1; this.tray.say('車殼往下蓋回去'); }, tray: () => [...(save.seen[`close-${this.model1}`] ? [{ text: '快裝', kind: 'line', run: () => this.quickClose() } as TrayItem] : []), ...(m().goal === 'paint' ? [] : [swap]), washers(), ...(m().goal === 'paint' ? [] : [paintNow()])],
        frame: (dt, t) => {
          const auto = this.slide >= 0; if (auto) this.slide += dt / 0.5; else if (!t) return;
          const from = this.pose.shell.p, to = this.pose.chassis.p, span = this.px(to).y - this.px(from).y, u = auto ? clamp(this.slide, 0, 1) : clamp((t!.y - t!.y0) / Math.max(60, span * 0.9), 0, 1);
          car().shell.position.lerpVectors(from, to, ease(u, 0, 0.8)).y += Math.sin(ease(u, 0, 1) * Math.PI) * 0.42; car().shell.quaternion.identity();
          if (u < 1) return;
          this.closeUp();
        },
      },
      glass: {
        view: glassView, hint: () => { const id = nextOut(); return id ? ['hold', this.plugAt(id)] : null; },
        enter: () => { const id = nextOut(); grabbed = null; if (id) this.face = FACE[id]; this.tray.say(m().open && !id ? '都拆好了' : `按住${PLUG_NAME[id ?? 'front']}，從裡面推出來`, m().pop.length / this.plugs.length); },
        tray: () => { const id = nextOut(), L: TrayItem[] = []; if (id && save.seen[`apart-${this.model1}`]) L.push({ text: '快拆', kind: 'line', run: () => this.quickOpen() }); L.push({ text: m().pop.length ? '先裝回去' : '蓋回去', kind: 'line', run: () => { if (!m().pop.length) m().goal = ''; this.go(lid()); } }); if (!id) L.push({ text: '去噴漆', kind: 'accent', run: () => this.toPaint() }); return L; },
        down: (t) => { grabbed = this.pickPlug(t, this.plugs.filter((k) => !m().pop.includes(k))); push = 0; if (grabbed) sound.pop(230, 0.45); },
        drag: (_, dx) => { if (!grabbed) this.face += (dx / this.ref) * tuning.yawPerScreen; },
        up: () => { if (grabbed) this.view.car.inserts[grabbed]!.group.position.set(0, 0, 0); grabbed = null; },
        frame: (dt, t) => {
          if (!t || !grabbed) return; const { group, out } = car().inserts[grabbed]!, was = push; push += dt / tuning.pushSeconds; // 先鼓起來一點，卡住，最後才整片跳出來
          const far = push < 0.3 ? push * 0.03 : push < 0.8 ? 0.009 + (push - 0.3) * 0.004 : 0.011 + (push - 0.8) * 0.12; group.position.copy(out).multiplyScalar(far + (push > 0.3 && push < 0.8 ? Math.sin(push * 90) * 0.0008 : 0)); if (was < 0.8 && push >= 0.8) sound.tick(0.5);
          if (push < 1) return; const id = grabbed; grabbed = null; this.popOut(id); const next = nextOut(); this.tray.say(next ? `按住${PLUG_NAME[next]}，推出來` : '只剩空車殼了，去噴漆', m().pop.length / this.plugs.length);
        },
      },
      refit: {
        view: glassView, hint: () => { const id = nextBack(); return id && this.x.painter.drips.left <= 0 ? ['tap', this.plugAt(id)] : null; },
        enter: () => { const id = nextBack(); this.carry = null; if (!id) { this.go('shut'); return; } this.face = FACE[id]; told = -1; },
        tray: () => { const wet = Math.ceil(this.x.painter.drips.left), L: TrayItem[] = []; if (save.seen[`close-${this.model1}`]) L.push({ text: wet > 0 ? `快裝（${wet}）` : '快裝', kind: 'line', off: wet > 0, run: () => this.quickClose() }); L.push({ text: '再噴一點', kind: 'line', run: () => { m().goal = 'paint'; if (nextOut()) this.go('glass'); else this.toPaint(); } }); return L; },
        down: (t) => { const id = this.pickPlug(t, this.plugs.filter((k) => m().pop.includes(k))); holding = id; this.carry = id ? car().inserts[id]!.group : null; if (id) sound.pop(1100, 0.3); },
        drag: (t, dx) => {
          if (!holding) { this.face += (dx / this.ref) * tuning.yawPerScreen; return; } if (t.far < 10) return;
          const { group, at } = car().inserts[holding]!, c = this.cell(holding), home = this.px(this.world('shell', at.toArray())), d = home.distanceTo(new THREE.Vector2(t.x, t.y)); if (d < tuning.snapPx) { const id = holding; holding = null; this.carry = null; this.putBack(id); return; }
          const k = 1 - clamp(d / 260, 0, 1), s = c.s + (1 - c.s) * k; group.quaternion.copy(c.q).slerp(car().shell.quaternion, k); group.scale.setScalar(s); const w = this.onPlane(t.x, t.y, this.world('shell', at.toArray()).lerp(c.p.clone().add(at.clone().multiplyScalar(c.s).applyQuaternion(c.q)), 1 - k)); group.position.copy(w).sub(at.clone().multiplyScalar(s).applyQuaternion(group.quaternion));
        },
        up: (t) => { const id = holding; holding = null; this.carry = null; if (id && t.far < 10) this.putBack(id); },
        frame: () => {
          const left = this.x.painter.drips.left, n = Math.ceil(left), id = nextBack(), done = 1 - m().pop.length / this.plugs.length; this.dry.update(left); if (n !== told) { if (told > 0 || n > 0) this.fresh(); told = n; }
          if (this.script.length && this.x.simple()) return; this.tray.say(n > 0 ? `漆還沒乾，再等 ${n} 秒。現在裝會留指紋` : id ? `點一下${PLUG_NAME[id]}，裝回去` : '都裝好了', done);
        },
      },
      flick: {
        view: () => ({ at: at(0, 0.24 + T() * 0.5, 0.35), w: 2.2, h: 0.95 + T(), el: 14 }), hint: () => { const i = good[0] ? 1 : 0; return ['flick', slot(i).add(new V(0, 0, 0.35))]; },
        enter: () => { this.tray.say('撥一下前後輪，看順不順'); for (const i of [0, 1]) { w[i] = went[i] = 0; good[i] = false; bad[i] = null; } marks.length = 0; },
        tray: () => { const b = bad.find((q) => q); return !b ? [] : b === 'arch' ? [{ text: '磨輪拱', kind: 'line', run: () => this.go('arch') }, reopen] : [reopen]; },
        down: (t) => { const p = new THREE.Vector2(t.x, t.y), d = [0, 1].map((i) => this.px(slot(i).add(new V(0, 0, 0.35))).distanceTo(p)); which = d[0] < d[1] ? 0 : 1; if (d[which] > size.w * 0.26) which = -1; else w[which] = 0; },
        drag: (_, dx, _dy, dt) => { if (which < 0) return; const v = -dx / Math.min(this.scale, 200) / this.size(m().axles[which]!).r / dt; w[which] += (clamp(v, -60, 60) - w[which]) * 0.5; },
        up: () => { if (which >= 0) { went[which] = 0; which = -1; } },
        frame: (dt, t) => {
          let noise = 0;
          for (const i of [0, 1] as const) {
            const g = this.view.axles[i]; if (!g) continue;
            const why = flicked()[i], fast = Math.abs(w[i]), was = a[i];
            a[i] += w[i] * dt; for (const c of [0, 1]) g.children[c].rotation.z = a[i];
            if (t && which === i) { w[i] *= Math.exp(-dt * 6); continue; }
            went[i] += fast * dt; w[i] *= Math.exp(-dt / (why === 'bent' ? 1.1 : why ? tuning.wheelRub : tuning.wheelCoast)); if (Math.abs(w[i]) < 0.35) w[i] = 0;
            if ((why === 'bent' || why === 'fluff') && fast > 3) { if (why === 'bent' && Math.sin(a[i] * 2) > 0.3) noise = Math.max(noise, 0.5 * Math.min(1, fast / 14)); if (!bad[i] && went[i] > (why === 'bent' ? 7 : 2.5)) { bad[i] = why; this.tray.say(WHY[why]); this.fresh(); } }
            else if (why && fast > 3) {
              noise = Math.max(noise, Math.min(1, fast / 14)); rubT += dt;
              const r = this.size(m().axles[i]!).r; if (rubT > 0.05) { rubT = 0; this.dust.puff(slot(i).add(why === 'arch' ? new V((Math.random() - 0.5) * 0.12, r, near3()) : new V(0, -r * 0.4, 0.3)), 3, why === 'arch' ? 0x1b1b1b : 0x8a8780, 0.03, 0.1); }
              if (!bad[i]) { bad[i] = why; this.scuff(i, why as 'arch'); this.tray.say(WHY[why]); this.fresh(); }
            } else if (!why && Math.floor(was / 0.9) !== Math.floor(a[i] / 0.9)) sound.tick(Math.min(0.5, fast / 60));
            if (!why && !good[i] && went[i] > Math.PI * 2.2) { good[i] = true; this.hinted = false; this.quiet = 0; sound.ding([i ? 3 : 1]); }
          }
          sound.rub(noise * 0.8, 900 + 500 * noise, 2.5);
          if (good[0] && good[1] && Math.abs(w[0]) + Math.abs(w[1]) < 12) { m().did.wheels = true; m().test = false; sound.ding([2, 4]); this.go('hub'); }
        },
      },
      arch: {
        view: () => { const i = flicked()[0] === 'arch' ? 0 : 1; return { at: slot(i).add(new V(0, 0.07, 0.35)), w: 0.85, h: 0.6, el: 12 }; },
        hint: () => { const i = flicked()[0] === 'arch' ? 0 : 1; return ['saw', slot(i).add(new V(0, 0.17, near3() + 0.03))]; },
        enter: () => { this.tray.say('沿著輪拱邊緣磨，磨到輪子塞得下'); [0, 1].forEach((i) => { if (flicked()[i]) this.scuff(i, 'arch'); }); }, tray: () => [reopen],
        drag: (t, dx, dy, dt) => {
          const why = flicked(), i = why[0] === 'arch' ? 0 : 1; if (why[i] !== 'arch') return;
          const c = this.px(slot(i).add(new V(0, 0, near3()))), d = this.tip(t).distanceTo(c) / this.scale, len = Math.hypot(dx, dy) / this.scale; if (d < 0.08 || d > 0.3) return;
          if (i) m().arch = Math.max(0.5, m().arch); m().arch = Math.min(i ? 1 : 0.5, m().arch + len * tuning.archRate * 0.5); this.view.setArch(m());
          sound.rub(Math.min(1, (len / dt) * 0.8), 3000, 0.7); if ((stroke += len) > 0.05) { stroke = 0; const p = this.tip(t); this.dust.puff(this.onPlane(p.x, p.y, slot(i).add(new V(0, 0, 0.4))), 4, 0xc9c5bb, 0.03, 0.1); }
          if (rubs(car(), m(), i)) return;
          sound.ding([i ? 3 : 1]); this.clear(); if (i || flicked()[1] !== 'arch') { if (!i) m().arch = Math.max(m().arch, 0); this.t = null; this.tray.dim(false); this.go('flick'); } else { m().arch = 0.5; this.scuff(1, 'arch'); this.keep(); }
        },
        frame: (_, t) => { const g = tool('sand'); g.visible = !!t; if (!t) return; const i = flicked()[0] === 'arch' ? 0 : 1, p = this.tip(t), c = slot(i).add(new V(0, 0, 0.4)); g.position.copy(this.onPlane(p.x, p.y, c)); const q = g.position.clone().sub(c); g.rotation.set(Math.PI / 2 - 0.5, 0, 0); g.rotateY(-Math.atan2(q.y, q.x) + Math.PI / 2); },
      },
      saw: {
        view: () => ({ at: this.poseAt(car().deck.mount, 0.05), w: 0.78, h: 0.5, el: 20 }), hint: () => ['saw', this.world('shell', [cutX(0), lineY(), 0])],
        enter: () => {
          wob = 0; side = 0; this.tray.say('沿紅線左右來回拉，鋸斷尾翼腳', m().cut);
          for (let i = -12; i <= 12; i++) { const o = this.put(new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.0036, 0.013), new THREE.MeshBasicMaterial({ color: 0xe5381b })), car().shell); o.castShadow = false; o.position.set(cutX(0) - 0.002, lineY(), i * 0.026); }
          this.guard(WINGS[m().wing!], m().pos);
        },
        tray: () => (m().cut > 0 ? [] : [{ text: '先不鋸', kind: 'line', run: () => this.go('hub') }]),
        down: (t) => { const y = this.px(this.world('shell', [cutX(0), lineY(), 0])).y, d = this.tip(t).y - y; ref = Math.abs(d) < 34 ? this.tip(t).y : y + Math.sign(d) * 34; dir = 0; if (!m().cut) this.tray.set([]); },
        drag: (t, dx, _dy, dt) => {
          const s = m(); if (!s.wing) return;
          const v = Math.abs(dx) / this.ref / dt, over = Math.max(0, v - 2.6), was = s.cut, step = (Math.abs(dx) / this.ref / tuning.sawLength) * Math.min(1, 3.2 / Math.max(v, 1e-3));
          // 鋸片跟著手的高低走；拉太快會自己飄
          wob = clamp(wob + (Math.random() - 0.5) * over * tuning.sawWander * Math.sqrt(dt), -0.01, 0.01);
          // 手抖一點點不算；明顯往下壓才會切到漆
          const off = ref - this.tip(t).y, free = off > 0 ? 24 : tuning.sawSafe, want = clamp((Math.sign(off) * Math.max(0, Math.abs(off) - free) / this.scale) * tuning.sawFollow + wob, -0.026, 0.026); this.tray.say(off < -free ? '太低了，會切到漆。手往上一點' : '沿紅線左右來回拉，鋸斷尾翼腳', s.cut); s.off += (want - s.off) * (1 - Math.exp(-step * 26));
          s.cut = Math.min(1, s.cut + step); side = clamp(side + dx / this.scale, -0.24, 0.24);
          this.view.deck.saw(was ? cutX(was) : -9, cutX(s.cut), tuning.sawStub + s.off, WINGS[s.wing], car().deck.mount[0] + s.pos[0], s.pos[1]);
          sound.rub(Math.min(1, 0.2 + v * 0.35), dx > 0 ? 1900 : 1350, 2.2); if (Math.sign(dx) && Math.sign(dx) !== dir) { dir = Math.sign(dx); sound.pop(dir > 0 ? 1300 : 950, 0.25); navigator.vibrate?.(5); }
          if ((stroke += Math.abs(dx) / this.ref) > 0.05) { stroke = 0; for (const z of [-FOOT_Z, FOOT_Z]) this.dust.puff(this.world('shell', [cutX(s.cut) - 0.02, lineY() + s.off, z]), 2, 0xcfcbc2, 0.03, 0.12); }
          if (s.cut < 1) return;
          const g = this.view.wing!; this.view.wing = null; this.fly(g, new V(0.5, -0.1, 2.2)); this.x.sound.clunk(0.7); sound.pop(520, 0.9); have(s.wing, 1); s.wing = null; this.x.prep(); s.pos = [0, 0]; s.cut = s.off = 0; s.did.wing = true; using = 'sand'; this.t = null; this.tray.dim(false); sound.rub(0); this.go('smooth');
        },
        up: () => this.fresh(),
        frame: (_, t) => { const g = tool('saw'); g.visible = !!t || m().cut > 0; if (!m().wing) { g.visible = false; return; } g.position.copy(this.world('shell', [cutX(m().cut), lineY() + m().off, 0])); g.position.x += side; g.rotation.set(-0.25, 0, 0); if (t) sound.rub(0); },
      },
      smooth: {
        view: () => deckView(0.82, 50), hint: () => { const { deck } = this.view, w = deck.worst(1) ?? deck.worst(-1); return w ? [using === 'putty' ? 'hold' : 'saw', deckAt(w.x, w.z)] : null; }, ...rubbing, enter: () => { state = 'bump'; checkSmooth(); }, up: checkSmooth,
        frame: (dt, t) => { rubbing.frame!(dt, t); const { deck } = this.view; mark(state === 'flat' ? null : deck.worst(1) ?? deck.worst(-1), t); },
        tray: () => [toolItem('sand', '砂紙'), ...(state === 'pit' || using === 'putty' || this.view.deck.putty.some((v) => v > 0.05) ? [toolItem('putty', '補土')] : []), raw() ? { text: '好了', kind: 'accent', run: () => this.go('wing') } : { text: '補漆', kind: 'accent', run: () => this.go('touch') }],
      },
      touch: {
        view: () => deckView(0.95, 48), hint: () => { const w = this.view.deck.worstBare(); return w ? ['saw', deckAt(w.x, w.z)] : null; },
        enter: () => { this.x.prep(); shades = matching(); this.x.painter.scale = 0.62; this.look(); this.dry.reset(); tellTouch(); },
        down: (t) => { const p = this.x.painter; if (!p.film.ready || !shades.length || !this.x.useCan(p.can)) return; p.down(t.x, t.y, t.lift); }, drag: (t) => this.x.painter.move(t.x, t.y),
        up: () => { const p = this.x.painter; p.up(); if (p.hitAny) { this.x.saveFilm(); this.look(); this.view.deck.update(); } tellTouch(); },
        frame: (_, t) => { this.dry.update(this.x.painter.drips.left); if (this.x.painter.runs) this.tray.say('太厚了，快移開，不然會流'); if (!this.x.painter.gun) mark(this.view.deck.worstBare(), t); },
        tray: () => [...shades.map((c): TrayItem => ({ text: c.name, kind: 'can', color: c.hex, on: this.x.painter.can === c, run: () => { this.x.painter.can = c; sound.shake(); this.fresh(); } })), { text: '好了', kind: 'accent', run: () => { this.x.painter.forget(); this.go('wing'); } }],
      },
      kits: {
        view: () => ({ at: at(0, 0.2 + T() * 0.4, 0), w: 2.2, h: 1.2 + T(), el: 16 }), enter: () => this.tray.say('挑一件套件'),
        tray: () => {
          const on = (['front', 'rear', 'skirt'] as KitSlot[]).filter((q) => m().kits[q]).map((q): TrayItem => ({ text: `拆${PART_NAMES[m().kits[q]!]}`, kind: 'line', run: () => { m().kit = { slot: q, id: null, clay: 0 }; this.go('kitoff'); } }));
          const list = names(KITS).map((id): TrayItem => ({ text: PART_NAMES[id], kind: 'part', img: this.thumb(id), count: save.parts[id], run: () => { const q = KITS[id].slot; have(id, -1); m().kit = { slot: q, id, clay: 0 }; sound.clunk(0.5); this.go(m().kits[q] || car().pieces[q] ? 'kitoff' : 'clay'); } }));
          return [...list, ...on, { text: list.length ? '回去' : '沒有套件，回去', kind: 'line', run: () => this.go('hub') }];
        },
        drag: (_, dx) => { this.yaw += (dx / this.ref) * tuning.yawPerScreen; },
      },
      kitoff: {
        view: () => kitView(), hint: () => ['down', kitAt(1)], enter: () => this.tray.say('捏住舊的，往下拉開'),
        frame: (_, t) => {
          if (!t) return; const q = m().kit!.slot, g = m().kits[q] ? this.view.kits[q]! : car().pieces[q]!, u = clamp((t.y - t.y0) / (size.h * 0.13), 0, 1), out = u < 0.7 ? u * 0.03 : 0.02 + (u - 0.7) * 0.5;
          g.position.set(q === 'front' ? out : q === 'rear' ? -out : 0, -out * 0.3, q === 'skirt' ? out : 0); if (u < 1) return;
          g.position.set(0, 0, 0); const c = g.clone(); g.parent!.add(c); c.updateMatrixWorld(true); this.fly(c, new V(0.3, -0.1, 2)); sound.pop(520, 0.9); sound.clunk(0.6);
          const old = m().kits[q]; if (old) have(old, 1); m().kits[q] = null; this.t = null; this.tray.dim(false); if (m().kit!.id) this.go('clay'); else { m().kit = undefined; m().did.kit = true; this.go('hub'); }
        },
      },
      clay: {
        view: () => kitView(), hint: () => ['hold', kitAt(m().kit!.clay)], enter: () => { this.tray.say('黏土按在三個點上', m().kit!.clay / 3); clays = [0, 1, 2].map((i) => { const b = this.put(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: 0x4f7fa0, roughness: 0.8 }))); b.visible = i < m().kit!.clay; b.scale.setScalar(0.024); return b; }); hold = 0; },
        tray: () => [{ text: '換一件', kind: 'line', run: () => { have(m().kit!.id!, 1); m().kit = undefined; this.go('kits'); } }],
        down: () => { hold = 0; },
        frame: (dt, t) => {
          clays.forEach((b, i) => b.position.copy(kitAt(i))); const i = m().kit!.clay; if (!t) { const p = this.px(kitAt(i)); this.x.ring(p.x, p.y, Math.floor(this.quiet * 2.5) % 2 ? 0 : 24, true); return; }
          const tip = new THREE.Vector2(t.x, t.y); if (this.px(kitAt(i)).distanceTo(tip) > 74) return; if (!hold) sound.pop(300, 0.5); hold += dt; const u = Math.min(1, hold / 0.32); clays[i].visible = true; clays[i].scale.set(0.03 * u, 0.018 * u, 0.03 * u);
          if (u < 1) return; hold = 0; m().kit!.clay++; sound.pop(220, 0.6); this.tray.say('黏土按在三個點上', m().kit!.clay / 3); this.keep(); if (m().kit!.clay >= 3) { this.t = null; this.tray.dim(false); this.go('kiton'); }
        },
      },
      kiton: {
        view: () => kitView(), hint: () => ['up', kitAt(1).add(new V(0, -0.06, 0.2))], enter: () => { this.tray.say('往上推，貼上去按住'); fresh = this.put(aero(car(), m().kit!.id!, plain), car().shell); push = 0; press = 0; },
        frame: (dt, t) => {
          const q = m().kit!.slot; if (t) push = clamp(push + dt * 4 * (clamp((t.y0 - t.y) / (size.h * 0.12), 0, 1) - push) * 3, 0, 1); else push *= Math.exp(-dt * 6);
          const out = 0.3 * (1 - push); fresh!.position.set(q === 'front' ? out : q === 'rear' ? -out : 0, -out * 0.25, q === 'skirt' ? out : 0); if (!t || push < 0.94) { press = 0; this.x.ring(0, 0, 0); return; }
          if (!press) sound.pop(260, 0.5); press += dt; const u = press / (tuning.pressSeconds * 0.5), c = this.px(kitAt(1)); this.x.ring(c.x, c.y, 70 - 38 * Math.min(1, u), true); if (u < 1) return;
          m().kits[q] = m().kit!.id; m().kit = undefined; m().did.kit = true; sound.clunk(); sound.ding([1, 3]); this.t = null; this.tray.dim(false); this.go('hub');
        },
      },
      fluff: { view: chassisView, enter: () => { this.m.step = 'hub'; } },
      tidy: {
        view: () => deckView(0.82, 50), hint: () => ['saw', deckAt(car().deck.mount[0] - 0.05, FOOT_Z)], ...rubbing, enter: () => { using = 'sand'; this.tray.say('膠溢出來了，用砂紙磨掉白霧'); },
        tray: () => [toolItem('sand', '砂紙'), { text: '好了', kind: 'accent', run: () => this.go('hub') }],
      },
      wing: {
        view: () => deckView(1.0, 34), enter: () => this.tray.say(names(WINGS).length ? '挑一片尾翼' : '沒有尾翼可以裝'),
        tray: () => [...names(WINGS).map((id): TrayItem => ({ text: PART_NAMES[id], kind: 'part', img: this.thumb(id), count: save.parts[id], run: () => { have(id, -1); m().pick = id; m().glue = [0, 0]; sound.clunk(0.5); this.go('glue'); } })), { text: '再磨一下', kind: 'line', run: () => this.go('smooth') }, { text: '不裝尾翼', kind: 'line', run: () => { m().did.wing = true; this.go('hub'); } }],
      },
      glue: {
        view: () => deckView(0.82, 46), hint: () => ['hold', deckAt(car().deck.mount[0], foot(m().glue[0] > tuning.glueMin ? 1 : 0))],
        enter: () => { this.tray.say('按住框裡擠膠，別滿出來'); marksOnDeck(m().pick!); addGlue(); },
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
        enter: () => { this.tray.say('對準框，按住不放等膠乾'); marksOnDeck(m().pick!); addGlue(); press = 0; ghost = this.put(wing(m().pick!, plain, car().deck), car().shell); hang = { x: -0.05, z: 0.11 }; lineUp(); },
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
    over.forEach((v, i) => { if (v > 0) this.view.deck.spill(mount[0] + m.pos[0], (i ? -FOOT_Z : FOOT_Z) + m.pos[1], 0.25 + v, WINGS[m.pick!].duck ? { hx: 0.052, hz: 0.06 } : WINGS[m.pick!]); }); this.view.deck.bloom = 0;
    m.wing = m.pick; m.pick = null; m.glue = [0, 0]; m.spill += over[0] + over[1]; m.did.wing = true; sound.clunk(); sound.ding([1, 3]);
    this.x.prep(); this.go(this.view.deck.flaws(!!WINGS[m.wing!].duck).haze > 0.05 ? 'tidy' : 'hub');
  }
  /** 磨到的地方留下刮痕 */
  private scuff(i: number, why: 'arch' | 'side') {
    const { wheels: w, side } = this.view.car, x = i ? w.xr : w.xf;
    for (const s of [-1, 1]) { const o = this.put(new THREE.Mesh(why === 'arch' ? new THREE.TorusGeometry(Math.max(w.arch + 0.004, this.size(this.m.axles[i]!).r + 0.007), 0.005, 6, 30, 1.5).rotateZ(Math.PI / 2 - 0.75) : new THREE.TorusGeometry(0.09, 0.004, 6, 30, 2.4).rotateZ(0.4), MAT.steel), why === 'arch' ? this.view.car.shell : this.view.car.chassis); o.position.set(x, w.y, s * (why === 'arch' ? w.z + 0.05 : side + 0.004)); }
  }
  /** 腳座四周貼一圈保護膠帶，鋸片擦到也不會傷到漆 */
  private guard(w: { hx: number; hz: number }, pos: [number, number]) {
    const { deck } = this.view.car, P: number[] = [], n = 10, H = w.hx + 0.05, Z = w.hz + 0.05;
    for (const f of [-1, 1]) { const cx = deck.mount[0] + pos[0], cz = f * FOOT_Z + pos[1]; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = -1 + (2 * i) / n, b = -1 + (2 * j) / n, s = 2 / n, mx = Math.abs(a + s / 2) * H, mz = Math.abs(b + s / 2) * Z; if (mx < w.hx + 0.004 && mz < w.hz + 0.004) continue; const q = (u: number, v: number) => { const p = deck.at(cx + u * H, cz + v * Z); return [p[0], p[1] + 0.0016, p[2]]; }, A = q(a, b), B = q(a + s, b), C = q(a, b + s), D2 = q(a + s, b + s); P.push(...A, ...C, ...B, ...B, ...C, ...D2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const o = this.put(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd8ad4e, roughness: 0.75, side: THREE.DoubleSide })), this.view.car.shell); o.castShadow = false; o.receiveShadow = true;
  }
  /** 零件小圖，第一次用到才拍 */
  private pics = new Map<string, string>();
  thumb(id: string, car: ModCar = this.view.car) {
    let s = this.pics.get(id === 'stock' ? `stock${this.model.root.id}` : id);
    if (!s) { const g = new THREE.Group(); if (WHEELS[id] || id === 'stock') { const a = axle(car, id).children[1].clone(); a.position.set(0, 0, 0); a.rotation.y = -0.5; a.scale.setScalar(3.3); g.add(a); } else if (KITS[id]) { const q = aero(car, id, plain), box = new THREE.Box3().setFromObject(q), c = box.getCenter(new V()); q.position.sub(c); const h = new THREE.Group(); h.add(q); h.rotation.y = KITS[id].slot === 'front' ? -1.1 : KITS[id].slot === 'rear' ? 2.1 : 0.35; h.rotation.x = 0.25; h.scale.setScalar(KITS[id].slot === 'skirt' ? 1.15 : 1.5); g.add(h); } else { const q = wing(id, plain); q.rotation.y = -2.25; q.scale.setScalar(1.95); q.position.y = id === 'gt' ? -0.2 : -0.07; g.add(q); } s = this.x.photo(g); this.pics.set(id === 'stock' ? `stock${this.model.root.id}` : id, s); }
    return s;
  }
}
