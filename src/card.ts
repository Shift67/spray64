import type { Grade } from './review';
import { TEXT } from './text';

export const CARD = { w: 1080, h: 1350, photo: 1010 };
const FONT = '-apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

/** 成品圖：上面是車的特寫，下面黑底放車名、等級、短評 */
export function drawCard(photo: HTMLCanvasElement, r: { grade: Grade; quip: string; score: number }, car: string): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = CARD.w; c.height = CARD.h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0908'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(photo, 0, 0, CARD.w, CARD.photo);
  g.fillStyle = '#E5381B'; g.fillRect(0, CARD.photo, CARD.w, 6);

  g.textBaseline = 'alphabetic';
  g.textAlign = 'right'; g.font = `800 260px ${FONT}`;
  g.fillText(r.grade, CARD.w - 64, 1262);
  const room = CARD.w - 64 - g.measureText(r.grade).width - 48 - 64;

  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `700 68px ${FONT}`;
  g.fillText(car, 64, 1118, room);
  g.font = `400 38px ${FONT}`; g.fillStyle = '#ddd';
  let line = '', y = 1190;
  for (const ch of r.quip) {
    // 標點不放行首
    if (g.measureText(line + ch).width > room && !/[，。？！]/.test(ch)) { g.fillText(line, 64, y); line = ''; y += 54; }
    line += ch;
  }
  g.fillText(line, 64, y);
  g.font = `400 28px ${FONT}`; g.fillStyle = '#999';
  g.fillText(TEXT.review.row(TEXT.review.score(r.score), TEXT.name), 64, 1306);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error(TEXT.fatal.card))), 'image/png'));
}

/** 手機叫出分享選單（可以直接存到相簿），其他情況下載 */
export async function saveCard(blob: Blob, grade: string, car: string) {
  const name = `${car.replace(/\s+/g, '-')}-${grade}.png`, file = new File([blob], name, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if ((e as Error).name === 'AbortError') return; } // 自己取消就算了；其他錯誤改用下載
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
