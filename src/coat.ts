import { tuning } from './tuning';

/**
 * 這個厚度的漆，看起來蓋住了底色多少（0..1）。
 * 畫面、進度、評分都用這一條：看得到的顏色就算數，不會「看起來噴好了卻沒算」。
 */
export function opacity(film: number) {
  const s = Math.min(1, Math.max(0, film / tuning.seeThrough)), left = 1 - s * s * (3 - 2 * s);
  return 1 - left * left;
}
/** 同一條公式的著色器版本，改一邊就要改另一邊 */
export const OPACITY_GLSL = 'float coatOpacity(float film, float thin){ float left = 1. - smoothstep(0., thin, film); return 1. - left * left; }';
