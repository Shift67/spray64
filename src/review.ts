import { isBare } from './garage';
import type { Item } from './save';
import { FIX } from './guide';
import { tuning } from './tuning';

export type Grade = 'S' | 'A' | 'B' | 'C';
type Flaw = 'bare' | 'thin' | 'thick' | 'drip' | 'peel' | 'muddy' | 'cut' | 'scar' | 'print' | 'haze' | 'crooked' | 'slip' | 'rub' | 'none';

/** 模型店老闆的評語：每種缺點五句 */
const QUIPS: Record<Flaw, string[]> = {
  bare: ['你是噴漆，還是在幫它留胎記？', '沒噴到的地方，是限定版配色嗎？', '底色露成這樣，客人會以為在打折。', '轉過去看看，另一面還在等你。', '這叫半成品，我店裡擺在角落那種。'],
  thin: ['漆這麼薄，你是用想的在噴？', '透成這樣，底材都不好意思了。', '省漆我懂，但也不用省到這樣。', '再補一層會怎樣？漆又不會咬你。', '遠看有色，近看像還沒開工。'],
  thick: ['漆厚到縫線都快填平了。', '你這不是上漆，是裹麵衣。', '同一塊噴這麼久，你在等公車？', '厚成這樣，比例都變 1:63 了。', '手要動，漆才會勻，這是第一課。'],
  drip: ['流成這樣，要不要順便放個碗接？', '這垂流有層次，可惜沒人要這種層次。', '停在原地噴，漆當然往下跑。', '我看過蠟燭，流得都比這台整齊。', '等它乾再噴，這句我一天講八次。'],
  peel: ['這表面，剝開應該還有果肉。', '噴那麼遠，你是怕車咬你？', '摸起來像橘子，聞起來像白工。', '靠近一點，漆在半路就乾了。', '要噴砂質感可以，但你不是故意的吧。'],
  muddy: ['兩個顏色在打架，兩個都輸了。', '這顏色我叫不出名字，也不想叫。', '換色之前，等它乾一下好嗎？', '混成這樣，水彩老師會很難過。', '交界糊成一片，膠帶是拿來看的嗎？'],
  print: ['這指紋很清楚，警察會喜歡。', '漆沒乾就去摸，你是忍不住嗎？', '車門上那一圈圈，是你的簽名？', '再等三秒會怎樣？現在永遠留著了。', '我認得出這是大拇指，左手的。'],
  cut: ['這切口，你是用牙齒咬的？', '鋸歪沒關係，磨平就好，但你也沒磨。', '尾翼底下藏了一座小山，我摸到了。', '補土買了要用，不是買來供著。', '這條疤留著，是想讓它講故事？'],
  scar: ['磨完忘了補漆，金屬在跟我打招呼。', '那塊露底的，你是打算下次再說？', '磨得很平，然後呢？漆呢？', '露一塊銀色，是想假裝碰撞事故？', '補漆就差那一下，可惜。'],
  haze: ['白霧成這樣，是在車尾煮火鍋嗎？', '3 秒膠一滴就夠，你擠了一餐。', '膠比尾翼還搶眼，恭喜。', '溢出來的膠，磨一下會死嗎？', '遠看以為發霉，近看是你的手藝。'],
  crooked: ['尾翼歪這樣，過彎會自己轉回去。', '你黏的時候，是不是有人叫你？', '左右不對稱，是最新的空力學嗎？', '歪一點點也是歪，我量過了。', '黏之前退後看一眼，不用錢。'],
  slip: ['螺絲頭被你磨到快變圓的。', '起子要對準，不是用猜的。', '滑這麼多次，螺絲都認識你了。', '喀喀喀的，我以為店裡有老鼠。', '再滑幾次，就要請出鑽頭了。'],
  rub: ['輪子轉不動，是要擺著當雕像？', '輪胎一直在磨，你沒聽到嗎？', '推一下就停，很省油。', '輪子選太大，輪拱在哭。', '內側刮成這樣，墊片一片才多少。'],
  none: ['嗯，這台我可以放櫥窗。', '挑不出毛病，害我有點不習慣。', '你是不是偷偷練過？老實講。', '看不出來是改的，這句是稱讚。', '好啦，這台我承認。'],
};
let lastQuip = '';
/** v 從 lo 到 hi 換算成 0..1 */
const ramp = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
export interface Mark { grade: Grade; score: number; quip: string; flaw: Flaw; rows: [string, string][]; cover: number; even: number; clean: number; /** 扣最多的一兩項，下次怎麼改 */ tip: string[] }

/** 看整台車打分數。漆：蓋住多少、厚度勻不勻、乾不乾淨；改裝：切口、黏合、輪子。沒動過的項目不算 */
export function gradeOf(it: Item, wantRough = false): Mark {
  const p = it.paint, m = it.mod, c = it.craft, rows: [string, string][] = [], loss: [Flaw, number][] = [['none', 1.5]], pc = (v: number) => `${Math.round(v * 100)}%`; let got = 0, full = 0, cover = 0, even = 0, clean = 0;
  // 出廠就有漆的車，只補一小塊不算重噴
  if (p && (isBare(it) ? p.cover > 0.01 : p.cover > 0.35)) {
    const good = 1 - p.thin - p.thick; cover = 45 * ramp(p.cover, tuning.coverFrom, tuning.coverFull); even = 35 * ramp(good, tuning.evenFrom, tuning.evenFull) ** tuning.evenCurve;
    const drip = Math.min(20, it.drips * tuning.dripPenalty), peel = wantRough ? 0 : Math.min(20, p.peel * tuning.peelPenalty), mud = Math.min(20, p.muddy * tuning.muddyPenalty), touch = Math.min(8, (it.prints ?? 0) * tuning.printPenalty); clean = Math.max(0, 20 - drip - peel - mud - touch);
    if (p.cover < 0.05) clean = 0;
    full += 100; got += cover + even + clean; const bare = 45 - cover, off = 35 - even;
    loss.push([p.cover < 0.93 ? 'bare' : 'thin', bare + (p.cover < 0.7 ? off : 0)], [p.thick > p.thin ? 'thick' : 'thin', off], ['drip', drip], ['peel', peel], ['muddy', mud], ['print', touch]);
    rows.push(['蓋住的面積', `${pc(p.cover)}　${Math.round(cover)}/45`], ['漆的厚度', `${p.thin + p.thick < 0.02 ? '很勻' : `太薄 ${pc(p.thin)}・太厚 ${pc(p.thick)}`}　${Math.round(even)}/35`], ['乾淨', `${it.drips ? `流漆 ${it.drips} 道` : p.muddy > 0.05 ? '混色' : p.peel > 0.1 && !wantRough ? '橘皮' : it.prints ? `指紋 ${it.prints} 個` : '沒流漆'}　${Math.round(clean)}/20`]);
  }
  if (m && c && m.did.wing) {
    const raw = isBare(it) && !it.painted ? 0 : c.bare, cut = 25 * c.cut, scar = 15 * raw, haze = 12 * c.haze, bent = 14 * c.crooked; full += 60; got += Math.max(0, 40 - cut - scar) + Math.max(0, 20 - haze - bent); loss.push(['cut', cut], ['scar', scar], ['haze', haze], ['crooked', bent]);
    rows.push(['切口', `${raw > 0.12 ? '還露著金屬' : c.cut > 0.12 ? '不平' : '平整'}　${Math.round(Math.max(0, 40 - cut - scar))}/40`]); if (m.wing) rows.push(['黏合', `${c.haze > 0.15 ? '有白霧' : c.crooked > 0.15 ? '有點歪' : '乾淨'}　${Math.round(Math.max(0, 20 - haze - bent))}/20`]);
  }
  if (m && c && m.did.wheels) { const slip = 8 * c.slip, rub = c.rub ? 22 : 0; full += 30; got += 30 - slip - rub; loss.push(['slip', slip], ['rub', rub]); rows.push(['輪子', `${c.rub ? '會磨到' : '轉得順'}　${Math.round(30 - slip - rub)}/30`]); }
  if (m?.did.kit) { full += 10; got += 10; rows.push(['套件', '裝好了　10/10']); }
  if (it.decals.length) { const air = it.decals.reduce((a, d) => a + d.air, 0) / it.decals.length, naked = it.painted && it.decals.some((d) => d.coat < 0); full += 10; got += 10 - 5 * Math.min(1, air * 2) - (naked ? 2 : 0); rows.push(['水貼', `${air > 0.12 ? '有氣泡' : naked ? '沒上金油' : '服貼'}　${Math.round(10 - 5 * Math.min(1, air * 2) - (naked ? 2 : 0))}/10`]); }
  const score = full ? Math.round((got / full) * 100) : 0, cap = p && rows[0]?.[0] === '蓋住的面積' && (it.drips || p.cover < 0.96) ? 89 : 100, s = Math.min(cap, score), grade: Grade = s >= 90 ? 'S' : s >= 75 ? 'A' : s >= 55 ? 'B' : 'C';
  const flaw = grade === 'S' ? 'none' : loss.reduce((a, b) => (b[1] > a[1] ? b : a))[0], pool = QUIPS[flaw].filter((q) => q !== lastQuip); lastQuip = pool[Math.floor(Math.random() * pool.length)];
  return { grade, score: s, quip: full ? lastQuip : '還沒動手，就想聽評語？', flaw, rows, cover: Math.round(cover), even: Math.round(even), clean: Math.round(clean), tip: loss.filter((q) => q[0] !== 'none' && q[1] > 1.5 && (full ? 1 : 0)).sort((a, b) => b[1] - a[1]).slice(0, 2).map((q) => FIX[q[0]]) };
}
