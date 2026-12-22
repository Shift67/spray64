import type { Grade } from './review';
import type { Look } from './tape';

/** 存在這個瀏覽器裡的紀錄：每台車最好的一次、上次選哪台。讀寫失敗（無痕模式）就當沒有 */
export interface Best { grade: Grade; score: number; look: Look }
const BEST = 'spray64-best', LAST = 'spray64-car';

function read(key: string): unknown { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } }
function write(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 無痕模式 */ } }

const all = (read(BEST) ?? {}) as Record<string, Best | undefined>;
export const best = (id: string) => all[id];
/** 比之前好才記 */
export function keepBest(id: string, b: Best) { const old = all[id]; if (old && old.score > b.score) return; all[id] = b; write(BEST, all); }
export const lastCar = () => read(LAST);
export const setLastCar = (id: string) => write(LAST, id);
