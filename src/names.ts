/** 廠牌、車名、首頁的車單都寫在這裡，改名改這個檔就好。 */
export const BRAND = 'KUROSE';

export interface CarInfo {
  /** 對到 src/cars/index.ts 裡的造型；自己的模型隨便取一個沒用過的 */
  id: string; name: string;
  /** 首頁車名旁邊的小字 */
  kind: string;
  /** 用自己的模型：檔案放進 public/，這裡填檔名（'car.glb' 或 'car.obj'），車殼那塊的名稱要含 body */
  file?: string;
}
/** 首頁照這個順序排。加一行就多一台車。 */
export const CARS: CarInfo[] = [
  { id: 'r9', name: `${BRAND} R9`, kind: '雙門跑車', file: import.meta.env.VITE_CAR_FILE },
  { id: 'hachi', name: 'YAMAMICHI HACHI', kind: '方正掀背' },
  { id: 'mochi', name: `${BRAND} MOCHI`, kind: '掀背小鋼砲' },
  { id: 'tofu', name: `${BRAND} TOFU`, kind: '廂型小貨車' },
  { id: 'kuma', name: `${BRAND} KUMA`, kind: '方盒越野車' },
  { id: 'sanma', name: `${BRAND} SANMA`, kind: '耐力賽車' },
  { id: 'mikan', name: 'HIROBA MIKAN', kind: '圓潤小敞篷' },
  { id: 'kagami', name: 'SORANO KAGAMI', kind: '中置跑車' },
  { id: 'cuneo', name: 'TORELLI CUNEO', kind: '楔形超跑' },
];

/** 改裝零件的名字，對到 src/mod/parts.ts */
export const PART_NAMES: Record<string, string> = {
  stock: '原廠輪框', mesh: '細網', eight: '八爪', big: '大腳', star: '五星', ten: '十輻槍灰', tenB: '十輻古銅', snow: '雪花金', snowW: '雪花白', fan: '風扇蓋白', fanG: '風扇蓋金', split: '兩片式金', splitB: '兩片式黑', tri: '三葉', dial: '電話撥盤', twin5: '雙五輻', steel: '鐵圈', lock: '中鎖賽車', meshS: '大細網', sevenW: '酒紅十輻', old: '拆下來的舊輪框',
  gt: 'GT 大尾翼', duck: '鴨尾', swan: '鵝頸尾翼', low: '低尾翼', twin: '雙層尾翼', ducktail: '碳纖鴨尾', lip: 'HACHI 小翼', r9w: 'R9 尾翼', mochiw: 'MOCHI 頂翼', sanmaw: 'SANMA 尾翼', kagamiw: 'KAGAMI 尾翼',
  frontS: '街道前下巴', frontR: '賽道前下巴', rearS: '街道後下巴', rearR: '賽道後分流', skirtS: '街道側裙', skirtR: '賽道側裙',
};
