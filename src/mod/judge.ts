import type { ModSave } from '../save';
import type { ModCar } from './car';
import type { Deck } from './deck';
import { WINGS, rubs } from './parts';
import { tuning } from '../tuning';

const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
/** 改裝做工，每一項 0（完美）到 1（最糟）。存在車子上，結算時不用再拿車出來看 */
export function craftOf(car: ModCar, m: ModSave, deck: Deck) {
  const f = deck.flaws(!!m.wing && !!WINGS[m.wing]?.duck), off = Math.hypot(m.pos[0], m.pos[1]);
  return { cut: clamp((f.bump + f.pit * 1.3) / tuning.cutBad), bare: clamp((f.bare - 0.004) / 0.06), haze: clamp(f.haze / tuning.hazeBad), crooked: m.wing ? clamp((off - 0.004) / 0.018) : 0, slip: clamp(m.slips / 8), rub: !!m.fault || !!rubs(car, m, 0) || !!rubs(car, m, 1) };
}
export type Craft = ReturnType<typeof craftOf>;
