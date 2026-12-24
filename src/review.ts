import { isBare } from './garage';
import type { Item } from './save';
import { FIX } from './guide';
import { TEXT } from './text';
import { tuning } from './tuning';

export type Grade = 'S' | 'A' | 'B' | 'C';
export type Flaw = 'bare' | 'thin' | 'thick' | 'drip' | 'peel' | 'muddy' | 'cut' | 'scar' | 'print' | 'haze' | 'crooked' | 'slip' | 'rub' | 'none';

const tx = TEXT.review, QUIPS = TEXT.quips;
let lastQuip = '';
/** v 從 lo 到 hi 換算成 0..1 */
const ramp = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
export interface Mark { grade: Grade; score: number; quip: string; flaw: Flaw; rows: [string, string][]; cover: number; even: number; clean: number; /** 扣最多的一兩項，下次怎麼改 */ tip: string[] }

/** 漆面三項各拿幾分。噴的時候畫面上的即時分數、最後的成績都用這一個，兩邊不會對不起來 */
export function paintMarks(p: NonNullable<Item['paint']>, drips: number, prints = 0, wantRough = false) {
  const good = 1 - p.thin - p.thick, cover = 45 * ramp(p.cover, tuning.coverFrom, tuning.coverFull), even = 35 * ramp(good, tuning.evenFrom, tuning.evenFull) ** tuning.evenCurve;
  const drip = Math.min(20, drips * tuning.dripPenalty), peel = wantRough ? 0 : Math.min(20, p.peel * tuning.peelPenalty), mud = Math.min(20, p.muddy * tuning.muddyPenalty), touch = Math.min(8, prints * tuning.printPenalty);
  return { cover, even, clean: p.cover < 0.05 ? 0 : Math.max(0, 20 - drip - peel - mud - touch), drip, peel, mud, touch };
}

/** 看整台車打分數。漆：蓋住多少、厚度勻不勻、乾不乾淨；改裝：切口、黏合、輪子。沒動過的項目不算 */
export function gradeOf(it: Item, wantRough = false): Mark {
  const p = it.paint, m = it.mod, c = it.craft, rows: [string, string][] = [], loss: [Flaw, number][] = [['none', 1.5]], pc = (v: number) => `${Math.round(v * 100)}%`; let got = 0, full = 0, cover = 0, even = 0, clean = 0;
  // 出廠就有漆的車，只補一小塊不算重噴
  if (p && (isBare(it) ? p.cover > 0.01 : p.cover > 0.35)) {
    const marks = paintMarks(p, it.drips, it.prints, wantRough), { drip, peel, mud, touch } = marks; ({ cover, even, clean } = marks);
    full += 100; got += cover + even + clean; const bare = 45 - cover, off = 35 - even;
    loss.push([p.cover < 0.93 ? 'bare' : 'thin', bare + (p.cover < 0.7 ? off : 0)], [p.thick > p.thin ? 'thick' : 'thin', off], ['drip', drip], ['peel', peel], ['muddy', mud], ['print', touch]);
    rows.push([tx.cover, tx.row(pc(p.cover), `${Math.round(cover)}/45`)], [tx.even, tx.row(p.thin + p.thick < 0.02 ? tx.evenOk : tx.off(pc(p.thin), pc(p.thick)), `${Math.round(even)}/35`)], [tx.clean, tx.row(it.drips ? tx.runs(it.drips) : p.muddy > 0.05 ? tx.muddy : p.peel > 0.1 && !wantRough ? tx.peel : it.prints ? tx.prints(it.prints) : tx.noRuns, `${Math.round(clean)}/20`)]);
  }
  if (m && c && m.did.wing) {
    const raw = isBare(it) && !it.painted ? 0 : c.bare, cut = 25 * c.cut, scar = 15 * raw, haze = 12 * c.haze, bent = 14 * c.crooked; full += 60; got += Math.max(0, 40 - cut - scar) + Math.max(0, 20 - haze - bent); loss.push(['cut', cut], ['scar', scar], ['haze', haze], ['crooked', bent]);
    rows.push([tx.cut, tx.row(raw > 0.12 ? tx.bare : c.cut > 0.12 ? tx.rough : tx.flat, `${Math.round(Math.max(0, 40 - cut - scar))}/40`)]); if (m.wing) rows.push([tx.bond, tx.row(c.haze > 0.15 ? tx.haze : c.crooked > 0.15 ? tx.crooked : tx.neat, `${Math.round(Math.max(0, 20 - haze - bent))}/20`)]);
  }
  if (m && c && m.did.wheels) { const slip = 8 * c.slip, rub = c.rub ? 22 : 0; full += 30; got += 30 - slip - rub; loss.push(['slip', slip], ['rub', rub]); rows.push([tx.wheels, tx.row(c.rub ? tx.rub : tx.smooth, `${Math.round(30 - slip - rub)}/30`)]); }
  if (m?.did.kit) { full += 10; got += 10; rows.push([tx.kit, tx.row(tx.fitted, '10/10')]); }
  if (it.decals.length) { const air = it.decals.reduce((a, d) => a + d.air, 0) / it.decals.length, naked = it.painted && it.decals.some((d) => d.coat < 0); full += 10; got += 10 - 5 * Math.min(1, air * 2) - (naked ? 2 : 0); rows.push([tx.decal, tx.row(air > 0.12 ? tx.air : naked ? tx.naked : tx.stuck, `${Math.round(10 - 5 * Math.min(1, air * 2) - (naked ? 2 : 0))}/10`)]); }
  const score = full ? Math.round((got / full) * 100) : 0, cap = p && rows[0]?.[0] === tx.cover && (it.drips || p.cover < 0.96) ? 89 : 100, s = Math.min(cap, score), grade: Grade = /* 門檻改了，text.ts 的 rule 和說明也要改 */ s >= 90 ? 'S' : s >= 75 ? 'A' : s >= 55 ? 'B' : 'C';
  const flaw = grade === 'S' ? 'none' : loss.reduce((a, b) => (b[1] > a[1] ? b : a))[0], pool = QUIPS[flaw].filter((q) => q !== lastQuip); lastQuip = pool[Math.floor(Math.random() * pool.length)];
  return { grade, score: s, quip: full ? lastQuip : tx.idle, flaw, rows, cover: Math.round(cover), even: Math.round(even), clean: Math.round(clean), tip: loss.filter((q) => q[0] !== 'none' && q[1] > 1.5 && (full ? 1 : 0)).sort((a, b) => b[1] - a[1]).slice(0, 2).map((q) => FIX[q[0]]) };
}
