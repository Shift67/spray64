/** 畫質：自動、高、省電。只影響畫面多細，漆噴在哪、噴多厚都一樣 */
export type Quality = 'auto' | 'high' | 'low';
const KEY = 'spray64-quality';
let now: Quality = 'auto'; try { const q = localStorage.getItem(KEY); if (q === 'high' || q === 'low') now = q; } catch { /* 無痕模式 */ }
const heard: (() => void)[] = [];
export const quality = () => now;
export const onQuality = (f: () => void) => { heard.push(f); };
export function setQuality(q: Quality) { now = q; try { localStorage.setItem(KEY, q); } catch { /* 無痕模式 */ } for (const f of heard) f(); }

/** 每一級：解析度（跟螢幕比）、陰影貼圖、邊緣平滑 */
export const LEVELS = [{ scale: 1, shadow: 1024, smooth: 4 }, { scale: 0.8, shadow: 1024, smooth: 4 }, { scale: 0.65, shadow: 512, smooth: 4 }, { scale: 0.5, shadow: 512, smooth: 2 }];
const SAVE = 2, SLOW = 45;

/**
 * 自動調畫質。變慢超過一秒就降一級；降了兩級都沒變快，表示慢的不是畫面，降也沒用，回到原本的。
 * 順了一陣子會試著升一級，升上去又變慢就不再試。
 */
export class Governor {
  level = 0; fps = 60; private warm = 0; private slow = 0; private good = 0; private trial = 0; private before: number[] = []; private stuck = false; private top = 0;
  constructor() { this.reset(); }
  reset() { this.level = now === 'low' ? SAVE : 0; this.warm = this.slow = this.good = this.trial = 0; this.before = []; this.stuck = false; this.top = 0; this.fps = 60; }
  /** 正在載入、生成車子的時候不算 */
  busy() { this.warm = 0; }
  /** raw：這一格真實經過的秒數。要換級就回傳 true */
  tick(raw: number, dt: number) {
    if (raw > 0 && raw < 0.5) this.fps += (1 / raw - this.fps) * 0.05; if (now !== 'auto' || (this.warm += dt) < 2) return false;
    if (this.trial > 0) this.trial -= dt; this.slow = this.fps < SLOW ? this.slow + dt : 0; this.good = this.fps > 57 ? this.good + dt : 0;
    if (this.slow > 1 && !this.stuck) {
      const n = this.before.length; if (n >= 2 && this.fps < this.before[n - 2] * 1.1) { this.stuck = true; return this.go(0); }
      if (this.level >= LEVELS.length - 1) return false; if (this.trial > 0) this.top = this.level + 1; this.before.push(this.fps); return this.go(this.level + 1);
    }
    if (this.good > 15 && this.level > this.top && !this.stuck) { this.trial = 10; this.before = []; return this.go(this.level - 1); }
    return false;
  }
  private go(level: number) { this.level = level; this.warm = this.slow = this.good = 0; this.fps = 60; return true; }
}
