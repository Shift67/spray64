import * as THREE from 'three';
import { tuning } from './tuning';

const D = Math.PI / 180, DIRS = 120;
/** 一台車的外形：代表點（車身座標，三個數字一點）、車身一半高、車殼最高點 */
export interface Shape { hull: Float32Array; mid: number; roof: number }

/** skip：這些不算（拆掉的底盤、握把） */
export function measure(root: THREE.Object3D, body: THREE.Mesh, skip: (o: THREE.Object3D) => boolean = () => false): Shape {
  const hull = new Float32Array(DIRS * 3), dirs = new Float32Array(DIRS * 3), best = new Float32Array(DIRS).fill(-1e9), rel = new THREE.Matrix4(), v = new THREE.Vector3();
  for (let k = 0; k < DIRS; k++) { const y = 1 - (2 * (k + 0.5)) / DIRS, r = Math.sqrt(1 - y * y), a = k * 2.39996; dirs.set([Math.cos(a) * r, y, Math.sin(a) * r], k * 3); } // 在球面上均勻取方向，各找最遠的一點
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(); let lo = 1e9, hi = -1e9, roof = -1e9;
  const walk = (o: THREE.Object3D) => {
    if (skip(o)) return; for (const c of o.children) walk(c); const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.attributes.position; rel.multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < a.count; i += 4) {
      const { x, y, z } = v.fromBufferAttribute(a, i).applyMatrix4(rel);
      if (y < lo) lo = y; if (y > hi) hi = y; if (m === body && y > roof) roof = y;
      for (let k = 0, q = 0; k < DIRS; k++, q += 3) { const d = x * dirs[q] + y * dirs[q + 1] + z * dirs[q + 2]; if (d > best[k]) { best[k] = d; hull[q] = x; hull[q + 1] = y; hull[q + 2] = z; } }
    }
  }; walk(root);
  return { hull, mid: (lo + hi) / 2, roof };
}

/**
 * 車轉到這個角度時，鏡頭要退多遠（d）整台車才剛好放得進畫面，這時車的中心比畫面中心偏右、偏高多少（x、y，畫面寬高的幾倍）。
 * w、h：車可以用的範圍佔畫面多少（0..1）；at：鏡頭對準車上哪一點
 */
export function fitCar({ hull, mid }: Shape, camera: THREE.PerspectiveCamera, dir: THREE.Vector3, up: THREE.Vector3, yaw: number, pitch: number, w = 1, h = 1, at = [0, mid, 0]) {
  const v = new THREE.Vector3(), th = Math.tan((camera.fov * D) / 2), tw = th * camera.aspect, rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch * D, yaw * D, 0, 'XYZ'));
  let d = 8, x0 = 0, y0 = 0;
  for (let k = 0; k < 5; k++) {
    let l = 1e9, r = -1e9, b = 1e9, t = -1e9;
    for (let i = 0; i < hull.length; i += 3) {
      v.set(hull[i] - at[0], hull[i + 1] - at[1], hull[i + 2] - at[2]).applyMatrix4(rot);
      const z = d - v.dot(dir), x = v.x / z / tw, y = v.dot(up) / z / th;
      l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y);
    }
    x0 = (l + r) / 4; y0 = (t + b) / 4; if (k < 4) d *= Math.max((r - l) / 2 / (tuning.carWidth * w), (t - b) / 2 / (0.74 * h));
  }
  return { d, x: x0, y: y0 };
}

/** 車在這個角度、鏡頭退這麼遠時，往左右上下各伸到離中心多遠（量在車中心那個平面上） */
export function reachOf({ hull, mid }: Shape, dir: THREE.Vector3, up: THREE.Vector3, yaw: number, pitch: number, d: number) {
  const v = new THREE.Vector3(), rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch * D, yaw * D, 0, 'XYZ')), e = { l: 1e9, r: -1e9, b: 1e9, t: -1e9 };
  for (let i = 0; i < hull.length; i += 3) { v.set(hull[i], hull[i + 1] - mid, hull[i + 2]).applyMatrix4(rot); const k = d / (d - v.dot(dir)), x = v.x * k, y = v.dot(up) * k; e.l = Math.min(e.l, x); e.r = Math.max(e.r, x); e.b = Math.min(e.b, y); e.t = Math.max(e.t, y); }
  return e;
}
