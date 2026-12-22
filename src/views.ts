/**
 * 噴漆的五面。每一面只算「前面還沒算過」的車殼，所以角度要讓五面的工作量接近：
 * 照這張表，扣掉重疊並換算噴幅後，直式約 620/390/600/340/390、橫式約 590/430/520/380/450（取樣點數）。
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

/** 鏡頭從水平往下看幾度 */
export const TILT = 9;

export function views(tall: boolean): View[] {
  const top = { face: 0.76, x: [-9, 9] as [number, number], brush: 1.6 };
  const front = { pitch: 14, w: 1.24, h: 1.05, face: 0.36, x: [-0.2, 9] as [number, number], brush: 1 };
  const rear = { pitch: 12, w: 1.2, h: 1.05, face: 0.36, x: [-9, -0.2] as [number, number], brush: 1 };
  return [
    // 車頂先噴：直式螢幕把車擺直，才填得滿。車頭離下排按鈕留一點，手指噴車頭時才不會按到
    tall ? { yaw: 270, pitch: 60, at: [0, 0.05, 0], w: 1.05, h: 3.05, ...top } : { yaw: 322, pitch: 58, at: [0, 0.05, 0], w: 2.3, h: 1.9, ...top },
    { yaw: 318, at: [0.4, -0.05, 0.25], ...front },
    { yaw: 404, at: [-0.6, -0.03, 0.14], ...rear },
    { yaw: 496, at: [-0.6, -0.03, -0.14], ...rear },
    { yaw: 582, at: [0.4, -0.05, -0.25], ...front },
  ];
}

/** 畫面中央這個範圍內才算（-1..1），上下留給進度和顏色列 */
export const viewBox = (tall: boolean) => (tall ? { x: 0.94, top: 0.72, bottom: -0.62 } : { x: 0.94, top: 0.8, bottom: -0.74 });
