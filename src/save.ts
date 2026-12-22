/**
 * 自動存檔。整份進度是一個物件，改完呼叫 commit() 就寫進瀏覽器。
 * 輪流寫兩格、各帶檢查碼：寫到一半關掉或壞掉一格，另一格還在。
 * 以後加欄位（錢、倉庫、訂單）：加進 Save 和 fresh()，舊存檔讀進來會自動補上。
 */
export type Step = 'hub' | 'unscrew' | 'lift' | 'pull' | 'wheels' | 'fit' | 'shut' | 'screw' | 'flick' | 'arch' | 'saw' | 'smooth' | 'wing' | 'glue' | 'place' | 'tidy';
export interface ModSave {
  /** 做到哪一步；這一輪改過輪子、尾翼了沒；跳燈開著嗎 */
  step: Step; did: { wheels: boolean; wing: boolean }; lamps: boolean;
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
}
export interface Save {
  v: 1; rev: number; at: number;
  /** 上次選的車；重新整理時要不要直接回到工作桌 */
  car: string; bench: string | null;
  best: Record<string, unknown>;
  /** 零件盒：零件 id → 還有幾份 */
  parts: Record<string, number>;
  mods: Record<string, ModSave>;
}
const SLOTS = ['spray64-save-a', 'spray64-save-b'];
const fresh = (): Save => ({ v: 1, rev: 0, at: 0, car: 'r9', bench: null, best: {}, parts: {}, mods: {} });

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
export function commit() {
  save.rev++; save.at = Date.now();
  try { localStorage.setItem(SLOTS[save.rev % 2], seal(save)); saved = true; } catch { saved = false; }
  heard.forEach((f) => f(saved));
}

/** 同時開兩個分頁時，回來的那頁要換成最新的進度，不能用舊的蓋掉 */
document.addEventListener('visibilitychange', () => { if (!document.hidden && (newest()?.rev ?? 0) > save.rev) location.reload(); });
/** 請瀏覽器不要在空間不足時清掉這個網站的資料 */
export const keepForever = () => { void navigator.storage?.persist?.().catch(() => false); };

export const backupText = () => seal(save);
/** 用備份蓋掉現在的進度，重新載入後生效 */
export function restore(s: Save) {
  const rev = Math.max(save.rev, s.rev) + 1, text = seal({ ...s, rev });
  for (const k of SLOTS) localStorage.setItem(k, text);
  location.reload();
}
