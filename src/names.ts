/** 廠牌、車名、首頁的車單都寫在這裡，改名改這個檔就好。 */
export const BRAND = 'KUROSE';

export interface CarInfo {
  /** 對到 src/cars/index.ts 裡的造型；自己的模型隨便取一個沒用過的 */
  id: string; name: string;
  /** 首頁車名旁邊的小字 */
  kind: string;
  /** 用自己的模型：檔案放進 public/，這裡填檔名（'car.glb' 或 'car.obj'），車殼那塊的名稱要含 body */
  file?: string;
  /** 這台是拆開來改裝，不是噴漆 */
  mod?: boolean;
}
/** 首頁照這個順序排。加一行就多一台車。 */
export const CARS: CarInfo[] = [
  { id: 'r9', name: `${BRAND} R9`, kind: '雙門跑車', file: import.meta.env.VITE_CAR_FILE },
  { id: 'hachi', name: 'YAMAMICHI HACHI', kind: '掀背跑車', mod: true },
  { id: 'mochi', name: `${BRAND} MOCHI`, kind: '掀背小鋼砲' },
  { id: 'tofu', name: `${BRAND} TOFU`, kind: '廂型小貨車' },
  { id: 'kuma', name: `${BRAND} KUMA`, kind: '方盒越野車' },
  { id: 'sanma', name: `${BRAND} SANMA`, kind: '耐力賽車' },
];

/** 改裝零件的名字，對到 src/mod/parts.ts */
export const PART_NAMES: Record<string, string> = {
  stock: '原廠鐵片', mesh: '細網', eight: '八爪', big: '大腳', star: '五星',
  lip: '原廠小翼', gt: 'GT 大尾翼', duck: '鴨尾',
};
