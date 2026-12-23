import { CAN, CANS } from './cans';
import { DECALS } from './decals';
import { CARS } from './names';
import { KITS, WHEELS, WINGS } from './mod/parts';
import { TEXT } from './text';
import { save } from './save';

/** 所有價錢、報酬、數量都在這裡。金額是台幣的感覺。 */
export const ECONOMY = {
  /** 開始時有多少錢。調高：一開始就能亂買；調低：要先接幾張單 */
  start: 300,
  /** 舊玩家（改版前就有進度）多送多少 */
  veteran: 500,
  /** 一罐漆可以噴幾秒（正常出漆算 1 倍）。調高：很耐用；調低：常常要補貨 */
  canSeconds: 150,
  /** 整台噴一層要幾罐：會上漆的面積乘這個數字（量機器人仔細噴一層的用量，再加三成給手滑的人）。只影響「這台大約用幾罐」的提示 */
  canArea: 0.125, clearArea: 0.1,
  /** 自己出的材料，客人照進價的幾倍補。調高：倉庫越滿越賺；調低：只賺工錢 */
  material: 1.3,
  /** 做得最差時，工錢還拿得到幾成 */
  worst: 0.25,
  /** 等級 S、A 的小費（工錢的幾成） */
  tipS: 0.3, tipA: 0.1,
  /** 客人附的零件沒裝上去，照進價扣幾成 */
  keepFine: 1,
  /** 舊輪框一組賣多少；其他零件賣進價的幾成 */
  oldRims: 8, resale: 0.3,
  /** 信箱最多幾張 */
  mailbox: 3,
};
/** 車的價錢：普通 350 到 500，稀有 900 左右 */
export const CAR_PRICE: Record<string, number> = { r9: 420, hachi: 480, mochi: 350, tofu: 350, kuma: 380, sanma: 500, mikan: 450, kagami: 680, cuneo: 900 };
/** 這樣東西的進價 */
export function priceOf(id: string) { return id === 'old' ? ECONOMY.oldRims / ECONOMY.resale : CAN[id]?.price ?? WHEELS[id]?.price ?? WINGS[id]?.price ?? KITS[id]?.price ?? DECALS[id]?.price ?? CAR_PRICE[id] ?? 0; }
export const sellPrice = (id: string) => Math.max(1, Math.round(priceOf(id) * ECONOMY.resale));

const add = (o: Record<string, number>, id: string, n: number) => { o[id] = Math.round(((o[id] ?? 0) + n) * 1e6) / 1e6; if (o[id] <= 0.001) delete o[id]; };
export const give = (id: string, n = 1) => add(CAN[id] ? save.cans : save.parts, id, n);
export const has = (id: string) => (CAN[id] ? save.cans[id] : save.parts[id]) ?? 0;
export function buy(id: string) { const p = priceOf(id); if (save.money < p) return false; save.money -= p; give(id); return true; }
export function sell(id: string) { if (has(id) < 1) return false; give(id, -1); save.money += sellPrice(id); return true; }

/** 第一次進來送的東西 */
export function starter(old: boolean) {
  if (save.setup >= 1) return;
  for (const c of [...CANS.slice(0, 6), CAN.pgrey, CAN.gloss]) give(c.id, old ? 2 : 1);
  for (const id of ['mesh', 'eight', 'gt', 'duck', 'frontS', 'hand', 'no64']) if (!save.parts[id]) give(id);
  if (old) for (const id of ['big', 'star', 'ten', 'snow', 'fan']) if (!save.parts[id]) give(id);
  save.money += ECONOMY.start + (old ? ECONOMY.veteran : 0); save.setup = 1;
}

/** 商店的架子 */
const tx = TEXT.page.shelf;
export const SHOP: { id: string; name: string; items: string[] }[] = [
  { id: 'cans', name: tx.cans, items: CANS.map((c) => c.id) },
  { id: 'rims', name: tx.rims, items: Object.keys(WHEELS) },
  { id: 'aero', name: tx.aero, items: [...Object.keys(WINGS).filter((id) => !WINGS[id].of), ...Object.keys(KITS)] },
  { id: 'decals', name: tx.decals, items: Object.keys(DECALS) },
  { id: 'cars', name: tx.cars, items: CARS.filter((c) => !c.file).map((c) => c.id) },
];
