import * as THREE from 'three';

/** 會上漆的零件（車殼、尾翼、保桿…）打這個記號。它們的 UV 共用同一張漆膜貼圖，各佔一格 */
export const markCoat = <T extends THREE.Mesh>(m: T) => { m.userData.coat = true; return m; };
/** 噴漆時不擋漆的東西（翻起來的跳燈） */
export const GHOST = 'ghost';

/** 車殼排版只用貼圖的上面這一段，下面留給改裝件 */
export const BODY_ROOM = 0.82;
export type Slot = 'wing' | 'front' | 'rear' | 'skirt';
const S = 0.172;
/** 每個改裝位置在漆膜貼圖上的方格 [x, y, 邊長] */
export const SLOT_UV: Record<Slot, [number, number, number]> = { wing: [0.01, BODY_ROOM, S], front: [0.2, BODY_ROOM, S], rear: [0.39, BODY_ROOM, S], skirt: [0.58, BODY_ROOM, S] };
export function toSlot(g: THREE.BufferGeometry, slot: Slot) {
  const u = g.attributes.uv, [x, y, s] = SLOT_UV[slot];
  for (let i = 0; i < u.count; i++) u.setXY(i, x + u.getX(i) * s, y + u.getY(i) * s);
  return g;
}

/** 架在車身外面的東西（尾翼、輪子）：膠帶從它底下過 */
export function isLoose(o: THREE.Object3D) { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.loose) return true; return false; }
/** 把所有會上漆的零件合成一份（車殼座標）：漆膜、取樣點、垂流都只認這一份 */
export function skinOf(body: THREE.Mesh, root: THREE.Object3D) {
  const loose: [number, number][] = [];
  root.updateWorldMatrix(true, true);
  const inv = body.matrixWorld.clone().invert(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), list = [body];
  root.traverse((o) => { if (o !== body && (o as THREE.Mesh).isMesh && o.userData.coat) list.push(o as THREE.Mesh); });
  let verts = 0, corners = 0;
  const geo = (o: THREE.Mesh): THREE.BufferGeometry => o.userData.whole ?? o.geometry; // 挖了窗洞的車殼，用沒挖洞的外形算
  for (const o of list) { const g = geo(o); verts += g.attributes.position.count; corners += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(verts * 3), nrm = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), idx = new Uint32Array(corners); let at = 0, k = 0;
  for (const o of list) {
    const { position: P, normal: N, uv: U } = geo(o).attributes, I = geo(o).index; m.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, (at + i) * 3); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nrm, (at + i) * 3); uv[(at + i) * 2] = U.getX(i); uv[(at + i) * 2 + 1] = U.getY(i); }
    if (I) for (let i = 0; i < I.count; i++) idx[k++] = at + I.getX(i); else for (let i = 0; i < P.count; i++) idx[k++] = at + i;
    if (isLoose(o)) loose.push([at, at + P.count]);
    at += P.count;
  }
  const g = new THREE.BufferGeometry(); g.userData.loose = loose;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
/** 會上漆的面積（車身座標） */
export function areaOf(g: THREE.BufferGeometry) {
  const P = g.attributes.position, I = g.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let A = 0;
  for (let t = 0; t < I.count; t += 3) { a.fromBufferAttribute(P, I.getX(t)); b.fromBufferAttribute(P, I.getX(t + 1)).sub(a); c.fromBufferAttribute(P, I.getX(t + 2)).sub(a); A += b.cross(c).length() / 2; }
  return A;
}
/** 貼圖一格是車上多寬 */
export function texelOf(g: THREE.BufferGeometry, size = 1024) {
  const P = g.attributes.position, U = g.attributes.uv, I = g.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let A = 0, B = 0;
  for (let t = 0; t < I.count; t += 3) {
    const i = I.getX(t), j = I.getX(t + 1), k = I.getX(t + 2); a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, j).sub(a); c.fromBufferAttribute(P, k).sub(a); A += b.cross(c).length();
    B += Math.abs((U.getX(j) - U.getX(i)) * (U.getY(k) - U.getY(i)) - (U.getX(k) - U.getX(i)) * (U.getY(j) - U.getY(i)));
  }
  return Math.sqrt(A / Math.max(B, 1e-9)) / size;
}
