import { tuning } from './tuning';

export type Grade = 'S' | 'A' | 'B' | 'C';
type Flaw = 'bare' | 'thin' | 'thick' | 'drip' | 'peel' | 'none';
export interface Review { grade: Grade; score: number; cover: number; even: number; clean: number; drips: number; quip: string; flaw: Flaw }

/** 模型店老闆的評語：每種缺點五句 */
const QUIPS: Record<Flaw, string[]> = {
  bare: [
    '你是噴漆，還是在幫它留胎記？',
    '沒噴到的地方，是限定版配色嗎？',
    '底色露成這樣，客人會以為在打折。',
    '轉過去看看，另一面還在等你。',
    '這叫半成品，我店裡擺在角落那種。',
  ],
  thin: [
    '漆這麼薄，你是用想的在噴？',
    '透成這樣，底材都不好意思了。',
    '省漆我懂，但也不用省到這樣。',
    '再補一層會怎樣？漆又不會咬你。',
    '遠看有色，近看像還沒開工。',
  ],
  thick: [
    '漆厚到縫線都快填平了。',
    '你這不是上漆，是裹麵衣。',
    '同一塊噴這麼久，你在等公車？',
    '厚成這樣，比例都變 1:63 了。',
    '手要動，漆才會勻，這是第一課。',
  ],
  drip: [
    '流成這樣，要不要順便放個碗接？',
    '這垂流有層次，可惜沒人要這種層次。',
    '停在原地噴，漆當然往下跑。',
    '我看過蠟燭，流得都比這台整齊。',
    '等它乾再噴，這句我一天講八次。',
  ],
  peel: [
    '這表面，剝開應該還有果肉。',
    '噴那麼遠，你是怕車咬你？',
    '摸起來像橘子，聞起來像白工。',
    '靠近一點，漆在半路就乾了。',
    '要噴砂質感可以，但你不是故意的吧。',
  ],
  none: [
    '嗯，這台我可以放櫥窗。',
    '挑不出毛病，害我有點不習慣。',
    '你是不是偷偷練過？老實講。',
    '這漆面，我出價你別笑。',
    '可以，下次來我店裡幫忙。',
  ],
};
let lastQuip = '';

/**
 * film：漆膜貼圖讀回值（RGBA = 厚度、濕度、橘皮、垂流）；
 * points：車身上依面積均勻撒的點在貼圖裡的位置，所以直接數點就是面積加權。
 */
export function judge(film: Float32Array, points: number[], drips: number): Review {
  let covered = 0, good = 0, thin = 0, thick = 0, peel = 0, hazy = 0; // hazy：有噴到但不到 0.6
  for (const o of points) {
    const t = film[o];
    if (t >= 0.6) { covered++; peel += film[o + 2]; } else if (t >= 0.1) hazy++;
    if (t >= 0.7 && t <= 1.4) good++; else if (t > 1.4) thick++; else if (t >= 0.1) thin++;
  }
  const n = points.length || 1, cov = covered / n, share = good / n, rough = covered ? peel / covered : 0;
  // 滿分不要求 100%：縫隙和轉折處本來就噴不滿
  const cover = 45 * Math.min(1, cov / tuning.fullCover), even = 35 * Math.min(1, share / tuning.fullEven);
  const dripLoss = Math.min(20, drips * tuning.dripPenalty), peelLoss = Math.min(20, rough * 16);
  const clean = cov < 0.05 ? 0 : Math.max(0, 20 - dripLoss - peelLoss);
  let score = Math.round(cover + even + clean);
  // 有把整台蓋滿，再亂也有 B
  if (cov >= tuning.mercyCover) score = Math.max(score, 60);

  const evenLoss = 35 - even;
  const losses: [Flaw, number][] = [[hazy / n > 1 - cov - hazy / n ? 'thin' : 'bare', 45 - cover], [thick > thin ? 'thick' : 'thin', evenLoss], ['drip', dripLoss], ['peel', peelLoss]];
  // 一大片沒噴時均勻度也會掉分，但真正的毛病是沒噴到
  if (cov < 0.6) losses[0][1] += evenLoss;
  const [flaw, loss] = losses.reduce((a, b) => (b[1] > a[1] ? b : a));
  const grade: Grade = score >= 90 ? 'S' : score >= 78 ? 'A' : score >= 60 ? 'B' : 'C';
  const kind: Flaw = grade === 'S' || loss < 3 ? 'none' : flaw;
  const pool = QUIPS[kind].filter((q) => q !== lastQuip);
  lastQuip = pool[Math.floor(Math.random() * pool.length)];
  return { grade, score, cover: Math.round(cover), even: Math.round(even), clean: Math.round(clean), drips, quip: lastQuip, flaw: kind };
}
