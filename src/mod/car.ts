import type * as THREE from 'three';
import type { Prism } from '../cars/cut';
import type { V3, Wheels } from '../cars/kit';
import type { Insert, Rim } from '../cars/kit';

/** 從車殼裡面推出來的零件：中心、朝外的方向、多大（車身座標） */
export interface Plug { group: THREE.Group; at: THREE.Vector3; out: THREE.Vector3; size: THREE.Vector3 }

export type KitSlot = 'front' | 'rear' | 'skirt';
/** 可以拆的車要多給的東西。座標都是車身座標（輪胎踩地的那一面是 y = -0.3） */
export interface ModCar {
  /** 車殼（漆、玻璃、燈、尾翼、套件）和底盤（底板、內裝、輪軸），各自可以拿起來 */
  shell: THREE.Group; chassis: THREE.Group;
  /** 跳燈，繞自己的原點轉；up 是全開的角度。沒有跳燈的車是 null */
  lamps: THREE.Group | null; lampUp: number;
  screws: V3[]; wheels: Wheels;
  /** 原廠輪框：款式、輪寬的一半、越野胎塊 */
  stock: { rim: Rim; w: number; knobs: boolean };
  /** 底盤在輪子旁邊的半寬：輪子內側不能比它更裡面 */
  side: number;
  /** 車殼上黏尾翼的那一塊：範圍、表面高度、尾翼的統一接點、原廠尾翼（PARTS 的 id，沒有是 null） */
  deck: { x0: number; x1: number; z: number; at(x: number, z: number): V3; mount: V3; back(z: number): number }; wing: string | null;
  /** 往後出的尾管（y 從輪胎踩地的那一面算起）。後下巴太厚的話，尾管要從中間穿出來 */
  tips: { at: V3; r: number; len: number }[];
  /** 原廠的保桿、側裙，可以拔下來 */
  pieces: Partial<Record<KitSlot, THREE.Group>>;
  /** 正上方往下看到的車殼表面：位置、法線、漆膜貼圖座標 */
  top(x: number, z: number): { p: V3; n: V3; uv: [number, number] } | null;
  /** 車身的外輪廓：從 from 往 dir 打一條線 */
  ray(from: V3, dir: V3): V3 | null; sill: number;
  /** 底盤最低的地方（不算輪子） */
  low: number;
  /** 噴漆前要拆下來的玻璃、車燈、座艙 */
  inserts: Partial<Record<Insert, Plug>>;
  /** 空車殼插在握把上時，從裡面頂住的夾具 */
  clamp: THREE.Group;
  /** 車殼的四份網格：完整外形（計算用）、挖過洞的、內壁、洞口的邊。輪拱磨開時要一起變形 */
  soft: THREE.BufferGeometry[];
  /** 挖出來的洞。自動檢查用：開口的邊都要落在洞口的線上 */
  holes: Prism[];
  /** 內壁、洞口的邊：拆開才看得到 */
  linings: THREE.Mesh[];
}
