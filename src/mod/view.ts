import * as THREE from 'three';
import type { CarModel } from '../carModel';
import { MAT, type Insert } from '../cars/kit';
import type { Film } from '../film';
import type { ModSave } from '../save';
import { glow, paintMaterial, plainBase } from '../paintMaterial';
import { aero, archOpen, axle, wing, type Skins } from './parts';
import { Deck } from './deck';
import type { KitSlot, ModCar } from './car';
import { tuning } from '../tuning';

/** 所有車共用一套漆面材質：同一時間只有一台車的漆膜在顯示卡上 */
export function makeSkins(film: Film, maps: THREE.MeshPhysicalMaterialParameters) {
  const s = { car: paintMaterial(film, maps), resin: paintMaterial(film, maps, plainBase(0x8b8d8c)), carbon: paintMaterial(film, maps, plainBase(0x1b1c1f, 0, 0.7)), work: paintMaterial(film, {}, film.base, true) }, skin: Skins = (k) => s[k];
  return { ...s, skin };
}
export type SkinSet = ReturnType<typeof makeSkins>;
const SLOTS: KitSlot[] = ['front', 'rear', 'skirt'];

/** 把存檔裡的改裝狀態變成看得到的零件。首頁、工作桌、噴漆間共用 */
export class ModView {
  readonly deck: Deck; readonly car: ModCar; readonly screws: THREE.Group[] = [];
  axles: (THREE.Group | null)[] = [null, null]; wing: THREE.Group | null = null; kits: Partial<Record<KitSlot, THREE.Group>> = {}; fluff: THREE.Group;
  /** 在哪裡看這台車。工作桌、噴漆間照實顯示拆掉的東西；首頁、成績、拍照一律裝好 */
  where: 'show' | 'bench' | 'booth' = 'show';
  private keys: Record<string, string> = {}; private rest: Float32Array[]; private arched = -1;

  constructor(readonly model: CarModel, private skins: SkinSet) {
    this.car = model.mod!; model.body.material = skins.car;
    model.root.traverse((o) => { if (o.userData.wear) (o as THREE.Mesh).material = skins.car; });
    this.deck = new Deck(this.car, skins.work); this.deck.mesh.name = 'trim'; this.car.shell.add(this.deck.mesh);
    this.rest = this.car.soft.map((g) => (g.attributes.position.array as Float32Array).slice());
    for (const p of this.car.screws) { const g = screw(); g.name = 'trim'; g.position.set(...p); this.car.chassis.add(g); this.screws.push(g); }
    this.fluff = lint(); this.fluff.position.set(this.car.wheels.xr, this.car.wheels.y, 0.1); this.fluff.visible = false; this.car.chassis.add(this.fluff);
  }
  /** 依存檔擺好所有零件 */
  sync(m: ModSave) {
    const { wheels: w, deck } = this.car;
    for (const i of [0, 1] as const) {
      const id = m.axles[i], bent = m.fault === 'bent' && i === 1, key = id ? `${id}${m.washers}${bent}` : '';
      if (key !== (this.keys[i] ?? '')) { this.axles[i]?.removeFromParent(); this.axles[i] = id ? axle(this.car, id, m.washers, bent) : null; if (this.axles[i]) this.car.chassis.add(this.axles[i]!); this.keys[i] = key; }
      this.axles[i]?.position.set(i ? w.xr : w.xf, w.y, 0); this.setScrew(i, m.screws[i]);
    }
    if ((m.wing ?? '') !== (this.keys.wing ?? '')) { this.wing?.removeFromParent(); this.wing = m.wing ? wing(m.wing, this.skins.skin, deck) : null; if (this.wing) this.car.shell.add(this.wing); this.keys.wing = m.wing ?? ''; }
    if (this.wing) { this.wing.position.set(...deck.at(deck.mount[0] + m.pos[0], 0)); this.wing.position.z = m.pos[1]; this.wing.rotation.set(0, 0, 0); }
    for (const s of SLOTS) {
      const id = m.kits[s] ?? '', off = m.kit?.slot === s && m.step !== 'kits' && m.step !== 'kitoff'; if (this.car.pieces[s]) this.car.pieces[s]!.visible = !id && !off;
      if (id !== (this.keys[s] ?? '')) { this.kits[s]?.removeFromParent(); this.kits[s] = undefined; if (id) this.car.shell.add((this.kits[s] = aero(this.car, id, this.skins.skin))); this.keys[s] = id; }
      if (this.kits[s]) this.kits[s]!.visible = !off;
    }
    this.fluff.visible = m.fault === 'fluff'; if (this.car.lamps) this.car.lamps.rotation.z = m.lamps ? this.car.lampUp : 0;
    this.setArch(m); this.dress(m); glow.uBloom.value = this.deck.bloom;
  }
  /** 底盤、玻璃、車燈、夾具哪些看得到。拆下來的玻璃在工作桌上由 Bench 擺 */
  private dress(m: ModSave) {
    const { chassis, shell, inserts, clamp, linings } = this.car, open = this.where !== 'show' && m.open, booth = open && this.where === 'booth', sock = this.model.root.getObjectByName('socket');
    chassis.visible = !booth; clamp.visible = booth; if (sock) sock.visible = this.where !== 'bench' && !booth; for (const o of linings) o.visible = open;
    for (const id of Object.keys(inserts) as Insert[]) { const g = inserts[id]!.group, out = this.where !== 'show' && m.pop.includes(id); g.visible = !(out && booth); if (out && this.where === 'bench') continue; if (g.parent !== shell) shell.add(g); g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1); }
  }
  /** 會上漆的外形變了嗎：變了就要重算噴漆資料 */
  shapeKey(m: ModSave) { return `${m.wing}|${m.pos}|${m.kits.front}|${m.kits.rear}|${m.kits.skirt}|${m.arch.toFixed(2)}|${m.axles}|${m.washers}`; }
  /** 螺絲轉出來多少；完全出來就拿掉 */
  setScrew(i: number, out: number) { const g = this.screws[i], p = this.car.screws[i]; g.visible = out < 1; g.position.y = p[1] - out * 0.05; g.rotation.y = out * Math.PI * 2 * tuning.screwTurns; }
  /** 輪拱磨開：把輪拱邊緣的點往外推 */
  setArch(m: ModSave) {
    if (m.arch === this.arched) return;
    this.arched = m.arch;
    const { wheels: w } = this.car, R = w.arch, reach = 0.05;
    this.car.soft.forEach((g, n) => {
      const a = g.attributes.position as THREE.BufferAttribute, p = a.array as Float32Array; p.set(this.rest[n]);
      for (let q = 0; q < p.length; q += 3) {
        if (Math.abs(p[q + 2]) < 0.24) continue;
        for (const i of [0, 1] as const) {
          const dx = p[q] - (i ? w.xr : w.xf), dy = p[q + 1] - w.y, d = Math.hypot(dx, dy); if (d < R * 0.94 || d > R + reach || dy < -0.03) continue;
          const k = 1 + (tuning.archGrow * archOpen(m, i) * Math.min(1, 1 - (d - R) / reach)) / d; p[q] += dx * (k - 1); p[q + 1] += dy * (k - 1);
        }
      }
      a.needsUpdate = true;
    });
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
/** 纏在輪軸上的毛屑 */
function lint() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x9a8f86, roughness: 1 }); let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5; g.name = 'trim';
  for (let i = 0; i < 16; i++) { const p = Array.from({ length: 5 }, (_, k) => { const a = k * 1.9 + i, q = 0.013 + (r() + 0.5) * 0.022; return new THREE.Vector3(Math.cos(a) * q, Math.sin(a) * q, r() * 0.12); }); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 14, 0.0013, 4), m)); }
  return g;
}
