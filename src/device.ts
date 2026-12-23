/** 玩家現在用手指、筆還是滑鼠。提示文字、游標跟著換 */
export type Hand = 'touch' | 'pen' | 'mouse';
let hand: Hand = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'; const heard: (() => void)[] = [];
export const handNow = () => hand;
/** 換了一種操作方式時通知 */
export const onHand = (f: () => void) => { heard.push(f); };
export function sawPointer(type: string) { const h: Hand = type === 'mouse' ? 'mouse' : type === 'pen' ? 'pen' : 'touch'; if (h === hand) return; hand = h; document.body.dataset.hand = h; for (const f of heard) f(); }
document.body.dataset.hand = hand;
for (const k of ['pointerdown', 'pointermove'] as const) addEventListener(k, (e) => sawPointer(e.pointerType), { capture: true, passive: true });
/** 句子裡的 [放大]、[轉車] 換成這個裝置的說法 */
const WORDS: Record<string, [touch: string, mouse: string]> = {
  放大: ['兩指放大', '滾輪放大'], 轉車: ['拖空白處轉車', '按住右鍵拖就能轉車'], 手指: ['手指', '滑鼠'],
  噴漆鍵盤: ['', '鍵盤：左右鍵轉車，上下鍵換距離，0 看整台，數字鍵換漆。'],
};
export const say = (s: string) => s.replace(/\[(.+?)\]/g, (all, k: string) => (k === '手指' && hand === 'pen' ? '筆尖' : WORDS[k]?.[hand === 'mouse' ? 1 : 0] ?? all));
