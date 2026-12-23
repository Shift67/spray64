import * as THREE from 'three';
import type { CarModel } from './carModel';
import type { Base, Film } from './film';
import { glow, paintMaterial } from './paintMaterial';

/**
 * 替身。漆膜貼圖只有一份，畫面上同時只能有一台「真的」車；同一箱還有別台時用替身頂著。
 * 形狀借真車的，烤漆用同一支著色器畫，只是沒有漆膜，所以長得就是剛出廠的樣子。
 */
export class Doll {
  readonly root = new THREE.Group(); private paint: THREE.Material; private lines: THREE.CanvasTexture; private none: THREE.DataTexture;
  /** car 要先裝成出廠的樣子。coat：真車烤漆用的材質 */
  constructor(car: CarModel, coat: THREE.Material, film: Film, b: Base) {
    const blank = (this.none = new THREE.DataTexture(new Uint8Array(4), 1, 1)); blank.needsUpdate = true; const none = { value: blank }, own = { ...glow, uShine: { value: -1 }, uMiss: { value: 0 }, uToBody: { value: new THREE.Matrix4() } };
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 512; g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.scale(0.5, 0.5); car.grooves?.(g); this.lines = new THREE.CanvasTexture(c); this.lines.flipY = false; this.lines.colorSpace = THREE.SRGBColorSpace;
    this.paint = paintMaterial({ uniforms: { ...film.uniforms, tFilm: none, tPaint: none, tFin: none, tDrip: none, tMask: none, tTape: none } } as unknown as Film, { map: this.lines }, { uLo: { value: b.lo }, uHi: { value: b.hi }, uSplit: { value: b.split }, uBaseGloss: { value: 0 }, uBaseRaw: { value: b.raw }, uBaseFin: { value: new THREE.Vector2(b.sheen, b.clear) }, uGrip: { value: b.grip } }, false, own);
    const from = car.root; from.updateMatrixWorld(true); const inv = from.matrixWorld.clone().invert(); let body: THREE.Mesh | null = null;
    from.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const t = new THREE.Mesh(m.geometry, m.material === coat ? this.paint : m.material); t.matrixAutoUpdate = false; t.matrix.multiplyMatrices(inv, m.matrixWorld); t.castShadow = t.receiveShadow = true; t.userData.lent = true; this.root.add(t); if (m === car.body) body = t; });
    if (body) (body as THREE.Mesh).onBeforeRender = () => own.uToBody.value.copy((body as unknown as THREE.Mesh).matrixWorld).invert();
  }
  free() { this.root.removeFromParent(); this.paint.dispose(); this.lines.dispose(); this.none.dispose(); }
}
