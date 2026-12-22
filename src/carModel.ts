import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { CAR_FILE } from './names';

/** 部件名稱。只有 body 能上漆，其他視為已遮蓋。 */
export const PARTS = ['body', 'glass', 'lights', 'wheels', 'trim'] as const;
export type PartName = (typeof PARTS)[number];

/**
 * 遊戲其他部分只認得這個介面，不在乎車是程式生成還是檔案載入。
 * 座標：車頭朝 +X、上方 +Y、車長 2、車身中心在原點、底盤約在 y = -0.3。
 */
export interface CarModel {
  root: THREE.Group;
  /** 要噴漆的車殼：position / normal / uv（0..1 且不重疊），無額外變換。 */
  body: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  /** 可選：車殼 UV 空間的門縫線，白 = 平面、黑 = 溝。 */
  grooves?: HTMLCanvasElement;
}

export async function loadCar(): Promise<CarModel> {
  const car = CAR_FILE ? await loadFile(import.meta.env.BASE_URL + CAR_FILE) : (await import('./proceduralCar')).buildR9();
  // 射線加速；車殼面數高也不怕
  car.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!('boundsTree' in m.geometry)) Object.assign(m.geometry, { boundsTree: new MeshBVH(m.geometry) });
    m.raycast = acceleratedRaycast;
    m.castShadow = m.receiveShadow = true;
  });
  return car;
}

/** 依 mesh、材質或上層群組的名稱判斷部件；認不出來的一律當 trim（不上漆）。 */
function partOf(o: THREE.Object3D): PartName {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    const mat = (p as THREE.Mesh).material;
    const names = `${p.name} ${mat ? (Array.isArray(mat) ? mat[0] : mat).name : ''}`.toLowerCase();
    const hit = PARTS.find((n) => names.includes(n));
    if (hit) return hit;
  }
  return 'trim';
}

async function loadFile(url: string): Promise<CarModel> {
  let scene: THREE.Object3D;
  if (/\.obj$/i.test(url)) {
    const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
    scene = await new OBJLoader().loadAsync(url);
  } else {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    scene = (await new GLTFLoader().loadAsync(url)).scene;
  }

  // 長軸轉到 X（慣例車頭 +Z → +X）、縮放到車長 2、置中、底盤對齊
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const s = 2 / Math.max(size.x, size.z);
  scene.position.sub(center);
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(scene);
  pivot.scale.setScalar(s);
  if (size.z > size.x) pivot.rotation.y = Math.PI / 2;
  pivot.position.y = (size.y * s) / 2 - 0.3;
  root.add(pivot);
  root.updateMatrixWorld(true);

  const bodies: THREE.Mesh[] = [];
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && partOf(o) === 'body') bodies.push(o as THREE.Mesh); });
  if (!bodies.length) throw new Error('模型裡找不到名稱含 body 的部件');

  const geos = bodies.map((m) => {
    if (!m.geometry.attributes.uv) throw new Error(`車殼「${m.name}」沒有 UV`);
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) {
      const a = src.attributes[k] as THREE.BufferAttribute | undefined;
      if (!a) continue;
      // 量化過的屬性攤平成一般 float
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(m.matrixWorld);
    m.removeFromParent();
    return g;
  });
  const body = new THREE.Mesh(mergeVertices(mergeGeometries(geos)!), new THREE.MeshStandardMaterial() as THREE.Material);
  body.name = 'body';
  root.add(body);
  return { root, body };
}
