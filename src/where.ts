/** 玩家在哪裡打開這個網頁：手機 App 裡的小瀏覽器、主畫面、Safari。只用來決定要不要提醒存檔的事 */
const ua = navigator.userAgent;
/** iPhone、iPad（iPad 會說自己是 Mac，但 Mac 沒有觸控螢幕） */
export const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
/** 加到主畫面後打開的 */
export const homeApp = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** Threads、LINE、Instagram 這類 App 裡面打開的：進度跟平常用的瀏覽器分開存 */
export const inApp = !homeApp && (/\bLine\/|FBAN|FBAV|FB_IAB|FBIOS|Instagram|Barcelona|Threads|MicroMessenger|TikTok|musical_ly|Bytedance|Snapchat|LinkedInApp|Twitter|; wv\)/i.test(ua) || (apple && !/Safari\//.test(ua)));
/** Safari（iPhone、iPad 上的每個瀏覽器底層都是它）：一週沒互動的網站，資料可能被清掉 */
export const safari = apple || (/Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/.test(ua));

type Full = { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
const page = document as Document & Full, root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
/** iPad 的 Safari 全螢幕時手指往下滑就會退出，噴漆會一直跳掉，所以 iPad 不給這個按鈕 */
export const canFull = !apple && !homeApp && !!(page.fullscreenEnabled || page.webkitFullscreenEnabled);
export const isFull = () => !!(page.fullscreenElement || page.webkitFullscreenElement);
export function toggleFull() {
  try { if (isFull()) void (page.exitFullscreen ? page.exitFullscreen() : page.webkitExitFullscreen?.()); else void (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}) : root.webkitRequestFullscreen?.()); } catch { /* 瀏覽器不肯就算了 */ }
}
