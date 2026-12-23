import type { Step } from './save';
import { TEXT } from './text';

/** 教玩家的話都寫在 text.ts 的 guide，這裡只管什麼時候說哪一句 */
const G = TEXT.guide;
export const TIPS = G.tips, HELP = G.help, CAN_USE = G.canUse, SHOP_USE = G.shopUse, FIX = G.fix;
export interface Help { title: string; how: string[]; score?: string }
/** paint：這次拆車是為了噴漆 */
export function jobOf(s: Step, paint = false) {
  for (const j of [...(paint ? [G.paint] : []), ...G.jobs, G.paint]) { const i = j.steps.findIndex((q) => q[0] === s); if (i >= 0) return G.step(j.name, i + 1, j.steps.length, j.steps[i + 1]?.[1]); }
  return G.side[s] ?? '';
}
export function helpFor(s: Step): Help {
  const k = { glass: 'apart', refit: 'apart', unscrew: 'wheel', lift: 'wheel', pull: 'wheel', wheels: 'wheel', fit: 'wheel', shut: 'wheel', screw: 'wheel', flick: 'flick', arch: 'flick', saw: 'saw', smooth: 'smooth', touch: 'touch', wing: 'glue', glue: 'glue', place: 'glue', tidy: 'glue', kits: 'kits', kitoff: 'kits', clay: 'kits', kiton: 'kits' }[s as string]; return HELP[k ?? 'hub'];
}
