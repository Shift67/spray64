import * as THREE from 'three';
import { CANS, colorOf, type Can } from './cans';
import { Drips } from './drips';
import { CM, Film, type Spot } from './film';
import type { Mist } from './mist';
import type { Sound } from './sound';
import { areaOf, skinOf, texelOf } from './skin';
import { tuning } from './tuning';
import type { CarModel } from './carModel';
import { size } from './size';

const D = Math.PI / 180;
interface Gun { x: number; y: number; px: number; py: number; lift: number; depth: number; speed: number; t: number; v: number; saved: boolean; last: THREE.Vector3 | null }
/** 一把噴槍：射線、補噴、漆霧、聲音、復原。噴漆間和工作桌的補漆共用 */
export class Painter {
  readonly film: Film; readonly drips: Drips;
  can: Can = CANS[0]; cm = 13; gun: Gun | null = null;
  /** 噴幅的倍率：工作桌補漆用細一點的 */
  scale = 1;
  /** 這一筆真的噴到車了嗎；噴到過就要存漆膜 */
  hitAny = false;
  /** 鏡頭離焦點多遠；鏡頭或車動過了 */
  dist = 5; stale = true;
  /** 用掉多少漆（一秒正常出漆算 1），回傳這一格噴得出多少（0..1）。快用完時會斷斷續續 */
  use: (can: Can, dt: number) => number = () => 1;
  /** 噴出去的這一格，膠帶也要沾到 */
  sprayed: (spots: Spot[], cm: number, can: Can, size: number) => void = () => {};
  private ray = new THREE.Raycaster(); private p2 = new THREE.Vector2(); private toBody = new THREE.Matrix4(); private car!: CarModel; private color = new THREE.Color();
  constructor(renderer: THREE.WebGLRenderer, private x: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; sound: Sound; mist: Mist; ring(x: number, y: number, r: number, hot?: boolean): void }) { this.drips = new Drips(() => x.sound.drip()); this.film = new Film(renderer, this.drips); }

  /** 換車、換零件之後重算貼圖座標。切成小段，全部跑完才能噴 */
  /** 要噴的面積，估要用幾罐 */
  area = 0;
  *load(car: CarModel, bare: boolean) { this.car = car; this.due = 0; const skin = skinOf(car.body, car.root); this.area = areaOf(skin); this.drips.grip = bare ? 0.62 : 1; yield* this.drips.load(car.body, skin, car.root); yield* this.film.load(car.body, skin, car.root, texelOf(skin)); this.stale = true; }
  aim(x: number, y: number) { this.ray.setFromCamera(this.p2.set((x / size.w) * 2 - 1, 1 - (y / size.h) * 2), this.x.camera); return this.ray.ray; }
  /** 這個螢幕點底下是車嗎 */
  over(x: number, y: number) { return this.drips.hit(this.aim(x, y)) !== null; }
  touch(x: number, y: number) { return this.drips.touch(this.aim(x, y)); }
  private get cone() { return tuning.coneSize * this.scale; }
  /** 噴點圈在螢幕上的半徑 */
  get radius() { return (((this.cone * this.cm) / 13) * 1.7 * size.h) / 2 / Math.tan((this.x.camera.fov * D) / 2) / this.dist; }

  down(x: number, y: number, lift: number) { this.gun = { x, y, px: x, py: y, lift, depth: this.dist, speed: 0, t: 0, v: 0, saved: false, last: null }; this.hitAny = false; this.stale = true; this.x.sound.click(true); }
  move(x: number, y: number) { if (this.gun) { this.gun.x = x; this.gun.y = y; } }
  /** 停手一下子之後，照真正的漆膜校正取樣點：畫面上寫的太薄、太厚才會跟成績一樣 */
  private due = 0;
  up() { if (!this.gun) return; this.gun = null; this.due = 0.4; this.x.sound.spray(false, this.cm, 0); this.x.sound.click(false); }
  undo() { if (this.gun || !this.drips.undoable) return false; this.due = 0; this.film.undo(); this.drips.undo(); return true; }
  /** 現在噴的地方已經太厚，或濕漆快掛不住了 */
  hot = false; get runs() { return this.drips.fresh > tuning.sagWarn; }
  forget() { this.film.forget(); this.drips.forget(); }

  /** 每格呼叫一次：流漆、乾燥、噴 */
  frame(real: number, camDir: THREE.Vector3) {
    const { film, drips } = this; if (!film.ready) return; if (this.gun) this.due = 0; else if (this.due > 0 && (this.due -= real) <= 0) drips.sync(film.gather(), false); film.drawDrips(drips.update(real)); const at = this.fire(Math.max(real, 1e-3)); if (!at) film.dry(real);
    const unit = 1 / 2 / Math.tan((this.x.camera.fov * D) / 2); this.x.mist.update(real, unit * size.h * Math.min(2, devicePixelRatio), at, camDir, (this.cone * this.cm) / 13, this.color.copy(colorOf(this.can)));
    const g = this.gun; this.hot = !!at && (this.runs || (this.can.kind !== 'clear' && drips.under > tuning.tooThick)); if (g) this.x.ring(g.x, g.y - g.lift, this.radius, this.hot);
  }
  private fire(dt: number) {
    const g = this.gun, { film, drips, cm } = this; if (!g) return null;
    if (this.stale) { film.updateVisibility(this.x.scene, this.x.camera); drips.viewChanged(this.x.camera.position); this.stale = false; }
    this.toBody.copy(this.car.body.matrixWorld).invert();
    // 鏡頭會自己移動：上一格噴到車上的那一點，現在在螢幕的哪裡，就從那裡接著補（鏡頭沒動時就是上一格的位置）
    if (g.last) { const q = g.last.clone().applyMatrix4(this.car.body.matrixWorld).project(this.x.camera); g.px = ((q.x + 1) / 2) * size.w; g.py = ((1 - q.y) / 2) * size.h + g.lift; }
    const perUnit = size.h / 2 / Math.tan((this.x.camera.fov * D) / 2) / this.dist, sigma = (this.cone * cm) / 13, went = Math.hypot(g.x - g.px, g.y - g.py);
    // 補噴間距小於噴幅的 0.6 倍 → 不會斷成一顆一顆；每 1/40 秒至少一次 → 顆粒感不隨 fps 改變
    const n = Math.min(48, Math.max(1, Math.ceil(went / (sigma * perUnit * 0.6)), Math.ceil(dt * 40)));
    // 起筆慢慢開、拖得快就多給漆：停頓處不會一坨，快掃也有基本著色
    g.t += dt; g.v += (went / perUnit / dt - g.v) * (1 - Math.exp(-dt * 20));
    // 車在螢幕上越大，同樣的手速在車上就走得越慢：漆少出一點，手機、平板、電腦掃一遍才會一樣厚
    const thin = Math.min(1, 180 / perUnit) ** tuning.nearThin, put = (0.3 + 0.7 * THREE.MathUtils.smoothstep(g.t, 0, tuning.pressRamp)) * Math.max(1, g.v / (7.2 * sigma)) ** tuning.dragBoost * thin;
    const flow = this.use(this.can, dt * put); if (flow <= 0) { this.x.sound.spray(false, cm, 0); g.px = g.x; g.py = g.y; g.last = null; return null; }
    const spots: Spot[] = [], hit = new THREE.Vector3(); let on = false;
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n, ray = this.aim(g.px + (g.x - g.px) * t, g.py + (g.y - g.py) * t - g.lift), h = drips.hit(ray); if (h !== null) { g.depth = h; on = true; } // 滑出車身時沿用最後的深度，車緣照樣噴得到
      ray.at(g.depth, hit); const dir = ray.direction.clone(), nozzle = hit.clone().addScaledVector(dir, -cm * CM).applyMatrix4(this.toBody);
      spots.push({ nozzle, dir: dir.transformDirection(this.toBody), seconds: (dt / n) * put * flow });
    }
    g.last = this.aim(g.x, g.y - g.lift).at(g.depth, new THREE.Vector3()).applyMatrix4(this.toBody);
    // 沒噴到車的那一筆不佔復原次數
    if (on && !g.saved) { film.save(); drips.save(); g.saved = true; }
    if (g.saved) { film.spray(spots, this.can, cm, this.cone, dt); drips.spray(spots, cm, this.can, this.cone); this.sprayed(spots, cm, this.can, this.cone); this.hitAny = true; }
    const speed = Math.min(1, went / dt / (Math.min(size.w, 560) * 1.2)); g.speed += (speed - g.speed) * (1 - Math.exp(-dt * 12)); this.x.sound.spray(flow > 0.3 || Math.random() < flow, cm, g.speed);
    g.px = g.x; g.py = g.y; return hit;
  }
}
