import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILD } from './cars';
import type { ModCar } from './mod/car';
import { TEXT } from './text';
import type { CarInfo } from './names';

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
  /** 可選：把車殼 UV 空間的門縫線畫到 1024x1024 畫布上，白 = 平面、黑 = 溝 */
  grooves?(to: CanvasRenderingContext2D, soft?: boolean): void;
  /** 可選：這台車能拆開來改 */
  mod?: ModCar;
}

/** 球接頭在車身座標的高度：車底中央 */
export const PIVOT_Y = -0.27;

const loaded = new Map<string, CarModel>();
/** 生成過的車留著，切回來不用再等 */
export async function loadCar(info: CarInfo): Promise<CarModel> {
  let car = loaded.get(info.id);
  if (car) return car;
  if (info.file) car = await loadFile(import.meta.env.BASE_URL + info.file);
  else if (BUILD[info.id]) car = BUILD[info.id]();
  else throw new Error(TEXT.model.none(info.id));
  car.root.add(socket(car.root));
  car.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
  car.root.position.y = -PIVOT_Y; // 掛上握把時，球接頭就是轉動中心
  loaded.set(info.id, car);
  return car;
}

/** 車底接座：罩住握把的球頭、跟著車轉。底盤再高的車，翻過來也不會像浮在空中 */
function socket(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const hit = new THREE.Raycaster(new THREE.Vector3(0, PIVOT_Y, 0), new THREE.Vector3(0, 1, 0)).intersectObject(root, true)[0], y = hit ? hit.point.y : PIVOT_Y + 0.07;
  const line = [[0.052, PIVOT_Y], [0.066, PIVOT_Y], [0.066, y - 0.014], [0.115, y - 0.014], [0.115, y + 0.004]].map(([r, h]) => new THREE.Vector2(r, Math.max(PIVOT_Y, h)));
  const m = new THREE.Mesh(new THREE.LatheGeometry(line, 40), new THREE.MeshStandardMaterial({ color: 0x55534f, metalness: 1, roughness: 0.4, side: THREE.DoubleSide })); m.name = 'socket';
  return m;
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

/** OBJ 不帶材質：依部件給一套基本的，車窗和輪子才不會是白的 */
const PLAIN: Record<PartName, THREE.MeshStandardMaterialParameters> = {
  body: {}, glass: { color: 0x07080a, roughness: 0.08, metalness: 0.2 }, lights: { color: 0xe9e4d8, roughness: 0.2 }, wheels: { color: 0x1c1c1d, roughness: 0.6 }, trim: { color: 0x131314, roughness: 0.5 },
};

async function loadFile(url: string): Promise<CarModel> {
  let scene: THREE.Object3D;
  if (/\.obj$/i.test(url)) {
    const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
    scene = await new OBJLoader().loadAsync(url);
    scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ ...PLAIN[partOf(m)], name: partOf(m) }); });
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
  if (!bodies.length) throw new Error(TEXT.model.body);

  const geos = bodies.map((m) => {
    if (!m.geometry.attributes.uv) throw new Error(TEXT.model.uv(m.name));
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
