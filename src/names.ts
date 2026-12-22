/** 廠牌與車名只寫在這裡，改名改這個檔就好。 */
export const BRAND = 'KUROSE';
export const CAR_NAME = 'KUROSE R9';

/**
 * 換成自己的模型：檔案放進 public/，填檔名（'car.glb' 或 'car.obj'）。
 * null = 用程式生成的佔位車。
 */
export const CAR_FILE: string | null = import.meta.env.VITE_CAR_FILE ?? null;
