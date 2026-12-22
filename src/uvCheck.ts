import type * as THREE from 'three';

/** 把車殼畫到 UV 格子上，檢查重疊與島距（只在 ?debug=1 執行）。 */
export function checkUv(geo: THREE.BufferGeometry, size = 1024) {
  const uv = geo.attributes.uv, idx = geo.index!;
  // 以共用頂點 + 相同 UV 的連通性分島
  const parent = new Int32Array(uv.count).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const byUv = new Map<string, number>();
  for (let i = 0; i < uv.count; i++) {
    const k = `${uv.getX(i).toFixed(5)},${uv.getY(i).toFixed(5)}`, j = byUv.get(k);
    if (j === undefined) byUv.set(k, i); else parent[find(i)] = find(j);
  }
  for (let t = 0; t < idx.count; t += 3) { parent[find(idx.getX(t))] = find(idx.getX(t + 1)); parent[find(idx.getX(t + 2))] = find(idx.getX(t + 1)); }

  const owner = new Int32Array(size * size).fill(-1), hits = new Uint8Array(size * size);
  let used = 0, overlap = 0, outside = 0;
  for (let t = 0; t < idx.count; t += 3) {
    const v = [0, 1, 2].map((k) => idx.getX(t + k)), island = find(v[0]);
    const [ax, bx, cx] = v.map((i) => uv.getX(i) * size), [ay, by, cy] = v.map((i) => uv.getY(i) * size);
    if (Math.min(ax, bx, cx, ay, by, cy) < 0 || Math.max(ax, bx, cx, ay, by, cy) > size) outside++;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(size - 1, Math.max(ay, by, cy)); y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(size - 1, Math.max(ax, bx, cx)); x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area, w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
        // 嚴格在三角形內才算，共用邊不會誤判
        if (w0 <= 1e-6 || w1 <= 1e-6 || 1 - w0 - w1 <= 1e-6) continue;
        const o = y * size + x;
        if (hits[o]++) overlap++; else used++;
        owner[o] = island;
      }
  }
  // 島距：每個像素往外找最近的別島像素
  let gap = 99;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const me = owner[y * size + x];
    if (me < 0) continue;
    for (let d = 1; d < Math.min(gap, 16); d++) {
      const r = x + d < size ? owner[y * size + x + d] : -1, b = y + d < size ? owner[(y + d) * size + x] : -1;
      if ((r >= 0 && r !== me) || (b >= 0 && b !== me)) gap = d;
    }
  }
  return { islands: new Set(owner.filter((i) => i >= 0)).size, overlapPx: overlap, outside, minGapPx: gap - 1, usedPercent: Math.round((used / size / size) * 100) };
}
