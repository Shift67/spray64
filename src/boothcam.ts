import * as THREE from 'three';
import { fitCar, reachOf, type Shape } from './framing';
import { tuning } from './tuning';
import { size } from './size';

const D = Math.PI / 180;
export interface Room { x: number; y: number; w: number; h: number }
interface Hooks { camera: THREE.PerspectiveCamera; dir: THREE.Vector3; up: THREE.Vector3; /** 空車殼（含尾翼）；只有車身 */ shape(): Shape; body(): Shape; room(): Room; angles(): { yaw: number; pitch: number } }

/** 噴漆間的鏡頭：一進去就拉近，噴到邊緣自己跟著走。只算「看哪裡、多近」，真正擺鏡頭的是 main */
export class BoothCam {
  /** 正在看整台車 */
  whole = false;
  /** 1 是剛進來的近看，越大越近；wish 不是 0 時，照「整台放得進去時的幾倍近」來算 */
  zoom = 1; wish = 0; private intro = 0;
  /** 看著車身座標的哪一點 */
  spot = new THREE.Vector3(); private vx = 0; private vy = 0;
  private r: Room = { x: 0, y: 0, w: 1, h: 1 }; private near = 5; private all = 5; private d = 5; x0 = 0; y0 = 0; private rot = new THREE.Matrix4(); private v = new THREE.Vector3();
  constructor(private x: Hooks) {}

  /** 進噴漆間：先看一眼整台，馬上拉近 */
  enter(calm: boolean) { this.centre(); this.whole = false; this.zoom = 1; this.wish = 0; this.intro = calm ? 0 : 0.4; }
  /** 轉去看某一點。k：比整台放得進去時近幾倍；0 就是看整台 */
  look(at: THREE.Vector3 | null, k: number) { this.whole = !k; this.wish = k; this.zoom = 1; if (at) this.spot.copy(at); else this.centre(); }
  toggle() { this.whole = !this.whole; this.zoom = 1; this.wish = 0; this.centre(); }
  /** 看整台和近看差很多嗎：螢幕夠寬的時候本來就整台放得下 */
  get closer() { return this.near < this.all * 0.93; }
  /** 現在有沒有拉近 */
  get close() { return !this.whole && this.d < this.all * 0.93; }
  /** 比整台放得進去時近幾倍 */
  get times() { return this.all / this.d; }
  private centre() { this.spot.set(0, this.x.shape().mid, 0); this.vx = this.vy = 0; }

  /** 算出鏡頭要退多遠、往右往上偏多少。gun：噴槍（或膠帶）在螢幕上哪裡，靠近邊緣鏡頭就往那邊走 */
  frame(dt: number, gun: { x: number; y: number } | null) {
    this.measure(); if (this.intro > 0) { this.intro -= dt; this.d = this.all; return { d: this.all, x: 0, y: 0 }; }
    const r = this.r, k = 1 - Math.exp(-dt * 9), push = (v: number) => Math.sign(v) * THREE.MathUtils.smoothstep(Math.abs(v), tuning.panEdge, 0.96) * tuning.panSpeed;
    const nx = gun ? (gun.x - r.x - r.w / 2) / (r.w / 2) : 0, ny = gun ? (gun.y - r.y - r.h / 2) / (r.h / 2) : 0; this.vx += (push(nx) - this.vx) * k; this.vy += (-push(ny) - this.vy) * k;
    this.shift(this.vx * dt, this.vy * dt); return { d: this.d, x: this.x0, y: this.y0 };
  }
  /** 兩指：縮放、移動。移到車的盡頭之後，剩下的量（px）還給外面拿去轉車 */
  pinch(dx: number, dy: number, scale: number, x: number, y: number): [number, number] {
    this.measure(); const r = this.r, cx = x - r.x - r.w / 2, cy = y - r.y - r.h / 2;
    if (scale !== 1) { const was = this.unit, now = this.near / this.d, to = THREE.MathUtils.clamp(now * scale, this.near / this.all, Math.max(2, (tuning.zoomMax * this.near) / this.all)); this.wish = 0; this.zoom = to; this.whole = to < (this.near / this.all) * 1.03; if (this.whole) this.centre(); this.intro = 0; this.measure(); const k = was - this.unit; this.shift(cx * k, -cy * k); }
    const u = this.unit, a = this.x0, b = this.y0; this.shift(-dx * u, dy * u); return [dx + (this.x0 - a) / u, dy - (this.y0 - b) / u];
  }
  /** 一個 px 等於車上多長 */
  private get unit() { return (2 * Math.tan((this.x.camera.fov * D) / 2) * this.d) / size.h; }
  private measure() {
    const { camera, dir, up } = this.x, s = this.x.shape(), { yaw, pitch } = this.x.angles(), r = (this.r = this.x.room()), W = r.w / size.w, H = r.h / size.h, fit = (w: number, h: number, q = s) => fitCar(q, camera, dir, up, yaw, pitch, w, h).d;
    this.all = fit((tuning.boothWidth / tuning.carWidth) * W, 1.12 * H); this.near = Math.min(this.all, fit(99, (tuning.boothHeight / 0.74) * H, this.x.body())); if (this.wish) this.zoom = Math.max(1, (this.wish * this.near) / this.all);
    this.d = this.whole ? this.all : this.near / this.zoom; this.rot.makeRotationFromEuler(new THREE.Euler(pitch * D, yaw * D, 0, 'XYZ'));
  }
  /** 看的地方移一點，但不超出車的範圍。看整台時固定在正中間 */
  private shift(dx: number, dy: number) {
    const { dir, up } = this.x, s = this.x.shape(), { yaw, pitch } = this.x.angles(), r = this.r, v = this.v.set(this.spot.x, this.spot.y - s.mid, this.spot.z).applyMatrix4(this.rot), e = reachOf(s, dir, up, yaw, pitch, this.d), u = this.unit;
    const m = this.whole ? 1 : 0.84, keep = (at: number, lo: number, hi: number, half: number) => { const a = lo + half * m, b = hi - half * m; return a > b ? (lo + hi) / 2 : THREE.MathUtils.clamp(at, a, b); };
    this.x0 = keep(v.x + dx, e.l, e.r, (r.w / 2) * u); this.y0 = keep(v.dot(up) + dy, e.b, e.t, (r.h / 2) * u);
    if (dx || dy) this.spot.copy(up).multiplyScalar(this.y0).setX(this.x0).applyMatrix4(new THREE.Matrix4().copy(this.rot).invert()).setY(this.spot.y + s.mid);
  }
}
