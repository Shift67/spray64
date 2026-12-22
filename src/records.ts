import type { Grade } from './review';
import type { Look } from './tape';
import { commit, save } from './save';

/** 每台車最好的一次、上次選哪台。look：噴漆那幾台的配色 */
export interface Best { grade: Grade; score: number; look?: Look }

export const best = (id: string) => save.best[id] as Best | undefined;
/** 比之前好才記 */
export function keepBest(id: string, b: Best) { const old = best(id); if (old && old.score > b.score) return; save.best[id] = b; commit(); }
export const lastCar = () => save.car;
export const setLastCar = (id: string) => { if (save.car === id) return; save.car = id; commit(); };
