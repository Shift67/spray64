import type * as THREE from 'three';
import type { V3, Wheels } from '../cars/kit';
import type { Rim } from '../cars/kit';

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
  deck: { x0: number; x1: number; z: number; at(x: number, z: number): V3; mount: V3 }; wing: string | null;
  /** 原廠的保桿、側裙，可以拔下來 */
  pieces: Partial<Record<KitSlot, THREE.Group>>;
  /** 正上方往下看到的車殼表面：位置、法線、漆膜貼圖座標 */
  top(x: number, z: number): { p: V3; n: V3; uv: [number, number] } | null;
  /** 車身的外輪廓：從 from 往 dir 打一條線 */
  ray(from: V3, dir: V3): V3 | null; sill: number;
  /** 底盤最低的地方（不算輪子） */
  low: number;
}
