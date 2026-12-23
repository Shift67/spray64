import { CAN, CANS } from './cans';
import { ECONOMY, give, priceOf } from './economy';
import { FACTORY, STOCK_TINT, freshKey, newItem } from './garage';
import { DECALS } from './decals';
import { CARS, PART_NAMES } from './names';
import { KITS } from './mod/parts';
import { gradeOf, type Grade } from './review';
import { TEXT } from './text';
import { save, type Item } from './save';

/** 紙條上的一項。car：這箱的第幾台 */
export interface Task { car: number; kind: 'paint' | 'coat' | 'wheels' | 'wing' | 'nowing' | 'kit' | 'decal' | 'fix' | 'rough'; id: string }
export interface Order {
  id: number; tpl: string; who: string; title: string; letter: string; tasks: Task[]; pay: number;
  /** 箱子裡附的零件、漆 */
  gave: Record<string, number>;
  /** 還沒接的時候先寫車款；接了之後是車的編號 */
  models: string[]; tints: string[]; cars: string[]; faults: (string | null)[];
  /** mail 還在信箱、box 正在開箱、work 在桌上 */
  state: 'mail' | 'box' | 'work'; step: number;
  pack: 'bubble' | 'news' | 'mag'; card: ('box' | 'blister')[]; no: number[];
  /** 美工刀劃太深，刮到盒子 */
  nick: boolean; oldBack: boolean;
  /** 新手的第一張：沒有盒子，車殼已經拆好了，割開膠帶拿出來就能噴 */
  bare?: boolean;
}
const tx = TEXT.todo, bill = TEXT.bill, hub = TEXT.hub; let last = ''; const rnd = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const COLORS = () => CANS.filter((c) => c.kind === 'solid' && c.sheen === 1 && c.metal < 0.4).map((c) => c.id);
interface Tpl { id: string; from: number; pay: number; make(car: string): { tasks: Omit<Task, 'car'>[]; own?: string[]; fault?: string; cars?: number; tint?: string } }
/** 十二種委託，標題和紙條上的話在 text.ts。from：交過幾張單之後才會隨機出現。前幾張固定照 LESSONS 的順序，一次只多教一樣 */
const TPL: Tpl[] = [
  { id: 'repaint', from: 4, pay: 170, make: () => ({ tasks: [{ kind: 'paint', id: rnd(COLORS()) }] }) },
  { id: 'rims', from: 3, pay: 130, make: () => ({ tasks: [{ kind: 'wheels', id: rnd(['mesh', 'eight', 'ten', 'snow', 'tri', 'steel']) }] }) },
  { id: 'fix', from: 4, pay: 150, make: () => { const f = rnd(['bent', 'fluff', 'arch', 'side']); return { tasks: [{ kind: 'fix', id: 'wheels' }], fault: f, own: f === 'bent' ? ['mesh'] : [] }; } },
  { id: 'wing', from: 5, pay: 230, make: () => ({ tasks: [{ kind: 'wing', id: rnd(['gt', 'duck', 'swan', 'low', 'twin']) }] }) },
  { id: 'decal', from: 2, pay: 110, make: () => ({ tasks: [{ kind: 'decal', id: rnd(Object.keys(DECALS)) }] }) },
  { id: 'matte', from: 6, pay: 230, make: () => ({ tasks: [{ kind: 'paint', id: rnd(COLORS()) }, { kind: 'coat', id: 'flat' }] }) },
  { id: 'sleeper', from: 5, pay: 190, make: () => ({ tasks: [{ kind: 'nowing', id: '' }, { kind: 'wheels', id: 'steel' }] }) },
  { id: 'aero', from: 6, pay: 330, make: () => { const r = Math.random() < 0.5 ? 'S' : 'R'; return { tasks: ['front', 'rear', 'skirt'].map((q) => ({ kind: 'kit' as const, id: q + r })) }; } },
  { id: 'race', from: 6, pay: 340, make: () => ({ tasks: [{ kind: 'paint', id: rnd(['white', 'red', 'yellow', 'sky']) }, { kind: 'decal', id: rnd(['no64', 'no07']) }, { kind: 'coat', id: 'gloss' }] }) },
  { id: 'rough', from: 6, pay: 220, make: () => ({ tasks: [{ kind: 'paint', id: rnd(['red', 'black', 'orange']) }, { kind: 'rough', id: '' }] }) },
  { id: 'pair', from: 7, pay: 420, make: () => ({ cars: 2, tasks: [{ kind: 'paint', id: rnd(COLORS()) }, { kind: 'wheels', id: rnd(['ten', 'snow', 'mesh', 'split']) }] }) },
  { id: 'full', from: 8, pay: 620, make: () => ({ tasks: [{ kind: 'paint', id: rnd(['gun', 'mblue', 'bronze', 'purple', 'forest']) }, { kind: 'wheels', id: rnd(['splitB', 'lock', 'fan', 'meshS']) }, { kind: 'wing', id: rnd(['swan', 'twin', 'gt']) }, { kind: 'kit', id: 'frontR' }] }) },
];
export const TEMPLATES = TPL.map((t) => t.id);
/** 前幾張單教什麼：只噴漆 → 拆包裝、貼水貼 → 拆底盤換輪框 → 推玻璃、整台噴 → 鋸尾翼 → 消光金油 */
const LESSONS = ['repaint', 'decal', 'rims', 'repaint', 'wing', 'matte'];
/** full：材料全部附齊，窮光蛋也做得了。lesson：教學用的，不選素金屬車（要先上底漆），才不會一次多教一樣 */
export function makeOrder(full: boolean, id?: string, lesson = false): Order {
  const pool = TPL.filter((t) => (id ? t.id === id : t.from <= save.done && t.id !== last && !save.orders.some((o) => o.tpl === t.id))), t = rnd(pool.length ? pool : TPL.filter((q) => q.from <= Math.max(2, save.done))); last = t.id;
  // 沒有尾翼的車不會有人要拆尾翼
  const noWing = ['tofu', 'kuma', 'cuneo', 'mikan'], all = CARS.filter((c) => !c.file && !(t.id === 'sleeper' && noWing.includes(c.id))).map((c) => c.id), first = rnd(all), q = t.make(first), n = q.cars ?? 1, models = Array.from({ length: n }, (_, i) => (i ? rnd(all) : first));
  const tasks = models.flatMap((_, car) => q.tasks.map((k) => ({ ...k, car }))), gave: Record<string, number> = {};
  for (const k of tasks) if ((PART_NAMES[k.id] || DECALS[k.id]) && (full || Math.random() < 0.4)) gave[k.id] = (gave[k.id] ?? 0) + 1; else if (CAN[k.id] && !gave[k.id] && (full || Math.random() < 0.3)) gave[k.id] = n;
  for (const k of q.own ?? []) gave[k] = 1;
  const paints = tasks.filter((k) => k.kind === 'paint').map((k) => k.id), tints = models.map(() => rnd((lesson ? ['silver', 'white'] : ['zinc', 'zinc', 'silver', 'white', 'faded', 'green']).filter((c) => !paints.includes(c))));
  return { id: save.seed++, tpl: t.id, who: rnd(TEXT.who), title: TEXT.orders[t.id].title, letter: rnd(TEXT.orders[t.id].letter), tasks, pay: Math.round((t.pay * (0.9 + Math.random() * 0.25)) / 5) * 5, gave, models, tints: models.map((m, i) => (paints.length ? tints[i] : STOCK_TINT[m] ?? rnd(['silver', 'red', 'white', 'blue', 'green']))), cars: [], faults: models.map(() => q.fault ?? null), state: 'mail', step: 0, pack: rnd(['bubble', 'news', 'mag']), card: models.map(() => (Math.random() < 0.62 ? 'box' : 'blister')), no: models.map(() => save.box++), nick: false, oldBack: Math.random() < 0.3 && tasks.some((k) => k.kind === 'wheels') };
}
/** 新手的第一張：車殼已經拆好了，割開膠帶拿出來就能噴，噴一個顏色就收工 */
function firstOrder(): Order {
  const o = makeOrder(true, 'repaint', true), can = rnd(['red', 'sky', 'orange']);
  return { ...o, title: TEXT.orders.first.title, letter: rnd(TEXT.orders.first.letter), models: ['mikan'], tints: ['white'], faults: [null], card: ['box'], no: [o.no[0]], tasks: [{ car: 0, kind: 'paint', id: can }], gave: { [can]: 1 }, bare: true };
}
/** 信箱永遠有單，而且至少一張不用自己出材料 */
export function refill() {
  const mail = () => save.orders.filter((o) => o.state === 'mail'), lesson = LESSONS[save.done]; if (lesson && active()) return; // 教學的時候一次做一張
  if (!save.done) { if (!mail().some((o) => o.bare)) save.orders = [firstOrder()]; return; }
  if (lesson && !mail().some((o) => o.tpl === lesson && isFull(o))) save.orders.unshift(makeOrder(true, lesson, true)); else if (!mail().some(isFull)) save.orders.push(makeOrder(true));
  const known = TPL.filter((t) => t.from <= save.done).length, want = Math.min(ECONOMY.mailbox, 1 + known); while (save.orders.filter((o) => o.state === 'mail').length < want) save.orders.push(makeOrder(false));
  while (save.orders.filter((o) => o.state === 'mail').length > ECONOMY.mailbox) save.orders.splice(save.orders.findIndex((o) => o.state === 'mail' && !isFull(o)), 1);
}
export const isFull = (o: Order) => o.tasks.every((k) => !k.id || k.id === 'wheels' || (o.gave[k.id] ?? 0) > 0);
export const active = () => save.orders.find((o) => o.state !== 'mail');
export function accept(o: Order) {
  o.state = 'box'; o.step = 0;
  o.cars = o.models.map((m, i) => { const key = freshKey(), it = newItem(m, FACTORY[o.tints[i]] ? o.tints[i] : 'zinc', String(o.id)); (it as Item & { fault?: string }).fault = o.faults[i] ?? undefined; save.items[key] = it; if (o.bare) it.stripped = true; return key; });
}
/** 開箱拿出來的零件先放進倉庫 */
export function unpack(o: Order) { if (o.state !== 'box') return; for (const [id, n] of Object.entries(o.gave)) give(id, n); o.state = 'work'; }

// ---------- 做到了嗎 ----------
export function done(o: Order, k: Task) {
  const it = save.items[o.cars[k.car]], p = it?.paint, m = it?.mod; if (!it) return false;
  if (k.kind === 'paint') return !!p && (p.mix[k.id] ?? 0) > 0.6 && p.cover > 0.6;
  if (k.kind === 'coat') return !!p && p.clear > 0.55 && p.coat === k.id;
  if (k.kind === 'rough') return !!p && p.peel > 0.45;
  if (k.kind === 'decal') return it.decals.some((d) => d.id === k.id);
  if (!m) return false;
  if (k.kind === 'wheels') return m.axles[0] === k.id && m.axles[1] === k.id;
  if (k.kind === 'wing') return m.wing === k.id;
  if (k.kind === 'nowing') return !m.wing;
  if (k.kind === 'kit') return m.kits[KITS[k.id].slot] === k.id;
  return !!it.craft && !it.craft.rub; // 修好 = 四個輪子都轉得順
}
export function describe(k: Task) {
  const name = CAN[k.id]?.name ?? DECALS[k.id]?.name ?? PART_NAMES[k.id] ?? '';
  return TEXT.tasks[k.kind](name);
}
/** 這台車接下來該做什麼。go：工作桌上要亮起來的按鈕；can：噴漆間要拿的罐子 */
export interface Todo { /** 這台還沒做的有哪幾種 */ left: Task['kind'][]; title: string; text: string; tip: string; go: string[]; can?: string; kind?: Task['kind'] }
const ORDER: Task['kind'][] = ['fix', 'wheels', 'nowing', 'wing', 'kit', 'paint', 'rough', 'decal', 'coat'];
/** painted：噴漆間裡看到顏色已經噴滿了，還沒寫進存檔 */
export function todo(o: Order, key: string, painted = false): Todo {
  const car = o.cars.indexOf(key), left = o.tasks.filter((k) => !done(o, k) && !(painted && k.kind === 'paint' && o.cars[k.car] === key)), mine = left.filter((k) => k.car === car).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)), k = mine[0], title = tx.left(o.who, left.length), wing = save.items[key]?.mod?.wing;
  if (!k) return left.length ? { left: [], title, text: tx.other, tip: tx.otherTip, go: [] } : { left: [], title: tx.title(o.who), text: tx.all, tip: tx.allTip, go: [hub.deliver] };
  const go = { fix: [hub.flick], wheels: [hub.rims], nowing: [hub.saw], wing: [wing ? hub.saw : hub.wing], kit: [hub.kits], decal: [hub.decal] }[k.kind as 'fix'] ?? [hub.paint];
  const tip = k.kind === 'wing' && wing ? tx.sawFirst : tx.tip[k.kind];
  return { left: mine.map((q) => q.kind), title, text: tx.next(describe(k)), tip, go, can: k.kind === 'paint' || k.kind === 'coat' ? k.id : undefined, kind: k.kind };
}
export interface Bill { tip: string[]; grade: Grade; score: number; rows: [string, string][]; total: number; quip: string; missed: string[]; money: number }
/** 結帳。工錢 × 品質 + 自己出的材料 + 小費 - 沒裝上去的零件 */
export function settle(o: Order): Bill {
  const ok = o.tasks.map((k) => done(o, k)), share = ok.filter(Boolean).length / o.tasks.length, scores = o.cars.map((c) => gradeOf(save.items[c], o.tpl === 'rough').score), work = scores.reduce((a, b) => a + b, 0) / scores.length;
  const score = Math.round(work * (0.35 + 0.65 * share)), grade: Grade = share < 1 ? (score >= 60 ? 'B' : 'C') : score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 55 ? 'B' : 'C';
  const labour = Math.round(o.pay * share * (ECONOMY.worst + (1 - ECONOMY.worst) * (work / 100)));
  let mine = 0, fine = 0; const left = { ...o.gave };
  o.tasks.forEach((k, i) => { const p = priceOf(k.id); if (!p) return; if ((left[k.id] ?? 0) > 0) { left[k.id]--; if (!ok[i]) fine += p * ECONOMY.keepFine; } else if (ok[i]) mine += p * ECONOMY.material; });
  const tip = grade === 'S' ? o.pay * ECONOMY.tipS : grade === 'A' ? o.pay * ECONOMY.tipA : 0, kept = o.oldBack && o.cars.some((c) => save.items[c].keepOld), old = kept ? 30 : 0;
  const total = Math.max(0, Math.round(labour + mine + tip - fine - old)), rows: [string, string][] = [[bill.labour, `${labour}`]];
  if (mine) rows.push([bill.material, `${Math.round(mine)}`]); if (tip) rows.push([bill.tip, `${Math.round(tip)}`]); if (fine) rows.push([bill.fine, `-${Math.round(fine)}`]); if (old) rows.push([bill.old, `-${old}`]);
  const missed = o.tasks.filter((_, i) => !ok[i]).map(describe), quip = missed.length ? bill.missed(bill.inner(bill.short(missed[0]))) : o.nick && Math.random() < 0.5 ? bill.nick : rnd(grade === 'S' ? bill.happy : grade === 'C' ? bill.sad : bill.fine2);
  const worst = o.cars.map((c) => gradeOf(save.items[c], o.tpl === 'rough')).sort((a, b) => a.score - b.score)[0], better = [...missed.slice(0, 2).map((m) => bill.first(bill.inner(m))), ...worst.tip].slice(0, 2);
  return { grade, score, rows, total, quip, missed, money: total, tip: better };
}
export function deliver(o: Order, b: Bill) {
  save.money += b.total; save.done++; for (const c of o.cars) { const it = save.items[c]; if (it.keepOld && it.mod?.did.wheels) give('old'); delete save.items[c]; }
  save.orders.splice(save.orders.indexOf(o), 1); if (save.bench && o.cars.includes(save.bench)) save.bench = null; if (o.cars.includes(save.car)) save.car = save.shelf[0]; refill();
}
