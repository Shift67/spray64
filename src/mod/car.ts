import type * as THREE from 'three';
import type { V3, Wheels } from '../cars/kit';

/** 可以拆的車要多給的東西。座標都是車身座標（輪胎踩地的那一面是 y = -0.3） */
export interface ModCar {
  /** 車殼（漆、玻璃、燈、尾翼）和底盤（底板、內裝、輪軸），各自可以拿起來 */
  shell: THREE.Group; chassis: THREE.Group;
  /** 跳燈，繞自己的原點轉；up 是全開的角度 */
  lamps: THREE.Group; lampUp: number;
  screws: V3[]; wheels: Wheels;
  /** 底盤在輪子旁邊的半寬：輪子內側不能比它更裡面 */
  side: number;
  /** 車殼上黏尾翼的那一塊：範圍、表面高度（z 對稱）、尾翼的統一接點 */
  deck: { x0: number; x1: number; z: number; at(x: number, z: number): V3; mount: V3 };
  /** 車殼的漆，零件也用同一套 */
  paint(): THREE.Material;
}
