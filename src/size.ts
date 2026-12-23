/**
 * 畫面多大、介面放大幾倍。
 * 手機瀏覽器的網址列會伸縮。畫布固定用網址列收起來時的高度，介面固定用網址列伸出來時還看得到的高度：
 * 兩個都不會跟著網址列變，所以畫面不會跳，按鈕也不會被瀏覽器的工具列蓋住。
 */
export const size = {
  /** 畫布（px） */
  w: innerWidth, h: innerHeight,
  /** 一定看得到的高度，按鈕、車子都排在這裡面 */
  safe: innerHeight,
  /** 介面放大幾倍：手機是 1，平板和電腦比較大（index.html 裡介面的大小都用 rem） */
  u: 1,
};
const view = document.getElementById('view')!, probe = document.getElementById('safe')!;
/** 重量一次，有變才回傳 true。只是網址列伸縮的話不會變 */
export function measureScreen() {
  const w = view.clientWidth || innerWidth, h = view.clientHeight || innerHeight, safe = Math.min(h, probe.offsetHeight || innerHeight), u = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16, same = w === size.w && h === size.h && safe === size.safe && u === size.u;
  Object.assign(size, { w, h, safe, u }); return !same;
}
measureScreen();
/** 手機上的 n px，在這個螢幕是幾 px */
export const rem = (n: number) => n * size.u;
/** 直拿：車在中間，工具在下面 */
export const upright = () => size.w / size.safe < 0.9;
/** 手機橫放：工具排在右邊 */
export const sideways = () => !upright() && size.safe < 600;
