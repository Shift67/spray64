import * as THREE from 'three';

const D = Math.PI / 180;
/**
 * 去背的車，印在盒子上。edge：裁掉空白之前，車離圖片邊緣還有幾 px（小於 1 就是被切到了）；
 * feet：車身投影在地上的四個角（圖上的 px）；level：地平線在圖上哪個高度，背景照著畫車才會踩在地上；size：車多長、多高、多寬
 */
export type Portrait = HTMLCanvasElement & { edge: number; feet: [number, number][]; level: number; size?: THREE.Vector3 };
/** 車的外框，看不見的零件不算。own：用車自己的座標（不然是世界座標） */
export function bounds(root: THREE.Object3D, own = true) {
  const out = new THREE.Box3(), b = new THREE.Box3(), inv = root.matrixWorld.clone().invert(), m4 = new THREE.Matrix4(); root.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); out.union(b.copy(m.geometry.boundingBox!).applyMatrix4(own ? m4.multiplyMatrices(inv, m.matrixWorld) : m.matrixWorld)); }); return out;
}
export class Studio {
  // 顏色直接存成螢幕用的色階，暗部才不會一格一格
  private shot = new THREE.WebGLRenderTarget(8, 8, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  constructor(private renderer: THREE.WebGLRenderer, private env: () => THREE.Texture | null) {}
  /** 回傳的圖剛好裁到車的外框 */
  take(root: THREE.Object3D, yaw: number, pitch: number, w: number, h: number, ready: () => void, fov = 14): Portrait {
    const { renderer: r, shot } = this, s = new THREE.Scene(), c = new THREE.PerspectiveCamera(fov, w / h, 0.5, 60), g = new THREE.Group(), key = new THREE.DirectionalLight(0xfff0dc, 3), home = root.parent, sock = root.getObjectByName('socket'), seen = sock?.visible;
    g.add(root); g.rotation.set(pitch * D, yaw * D, 0, 'XYZ'); s.environment = this.env(); s.environmentIntensity = 1.7; key.position.set(-3, 5, 6); s.add(g, key); if (sock) sock.visible = false; s.updateMatrixWorld(true);
    const box = bounds(root, false), lo = bounds(root);
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), th = Math.tan((fov / 2) * D), d = Math.max(size.x / 2 / 0.97 / (th * (w / h)), size.y / 2 / 0.94 / th) + size.z / 2; c.position.set(mid.x, mid.y, mid.z + d); c.updateMatrixWorld(); ready();
    const alpha = r.getClearAlpha(), was = r.getRenderTarget(); shot.setSize(w, h); r.setRenderTarget(shot); r.setClearColor(0, 0); r.clear(); r.render(s, c); const px = new Uint8Array(w * h * 4); r.readRenderTargetPixels(shot, 0, 0, w, h, px); r.setRenderTarget(was); r.setClearColor(0, alpha);
    let x0 = w, x1 = -1, y0 = h, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const cool = [0.955, 1, 1.075]; // 工作室的燈偏暖，印刷品要中性的白
    const W = Math.max(1, x1 - x0 + 1), H = Math.max(1, y1 - y0 + 1), out = document.createElement('canvas') as Portrait, img = new ImageData(W, H); out.width = W; out.height = H; out.edge = Math.min(x0, w - 1 - x1, y0, h - 1 - y1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = ((y1 - y) * w + x0 + x) * 4, b = (y * W + x) * 4, A = px[a + 3] / 255; for (let k = 0; k < 3; k++) img.data[b + k] = (A > 0 && A < 1 ? px[a + k] / A ** (1 / 2.2) : px[a + k]) * cool[k]; img.data[b + 3] = px[a + 3]; } // 邊緣半透明的點，把混進去的黑色除掉
    out.feet = [[lo.min.x, lo.min.z], [lo.max.x, lo.min.z], [lo.max.x, lo.max.z], [lo.min.x, lo.max.z]].map(([x, z]) => { const v = new THREE.Vector3(x, lo.min.y, z).applyMatrix4(root.matrixWorld).project(c); return [((v.x + 1) / 2) * w - x0, ((1 - v.y) / 2) * h - (h - 1 - y1)]; }); out.size = lo.getSize(new THREE.Vector3()); out.level = h / 2 - (Math.tan(pitch * D) / th) * (h / 2) - (h - 1 - y1);
    out.getContext('2d')!.putImageData(img, 0, 0); if (sock) sock.visible = seen!; root.removeFromParent(); home?.add(root); return out;
  }
}
