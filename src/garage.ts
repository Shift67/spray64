import * as THREE from 'three';
import type { Base } from './film';
import { CANS } from './cans';
import { CARS } from './names';
import { commit, save, type Item, type ModSave } from './save';
import type { ModCar } from './mod/car';
import { freshMod } from './mod/parts';

/** 出廠塗裝：lo 腰線以下、hi 腰線以上。zinc 是還沒上漆的素車 */
export const FACTORY: Record<string, { lo: string; hi: string; split: number; metal?: number }> = {
  zinc: { lo: '#5b6169', hi: '#5b6169', split: 9 }, panda: { lo: '#1d1d20', hi: '#e2e2de', split: -0.008 }, red: { lo: '#a51512', hi: '#a51512', split: 9 }, silver: { lo: '#a9adb2', hi: '#a9adb2', split: 9, metal: 0.8 },
  yellow: { lo: '#e2a800', hi: '#e2a800', split: 9 }, white: { lo: '#dcdad4', hi: '#dcdad4', split: 9 }, blue: { lo: '#1b479c', hi: '#1b479c', split: 9 }, green: { lo: '#2c5a3a', hi: '#2c5a3a', split: 9 }, black: { lo: '#101012', hi: '#101012', split: 9 }, faded: { lo: '#8d5a4a', hi: '#8d5a4a', split: 9 },
};
/** 每款車剛買來的塗裝 */
export const STOCK_TINT: Record<string, string> = { hachi: 'panda', kagami: 'red', mikan: 'red', cuneo: 'yellow' };
export function baseOf(tint: string): Base {
  // 「can:」開頭：舊版玩家噴過的顏色
  if (tint.startsWith('can:')) { const c = CANS.find((q) => q.id === tint.slice(4)) ?? CANS[0], k = new THREE.Color(c.hex), v = new THREE.Vector4(k.r, k.g, k.b, c.metal); return { lo: v, hi: v.clone(), split: 9, gloss: 1, grip: 1 }; }
  const f = FACTORY[tint] ?? FACTORY.zinc, bare = f === FACTORY.zinc, v = (h: string) => { const c = new THREE.Color(h); return new THREE.Vector4(c.r, c.g, c.b, bare ? 0.65 : f.metal ?? 0); };
  return { lo: v(f.lo), hi: v(f.hi), split: f.split, gloss: bare ? 0 : 1, grip: bare ? 0.62 : 1 };
}
export const isBare = (it: Item) => it.tint === 'zinc';
export const newItem = (model: string, tint = STOCK_TINT[model] ?? 'zinc', order?: string): Item => ({ model, tint, mod: undefined as unknown as ModSave, strips: [], decals: [], painted: false, drips: 0, keep: '', tries: 0, used: [], order });

/** 舊存檔搬進來：原本的六台車一台都不少，噴過的顏色留著 */
export function migrate() {
  if (save.shelf.length) return;
  const old = Object.keys(save.best).length > 0 || Object.keys(save.mods).length > 0 || save.rev > 0;
  for (const id of ['r9', 'hachi', 'mochi', 'tofu', 'kuma', 'sanma']) {
    if (!old && id !== 'r9' && id !== 'hachi') continue; // 新玩家從兩台開始，其他的去商店買
    const it = newItem(id), b = save.best[id] as (Item['best'] & { look?: { paint: number } }) | undefined, m = save.mods[id];
    if (b) { it.best = { grade: b.grade, score: b.score }; if (b.look && CANS[b.look.paint] && id !== 'hachi') it.tint = `can:${CANS[b.look.paint].id}`; }
    if (m) it.mod = { ...freshMod(null), ...m };
    save.items[id] = it; save.shelf.push(id);
  }
  if (!save.shelf.includes(save.car)) save.car = save.shelf[0];
  if (save.bench && !save.items[save.bench]) save.bench = null;
  save.best = {}; save.mods = {}; commit();
}
/** 車載入之後才知道原廠裝了什麼 */
export function modOf(key: string, car: ModCar): ModSave {
  const it = save.items[key], m = (it.mod = it.mod ? { ...freshMod(car), ...it.mod } : freshMod(car));
  // 委託修理的車：毛病在這時候裝上去，只裝一次
  if (it.fault) { if (it.fault === 'arch' || it.fault === 'side') m.axles = it.fault === 'arch' ? ['big', 'big'] : ['star', 'star']; else m.fault = it.fault as 'bent'; it.fault = undefined; }
  m.did = { wheels: !!m.did.wheels, wing: !!m.did.wing, kit: !!m.did.kit }; m.kits = { ...freshMod(null).kits, ...m.kits }; return m;
}
export const infoOf = (key: string) => CARS.find((c) => c.id === save.items[key].model)!;
export const freshKey = () => { let n = save.seed++; while (save.items[`c${n}`]) n = save.seed++; return `c${n}`; };
