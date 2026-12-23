import type { Sound } from './sound';
import { TEXT } from './text';
import { tuning } from './tuning';

const tx = TEXT.dry;
/** 最上面那層漆乾了沒：一個詞，加一條會變短的線。乾的那一刻輕輕響一聲。噴漆間和工作桌補漆共用 */
export class DryMark {
  readonly root = document.createElement('div'); private word = document.createElement('b'); private bar = document.createElement('i'); private was = 0;
  constructor(private sound: Sound) { this.root.className = 'dry'; this.root.setAttribute('role', 'status'); this.root.append(this.word, this.bar); this.reset(); }
  /** 換一台車：還沒噴過就不顯示 */
  reset() { this.root.style.visibility = 'hidden'; this.was = 0; }
  /** left：真的還要幾秒才全乾 */
  update(left: number) {
    if (left > 0) this.root.style.visibility = ''; const text = left > 2 ? tx.wet : left > 0 ? tx.soon : tx.dry;
    if (this.word.textContent !== text) { this.word.textContent = text; this.root.dataset.state = left > 2 ? 'wet' : left > 0 ? 'soon' : 'dry'; }
    this.bar.style.setProperty('--v', String(Math.min(1, left / tuning.dryTime)));
    if (this.was > 0 && left <= 0) { this.sound.pop(620, 0.14); this.sound.pop(930, 0.1); } this.was = left;
  }
}
/** 還濕就想上金油、貼膠帶、貼水貼時說的話 */
export const stillWet = (left: number) => tx.wait(Math.ceil(left));
