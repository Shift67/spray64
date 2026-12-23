import * as THREE from 'three';
import type { Base } from './film';
import { CAN, PALETTE, canAt, canIndex } from './cans';
import { CARS } from './names';
import { commit, save, type Item, type ModSave } from './save';
import type { ModCar } from './mod/car';
import { TEXT } from './text';
import { freshMod } from './mod/parts';

/**
 * 出廠塗裝：lo 腰線以下、hi 腰線以上（沒寫就整台同色）。填噴漆罐的 id，全遊戲只有 cans.ts 一份色表，
 * 車身跟罐子才不會差一點點。# 開頭的是沒有賣的顏色：zinc 還沒上漆的素車、faded 褪色舊漆。
 */
const tx = TEXT.tints;
export const FACTORY: Record<string, { name: string; lo: string; hi?: string }> = {
  zinc: { name: tx.zinc, lo: '#5b6169' }, panda: { name: tx.panda, lo: 'black', hi: 'white' }, red: { name: tx.red, lo: 'red' }, silver: { name: tx.silver, lo: 'silver' }, yellow: { name: tx.yellow, lo: 'yellow' },
  white: { name: tx.white, lo: 'white' }, blue: { name: tx.blue, lo: 'harbor' }, green: { name: tx.green, lo: 'forest' }, black: { name: tx.black, lo: 'black' }, faded: { name: tx.faded, lo: '#8d5a4a' },
};
/** 雙色車的分界高度（車身座標） */
const TWO_TONE = -0.008;
/** 每款車剛買來的塗裝 */
export const STOCK_TINT: Record<string, string> = { hachi: 'panda', kagami: 'red', mikan: 'red', cuneo: 'yellow' };
export function baseOf(tint: string): Base {
  const f = lookOf(tint), bare = f === FACTORY.zinc, old = f === FACTORY.faded, v = (k: string) => { if (CAN[k]) return PALETTE[canIndex(k)].clone(); const c = new THREE.Color(k); return new THREE.Vector4(c.r, c.g, c.b, bare ? 0.65 : 0); };
  return { lo: v(f.lo), hi: v(f.hi ?? f.lo), split: f.hi ? TWO_TONE : 9, raw: bare ? 1 : 0, sheen: old ? 0.35 : CAN[f.lo]?.sheen ?? 1, clear: old || bare ? 0 : 0.5, grip: bare ? 0.62 : 1 };
}
/** 「can:」開頭是舊版玩家噴過的顏色 */
const lookOf = (tint: string) => (tint.startsWith('can:') && CAN[tint.slice(4)] ? { name: CAN[tint.slice(4)].name, lo: tint.slice(4) } : FACTORY[tint] ?? FACTORY.zinc) as (typeof FACTORY)[string];
/** 盒子上印的塗裝名和主色 */
export function liveryOf(tint: string) { const f = lookOf(tint), k = f.hi ?? f.lo; return { name: f.name, hex: CAN[k]?.hex ?? k }; }
export const isBare = (it: Item) => it.tint === 'zinc';
export const newItem = (model: string, tint = STOCK_TINT[model] ?? 'zinc', order?: string): Item => ({ model, tint, mod: undefined as unknown as ModSave, strips: [], decals: [], painted: false, drips: 0, keep: '', tries: 0, used: [], order });

/** 舊存檔搬進來：原本的六台車一台都不少，噴過的顏色留著 */
export function migrate() {
  if (save.shelf.length) return;
  const old = Object.keys(save.best).length > 0 || Object.keys(save.mods).length > 0 || save.rev > 0;
  for (const id of ['r9', 'hachi', 'mochi', 'tofu', 'kuma', 'sanma']) {
    if (!old && id !== 'r9' && id !== 'hachi') continue; // 新玩家從兩台開始，其他的去商店買
    const it = newItem(id), b = save.best[id] as (Item['best'] & { look?: { paint: number } }) | undefined, m = save.mods[id];
    if (b) { it.best = { grade: b.grade, score: b.score }; if (b.look && canAt(b.look.paint) && id !== 'hachi') it.tint = `can:${canAt(b.look.paint).id}`; }
    if (m) it.mod = { ...freshMod(null), ...m };
    save.items[id] = it; save.shelf.push(id);
  }
  if (!save.shelf.includes(save.car)) save.car = save.shelf[0];
  if (save.bench && !save.items[save.bench]) save.bench = null;
  save.best = {}; save.mods = {}; commit();
}
/** 車載入之後才知道原廠裝了什麼 */
export function modOf(key: string, car: ModCar): ModSave {
  const it = save.items[key], old = !!it.mod && !it.mod.pop, m = (it.mod = it.mod ? { ...freshMod(car), ...it.mod } : freshMod(car));
  if (old && save.room === 'booth' && save.bench === key) Object.assign(m, { open: true, screws: [1, 1], pop: Object.keys(car.inserts), goal: 'paint', step: 'refit' }); // 舊版噴到一半的車：當作已經拆好，直接接著噴
  if (it.stripped) { Object.assign(m, { open: true, screws: [1, 1], pop: Object.keys(car.inserts), goal: 'paint', step: 'refit' }); it.stripped = undefined; }
  // 委託修理的車：毛病在這時候裝上去，只裝一次
  if (it.fault) { if (it.fault === 'arch' || it.fault === 'side') m.axles = it.fault === 'arch' ? ['big', 'big'] : ['star', 'star']; else m.fault = it.fault as 'bent'; it.fault = undefined; }
  m.did = { wheels: !!m.did.wheels, wing: !!m.did.wing, kit: !!m.did.kit }; m.kits = { ...freshMod(null).kits, ...m.kits }; return m;
}
export const infoOf = (key: string) => CARS.find((c) => c.id === save.items[key].model)!;
export const freshKey = () => { let n = save.seed++; while (save.items[`c${n}`]) n = save.seed++; return `c${n}`; };
