import type { Insert } from './cars/kit';
import type { DecalSave } from './decals';
import type { Strip } from './film';
import type { Order } from './orders';

/**
 * 自動存檔。整份進度是一個物件，改完呼叫 commit() 就寫進瀏覽器。
 * 輪流寫兩格、各帶檢查碼：寫到一半關掉或壞掉一格，另一格還在。
 * 以後加欄位（錢、倉庫、訂單）：加進 Save 和 fresh()，舊存檔讀進來會自動補上。
 */
export type Step = 'hub' | 'unscrew' | 'lift' | 'glass' | 'refit' | 'pull' | 'wheels' | 'fit' | 'shut' | 'screw' | 'flick' | 'arch' | 'saw' | 'smooth' | 'touch' | 'wing' | 'glue' | 'place' | 'tidy' | 'kits' | 'kitoff' | 'clay' | 'kiton' | 'fluff';
export interface ModSave {
  /** 做到哪一步；這一輪改過輪子、尾翼了沒；跳燈開著嗎 */
  step: Step; did: { wheels: boolean; wing: boolean; kit: boolean }; lamps: boolean;
  /** 螺絲轉出來多少：0 鎖緊 .. 1 拿掉 */
  screws: [number, number];
  /** 車殼有沒有拆開；前後輪軸各裝著哪一組輪框（空的是 null） */
  open: boolean; axles: [string | null, string | null]; washers: boolean;
  /** 拿出來準備要裝的輪框；輪拱磨開多少 0..1（前一半是前輪） */
  rims: string | null; arch: number;
  /** 現在的尾翼，null = 已經鋸掉；pos：黏歪多少（前後、左右） */
  wing: string | null; pos: [number, number];
  /** 正在準備黏的尾翼、每個腳座擠了多少膠 */
  pick: string | null; glue: [number, number];
  /** 鋸到多深 0..1、鋸片偏了多少；切口的高低、補土、裸金屬、白霧（base64） */
  cut: number; off: number; field: string;
  /** 起子滑掉幾次、膠多擠了多少：做工評分用 */
  slips: number; spill: number;
  /** 前保桿、後保桿、側裙換成哪一件（null = 原廠）；off：正在拔、正在黏的那一件 */
  kits: { front: string | null; rear: string | null; skirt: string | null }; kit?: { slot: 'front' | 'rear' | 'skirt'; id: string | null; clay: number };
  /** 委託修理的輪子哪裡壞了：軸彎了、卡毛屑 */
  fault: 'bent' | 'fluff' | null;
  /** 拆下來放在桌上的玻璃、車燈；這次拆車是為了噴漆嗎；輪子動過、還沒試轉 */
  pop: Insert[]; goal: 'paint' | ''; test: boolean;
}
/** 一台實際的車：自己的收藏，或客人寄來的 */
export interface Item {
  model: string;
  /** 出廠塗裝（FACTORY 的 id） */
  tint: string; mod: ModSave; strips: Strip[]; decals: DecalSave[];
  /** 噴過漆：漆膜存在 vault.ts。drips 流過幾道；keep 貼過膠帶、故意留著的地方（取樣點，base64） */
  painted: boolean; drips: number; keep: string; tries: number;
  /** 用過哪些漆 */
  used: string[];
  /** 舊輪框自己留著（客人的車） */
  keepOld?: boolean;
  /** 上次離開噴漆間時的漆面、改裝做工，計分用 */
  paint?: { cover: number; thin: number; thick: number; peel: number; muddy: number; clear: number; coat: string; mix: Record<string, number> };
  craft?: { cut: number; bare: number; haze: number; crooked: number; slip: number; rub: boolean };
  /** 漆還沒乾就去摸，留下幾個指紋 */
  prints?: number;
  /** 上一罐金油 */
  coat?: string; fault?: string;
  best?: { grade: 'S' | 'A' | 'B' | 'C'; score: number };
  /** 寄來的時候就已經拆掉底盤和玻璃（新手第一張），車一載入就會用掉 */
  stripped?: boolean;
  /** 屬於哪張委託；沒有就是自己的 */
  order?: string;
}
export interface Save {
  v: 1; rev: number; at: number;
  /** 上次選的車；重新整理時要不要直接回到工作桌 */
  car: string; bench: string | null; room: 'bench' | 'booth' | 'unbox' | null;
  /** 舊版：最佳成績、改裝進度。搬進 items 之後就不用了 */
  best: Record<string, unknown>; mods: Record<string, ModSave>;
  /** 倉庫：輪框、尾翼、套件、水貼 → 幾份；漆罐 → 還剩幾罐（可以是小數） */
  parts: Record<string, number>; cans: Record<string, number>;
  /** 所有的車，照收藏順序 */
  items: Record<string, Item>; shelf: string[];
  money: number; orders: Order[]; done: number; box: number; seed: number;
  /** 看過的提示 */
  seen: Record<string, number>; setup: number;
  /** 上次拿著哪一罐漆 */
  can: string;
}
const SLOTS = ['spray64-save-a', 'spray64-save-b'];
const fresh = (): Save => ({ v: 1, rev: 0, at: 0, car: 'r9', bench: null, room: null, best: {}, mods: {}, parts: {}, cans: {}, items: {}, shelf: [], money: 0, orders: [], done: 0, box: 427, seed: 1, seen: {}, setup: 0, can: '' });

function sum(s: string) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); }
const seal = (s: Save) => { const j = JSON.stringify(s); return `${sum(j)}|${j}`; };
/** 檢查碼不對、看不懂的版本都當作沒有 */
export function parse(text: string | null): Save | null {
  if (!text) return null;
  const i = text.indexOf('|'), j = text.slice(i + 1).trim();
  if (i < 1 || sum(j) !== text.slice(0, i).trim()) return null;
  try { const s = JSON.parse(j) as Save; return s && s.v === 1 && typeof s.rev === 'number' ? { ...fresh(), ...s } : null; } catch { return null; }
}
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const newest = () => SLOTS.map((k) => parse(get(k))).reduce((a, b) => (b && (!a || b.rev > a.rev) ? b : a), null);

/** 舊版的成績紀錄搬進來 */
function legacy() {
  const s = fresh(), old = (k: string) => { try { return JSON.parse(get(k) ?? 'null') as unknown; } catch { return null; } };
  const best = old('spray64-best'), car = old('spray64-car');
  if (best && typeof best === 'object') s.best = best as Save['best'];
  if (typeof car === 'string') s.car = car;
  return s;
}
export const save: Save = newest() ?? legacy();

/** 最後一次有沒有存成功（無痕模式或空間滿了會失敗） */
export let saved = true;
const heard = new Set<(ok: boolean) => void>();
export const onSave = (f: (ok: boolean) => void) => { heard.add(f); };
/** 讀回備份之後到重新載入之前，記憶體裡的舊進度不能再寫回去 */
let frozen = false;
export function commit() {
  if (frozen) return;
  save.rev++; save.at = Date.now();
  try { localStorage.setItem(SLOTS[save.rev % 2], seal(save)); saved = true; } catch { saved = false; }
  heard.forEach((f) => f(saved));
}

/** 同時開兩個分頁時，回來的那頁要換成最新的進度，不能用舊的蓋掉 */
document.addEventListener('visibilitychange', () => { if (!frozen && !document.hidden && (newest()?.rev ?? 0) > save.rev) location.reload(); });
/** 請瀏覽器不要在空間不足時清掉這個網站的資料 */
export const keepForever = () => { void navigator.storage?.persist?.().catch(() => false); };

export const sealed = () => seal(save);
/** 用備份蓋掉現在的進度，重新載入後生效 */
export function restore(s: Save) { const rev = Math.max(save.rev, s.rev) + 1, text = seal({ ...s, rev }); for (const k of SLOTS) localStorage.setItem(k, text); frozen = true; }
