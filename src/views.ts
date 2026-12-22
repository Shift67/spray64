/**
 * 噴漆的五面。每一面只算「前面還沒算過」的車殼，所以角度要讓五面的工作量接近。
 * 角度五台車共用；高低、噴幅照 FRAMES 微調。
 */
export interface View {
  /** 車轉到哪（度） */
  yaw: number; pitch: number;
  /** 鏡頭對準車上哪一點、畫面要裝下多寬多高（車長 = 2，車頭朝 +X） */
  at: [number, number, number]; w: number; h: number;
  /** 車殼多正對鏡頭才算這一面：1 = 完全正對，0 = 側到看不見 */
  face: number;
  /** 只算車長方向的這一段，前後兩面才不會搶同一塊 */
  x: [number, number];
  /** 噴幅倍率：車頂最大片、鏡頭也最遠，用大一號的 */
  brush: number;
}

/** 一台車的構圖。rise：車頂比 R9 高多少；top、side：車頂那面、四個斜角的噴幅倍率，車殼越大片就要越大，一面才不會噴太久 */
export interface Frame { rise: number; top: number; side: number; /** 從上面看比 R9 長多少 */ long?: number }
const FRAMES: Record<string, Frame> = {
  r9: { rise: 0, top: 1.6, side: 1 },
  mochi: { rise: 0.12, top: 1.6, side: 1.1 },
  tofu: { rise: 0.38, top: 1.7, side: 1.35, long: 0.35 },
  kuma: { rise: 0.45, top: 1.6, side: 1.15 },
  sanma: { rise: -0.08, top: 1.7, side: 1 },
};
/** roof：車殼最高點（車身座標）。自己加的車照高度推算 */
export const frameOf = (id: string, roof: number): Frame => FRAMES[id] ?? { rise: roof - 0.278, top: 1.6, side: 1.15 };

/** 鏡頭從水平往下看幾度 */
export const TILT = 9;

export function views(tall: boolean, f: Frame): View[] {
  const y = f.rise * 0.42, h = 1.05 + Math.max(0, f.rise) * 0.85, top = { face: 0.76, x: [-9, 9] as [number, number], brush: f.top };
  const front = { pitch: 14, w: 1.24, h, face: 0.36, x: [-0.2, 9] as [number, number], brush: f.side };
  const rear = { pitch: 12, w: 1.2, h, face: 0.36, x: [-9, -0.2] as [number, number], brush: f.side };
  return [
    // 車頂先噴：直式螢幕把車擺直，才填得滿。車頭離下排按鈕留一點，手指噴車頭時才不會按到
    tall ? { yaw: 270, pitch: 60, at: [0, 0.05 + y, 0], w: 1.05, h: 3.05 + (f.long ?? 0), ...top } : { yaw: 322, pitch: 58, at: [0, 0.05 + y, 0], w: 2.3, h: 1.9 + Math.max(0, f.rise) * 0.5, ...top },
    { yaw: 318, at: [0.4, -0.05 + y, 0.25], ...front },
    { yaw: 404, at: [-0.6, -0.03 + y, 0.14], ...rear },
    { yaw: 496, at: [-0.6, -0.03 + y, -0.14], ...rear },
    { yaw: 582, at: [0.4, -0.05 + y, -0.25], ...front },
  ];
}

/** 畫面中央這個範圍內才算（-1..1）。直式上下留給進度和顏色列；橫式的進度在左上，只有電腦版下面要留給顏色列 */
export const viewBox = (tall: boolean, height: number) => (tall ? { x: 0.94, top: 0.72, bottom: -0.62 } : { x: 0.94, top: 0.97, bottom: height < 600 ? -0.97 : -0.78 });
