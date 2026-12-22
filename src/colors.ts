import * as THREE from 'three';

/** 六個顏色。metal：0 = 素色漆，接近 1 = 金屬漆。 */
export const COLORS = [
  { name: '正紅', hex: '#b80f14', metal: 0 },
  { name: '深藍', hex: '#0d2a78', metal: 0 },
  { name: '亮黃', hex: '#f2b400', metal: 0 },
  { name: '白', hex: '#e9e7e1', metal: 0 },
  { name: '黑', hex: '#0b0b0d', metal: 0 },
  { name: '銀', hex: '#b9bdc2', metal: 0.85 },
].map((c) => ({ ...c, color: new THREE.Color(c.hex) }));
