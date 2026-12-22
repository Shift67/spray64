import * as THREE from 'three';
import type { CarModel } from '../carModel';
import { MAT } from '../cars/kit';
import type { ModSave } from '../save';
import { archOpen, axle, wing } from './parts';
import { Deck } from './deck';
import type { ModCar } from './car';
import { tuning } from '../tuning';

/** 把存檔裡的改裝狀態變成看得到的零件。首頁和工作桌共用 */
export class ModView {
  readonly deck: Deck; readonly car: ModCar;
  readonly screws: THREE.Group[] = [];
  axles: (THREE.Group | null)[] = [null, null]; wing: THREE.Group | null = null;
  private keys = ['', '', '']; private body: THREE.Mesh; private rest: Float32Array; private arched = -1;

  constructor(readonly model: CarModel) {
    this.car = model.mod!; this.body = model.body;
    this.deck = new Deck(this.car); this.deck.mesh.name = 'trim'; this.car.shell.add(this.deck.mesh);
    this.rest = (model.body.geometry.attributes.position.array as Float32Array).slice();
    for (const p of this.car.screws) { const g = screw(); g.name = 'trim'; g.position.set(...p); this.car.chassis.add(g); this.screws.push(g); }
  }
  /** 依存檔擺好所有零件 */
  sync(m: ModSave) {
    const { wheels: w, deck } = this.car;
    for (const i of [0, 1] as const) {
      const id = m.axles[i], key = id ? `${id}${m.washers}` : '';
      if (key !== this.keys[i]) { this.axles[i]?.removeFromParent(); this.axles[i] = id ? axle(id, m.washers) : null; if (this.axles[i]) this.car.chassis.add(this.axles[i]!); this.keys[i] = key; }
      this.axles[i]?.position.set(i ? w.xr : w.xf, w.y, 0);
      this.setScrew(i, m.screws[i]);
    }
    if ((m.wing ?? '') !== this.keys[2]) { this.wing?.removeFromParent(); this.wing = m.wing ? wing(m.wing, this.car.paint) : null; if (this.wing) { this.wing.name = 'trim'; this.car.shell.add(this.wing); } this.keys[2] = m.wing ?? ''; }
    if (this.wing) { this.wing.position.set(...deck.at(deck.mount[0] + m.pos[0], 0)); this.wing.position.z = m.pos[1]; this.wing.rotation.set(0, 0, 0); }
    this.car.lamps.rotation.z = m.lamps ? this.car.lampUp : 0;
    this.setArch(m);
  }
  /** 螺絲轉出來多少；完全出來就拿掉 */
  setScrew(i: number, out: number) { const g = this.screws[i], p = this.car.screws[i]; g.visible = out < 1; g.position.y = p[1] - out * 0.05; g.rotation.y = out * Math.PI * 2 * tuning.screwTurns; }
  /** 輪拱磨開：把輪拱邊緣的點往外推 */
  setArch(m: ModSave) {
    if (m.arch === this.arched) return;
    this.arched = m.arch;
    const { wheels: w } = this.car, a = this.body.geometry.attributes.position as THREE.BufferAttribute, p = a.array as Float32Array, R = w.arch, reach = 0.05; p.set(this.rest);
    for (let q = 0; q < p.length; q += 3) {
      if (Math.abs(p[q + 2]) < 0.24) continue;
      for (const i of [0, 1] as const) {
        const dx = p[q] - (i ? w.xr : w.xf), dy = p[q + 1] - w.y, d = Math.hypot(dx, dy); if (d < R * 0.97 || d > R + reach || dy < -0.03) continue;
        const k = 1 + (tuning.archGrow * archOpen(m, i) * (1 - (d - R) / reach)) / d; p[q] += dx * (k - 1); p[q + 1] += dy * (k - 1);
      }
    }
    a.needsUpdate = true;
  }
}

/** 十字螺絲，頭朝 -Y（底盤外面） */
export function screw() {
  const g = new THREE.Group(), dark = MAT.dark;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.024, 0.014, 28).rotateX(Math.PI), MAT.steel), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.008, 0.07, 14).translate(0, 0.04, 0), MAT.steel); g.add(head, rod);
  for (const r of [0, Math.PI / 2]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.004, 0.0075).rotateY(r).translate(0, -0.0062, 0), dark));
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.scale.setScalar(1.35);
  return g;
}
