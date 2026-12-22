import type { Grade } from '../review';
import type { ModSave } from '../save';
import type { Deck } from './deck';
import { tuning } from '../tuning';

type Flaw = 'cut' | 'haze' | 'crooked' | 'slip' | 'none';
/** 老闆看改裝的評語 */
const QUIPS: Record<Flaw, string[]> = {
  cut: ['這切口，你是用牙齒咬的？', '鋸歪沒關係，磨平就好，但你也沒磨。', '尾翼底下藏了一座小山，我摸到了。', '補土買了要用，不是買來供著。', '這條疤留著，是想讓它講故事？'],
  haze: ['白霧成這樣，是在車尾煮火鍋嗎？', '3 秒膠一滴就夠，你擠了一餐。', '膠比尾翼還搶眼，恭喜。', '溢出來的膠，磨一下會死嗎？', '遠看以為發霉，近看是你的手藝。'],
  crooked: ['尾翼歪這樣，過彎會自己轉回去。', '你黏的時候，是不是有人叫你？', '左右不對稱，是最新的空力學嗎？', '歪一點點也是歪，我量過了。', '黏之前退後看一眼，不用錢。'],
  slip: ['螺絲頭被你磨到快變圓的。', '起子要對準，不是用猜的。', '滑這麼多次，螺絲都認識你了。', '喀喀喀的，我以為店裡有老鼠。', '再滑幾次，就要請出鑽頭了。'],
  none: ['這刀工，我店裡缺人，你考慮一下。', '看不出來是改的，這句是稱讚。', '乾淨，乾淨到我想問你收多少錢。', '輪子順、切口平，你是不是有師父？', '好啦，這台我承認。'],
};
let last = '';
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** 一項沒做就是「原廠」，不列入計分 */
export function judgeMod(m: ModSave, deck: Deck) {
  const f = deck.flaws(m.wing), off = Math.hypot(m.pos[0], m.pos[1]);
  const loss = { cut: clamp((f.bump + f.pit * 1.3) / tuning.cutBad), haze: clamp(f.haze / tuning.hazeBad), crooked: clamp((off - 0.004) / 0.018), slip: clamp(m.slips / 8) };
  const cut = 40 * (1 - loss.cut), glue = Math.max(0, 30 - 18 * loss.haze - 20 * loss.crooked), wheel = 30 * (1 - 0.7 * loss.slip);
  const full = (m.did.wing ? 70 : 0) + (m.did.wheels ? 30 : 0) || 1, got = (m.did.wing ? cut + glue : 0) + (m.did.wheels ? wheel : 0);
  const score = Math.round((got / full) * 100), grade: Grade = score >= 95 ? 'S' : score >= 78 ? 'A' : score >= 58 ? 'B' : 'C';
  const list = ([['cut', m.did.wing ? 40 * loss.cut : 0], ['haze', m.did.wing ? 18 * loss.haze : 0], ['crooked', m.did.wing ? 20 * loss.crooked : 0], ['slip', m.did.wheels ? 21 * loss.slip : 0]] as [Flaw, number][]).reduce((a, b) => (b[1] > a[1] ? b : a));
  const kind: Flaw = grade === 'S' || list[1] < 2 ? 'none' : list[0], pool = QUIPS[kind].filter((q) => q !== last); last = pool[Math.floor(Math.random() * pool.length)];
  const row = (did: boolean, v: number, max: number) => (did ? `${Math.round(v)} / ${max}` : '原廠');
  return { grade, score, quip: last, flaw: kind, rows: [['切口', row(m.did.wing, cut, 40)], ['黏合', row(m.did.wing, glue, 30)], ['輪子', row(m.did.wheels, wheel, 30)]] as [string, string][], sub: `${score} 分` };
}
export type ModReview = ReturnType<typeof judgeMod>;
