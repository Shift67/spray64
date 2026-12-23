import * as THREE from 'three';
import { FACE, SHELL, TAB, backCard, cardBack, boxBack, boxBottom, boxEnd, boxFace, boxTop, greyOf, hookOf, kindOf, texture, type Label } from './boxart';

/** 模型車的包裝：紙盒（紙套、盒舌、透明內襯）和吊卡（背卡、泡殼、小紙盒）。只管長相和「開到哪」，怎麼操作在 inhand.ts */
const { clamp, lerp, smoothstep } = THREE.MathUtils, PI = Math.PI, D = PI / 180;
/** 紙盒大小。長寬照盒面比例 */
export const BOX = { w: 1.32, h: 1.32 / FACE.ratio, d: 0.56, t: 0.008 } as const;
/** 透明內襯的長、高、深（含邊緣）。比紙套裡面小一點點，抽的時候才不會刮到；往後靠一點，前面留給折進來的盒舌 */
const TRAY = { w: BOX.w - BOX.t * 2 - 0.032, h: BOX.h - BOX.t * 2 - 0.024, d: BOX.d - BOX.t * 2 - 0.044, back: 0.008, lip: 0.011 } as const;
/** 吊卡寬 */
export const CARD_W = 1.5;
/** 車放進包裝時多長（原本是 2） */
const CAR_LONG = 0.93;

// ---------- 材料 ----------
const board = () => new THREE.MeshStandardMaterial({ color: 0xcdc8bd, roughness: 0.92 });
const print = (c: HTMLCanvasElement) => new THREE.MeshPhysicalMaterial({ map: texture(c), roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.16 });
/** 透明塑膠：平的地方幾乎看不見，斜著看、彎角和邊緣會反光。map 的透明度是塑膠多厚，0 的地方是洞 */
export function plastic(thick = 0.05, map: THREE.Texture | null = null) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ec, map, roughness: 0.08, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false, transparent: true, forceSinglePass: true });
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; // 不動 alpha 裡的距離，景深才不會弄糊後面的車
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float thick = ${map ? 'diffuseColor.a' : thick.toFixed(3)}, there = smoothstep(.0, .02, thick), slant = pow(1. - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.5), cover = min(1., thick + slant * .32) * there;
    gl_FragColor = vec4(totalSpecular / (1. + dot(totalSpecular, vec3(.5))) * there + totalDiffuse * cover, cover);`); };
  m.customProgramCacheKey = () => `plastic${map ? 'map' : thick}`; return m;
}
/** 景深看的是「後面那個東西多遠」，塑膠看得見的地方（亮邊、彎角）要另外把自己的距離寫進 alpha，才不會跟著背景糊掉。map：照貼圖的透明度；all：整個都算；都沒有的話照斜的程度 */
function sharp(map: THREE.Texture | null = null, all = false) {
  const m = new THREE.ShaderMaterial({ uniforms: { t: { value: map } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor,
    vertexShader: 'varying vec3 n, p; varying vec2 q; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; p = v.xyz; q = uv; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec3 n, p; varying vec2 q; uniform sampler2D t; void main(){ ${all ? '' : map ? 'if (texture2D(t, q).a < .12) discard;' : 'if (abs(dot(normalize(n), normalize(p))) > .55) discard;'} gl_FragColor = vec4(0., 0., 0., 1. / gl_FragCoord.w); }` });
  return m;
}
// ---------- 形狀 ----------
/** 圓角矩形的一圈點，逆時針 */
function hoop(hw: number, hh: number, r: number, n = 8, c = 6) {
  const p: [number, number][] = []; r = Math.max(1e-4, Math.min(r, hw, hh)); const x = hw - r, y = hh - r;
  const side = (a: number, b: number, u: number, v: number) => { for (let i = 0; i < n; i++) p.push([lerp(a, u, i / n), lerp(b, v, i / n)]); }, arc = (cx: number, cy: number, a: number) => { for (let i = 0; i < c; i++) { const t = a + ((i / c) * PI) / 2; p.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } };
  side(hw, -y, hw, y); arc(x, y, 0); side(x, hh, -x, hh); arc(-x, y, PI / 2); side(-hw, y, -hw, -y); arc(-x, -y, PI); side(-x, -hh, x, -hh); arc(x, -y, PI * 1.5); return p;
}
/** 吸塑成型的一格：開口在 z = 0，往 +z 凸出 d。lip：開口外面一圈平邊 */
export function cup({ w, h, d, r = 0.04, e = 0.035, draft = 0.01, lip = 0 }: { w: number; h: number; d: number; r?: number; e?: number; draft?: number; lip?: number }) {
  const hw = w / 2, hh = h / 2, rows: [number, number, number, number][] = []; if (lip) rows.push([hw + lip, hh + lip, r + lip, 0]); rows.push([hw, hh, r, 0]); for (const k of [0.33, 0.66, 1]) rows.push([hw - draft * k, hh - draft * k, r, (d - e) * k]);
  for (let i = 1; i <= 5; i++) { const a = (i / 5) * (PI / 2), s = draft + e * (1 - Math.cos(a)); rows.push([hw - s, hh - s, r, d - e + e * Math.sin(a)]); } const s0 = draft + e, room = Math.min(hw, hh) - s0; for (const k of [0.4, 0.8]) { const s = s0 + room * k; rows.push([hw - s, hh - s, Math.max(0.001, r * (1 - k)), d]); }
  const pos: number[] = [], idx: number[] = []; let n = 0; for (const [a, b, q, z] of rows) { const p = hoop(a, b, q); n = p.length; for (const [x, y] of p) pos.push(x, y, z); }
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n); idx.push(a, b, b + n, a, b + n, a + n); } const last = (rows.length - 1) * n; pos.push(0, 0, d); for (let k = 0; k < n; k++) idx.push(last + k, last + ((k + 1) % n), pos.length / 3 - 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** 沿著一圈點的細管，當塑膠的亮邊 */
function wire(p: [number, number][], r: number, z = 0) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, z)), true, 'catmullrom', 0.05), p.length * 2, r, 6, true); }

/**
 * 會彎的板子：沿著 s 捲起來，長度不變。at 把座標換成（橫向、離轉軸多遠、離板面多遠），to 換回來。
 * bend(phi)：s 那裡的方向轉了多少
 */
class Flex {
  private p: Float32Array; private q: Float32Array; private path = new Float32Array(97 * 3);
  constructor(readonly geo: THREE.BufferGeometry, private long: number, private at: (x: number, y: number, z: number) => [number, number, number], private to: (u: number, s: number, n: number) => [number, number, number]) { this.p = (geo.attributes.position.array as Float32Array).slice(); this.q = (geo.attributes.normal.array as Float32Array).slice(); }
  /** push：整片往外推多少，不轉方向 */
  bend(phi: (s: number) => number, push: (s: number) => number = () => 0) {
    const N = 96, { path, geo } = this, step = this.long / N; let s = 0, n = 0; for (let i = 0; i <= N; i++) { const f = phi(i * step); path.set([s, n, f], i * 3); const m = phi((i + 0.5) * step); s += Math.cos(m) * step; n += Math.sin(m) * step; }
    const P = geo.attributes.position as THREE.BufferAttribute, Q = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < P.count; i++) {
      const [u, a, b] = this.at(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]), t = clamp(a / step, 0, N - 1e-4), k = Math.floor(t), v = t - k, f = lerp(path[k * 3 + 2], path[k * 3 + 5], v), over = a - clamp(a, 0, this.long), c = Math.cos(f), d = Math.sin(f);
      P.setXYZ(i, ...this.to(u, lerp(path[k * 3], path[k * 3 + 3], v) + over * c - b * d, lerp(path[k * 3 + 1], path[k * 3 + 4], v) + over * d + b * c + push(a)));
      const [nu, na, nb] = this.at(this.q[i * 3], this.q[i * 3 + 1], this.q[i * 3 + 2]), [, z0] = this.at(0, 0, 0), za = na - z0; Q.setXYZ(i, ...this.to0(nu, za * c - nb * d, za * d + nb * c));
    }
    P.needsUpdate = Q.needsUpdate = true; geo.computeBoundingSphere();
  }
  private to0(u: number, s: number, n: number): [number, number, number] { const o = this.to(0, 0, 0), v = this.to(u, s, n); return [v[0] - o[0], v[1] - o[1], v[2] - o[2]]; }
}

/** 開盒的每一步：推盒舌、抽內襯、掀上蓋（紙盒）；掀凸耳（吊卡）；拿車 */
export type Tug = 'flap' | 'slide' | 'lid' | 'peel' | 'take';
/** 兩種包裝共用的樣子。seat：車放這裡；fit：把車縮到放得下；grip：這一步手要放在哪（包裝自己的座標） */
export interface Pack { readonly kind: 'box' | 'blister'; readonly tugs: Tug[]; root: THREE.Group; seat: THREE.Group; w: number; h: number; pose(): void; fit(size: THREE.Vector3): number; grip(t: Tug): THREE.Vector3; free(): void }
/** 用完把貼圖和形狀還給顯示卡 */
function free(root: THREE.Object3D) { root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || m.userData.lent) return; m.geometry.dispose(); for (const k of [m.material].flat() as THREE.MeshStandardMaterial[]) { k.map?.dispose(); k.dispose(); } }); root.removeFromParent(); }
const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = !(m as THREE.Material).transparent; g.add(o); return o; };

// ---------- 紙盒 ----------
const TONGUE = 0.13, GAP = 0.004;
export class PaperBox implements Pack {
  readonly kind = 'box'; readonly tugs: Tug[] = ['flap', 'slide', 'lid', 'take'];
  root = new THREE.Group(); seat = new THREE.Group(); w = BOX.w; h = BOX.h; readonly sleeve = new THREE.Group(); readonly tray = new THREE.Group(); readonly lid = new THREE.Group(); private dust: THREE.Group[] = []; private flap: Flex; readonly flapMesh: THREE.Mesh;
  /** 盒舌：0..1 是推，盒舌貼著正面紙板滑出來；1..2 是彈開。內襯拉出來多少、上蓋掀開多少（0..1）；紙套挪開多少 */
  flapped = 0; slid = 0; lifted = 0; away = 0; private span: number; private was = '';
  constructor(l: Label) {
    const { w, h, d, t } = BOX, B = board(), S = this.sleeve, r = d / w; this.root.add(S, this.tray);
    add(S, new THREE.BoxGeometry(w, h, t), [B, B, B, B, print(boxFace(l)), B], 0, 0, d / 2 - t / 2); add(S, new THREE.BoxGeometry(w, h, t), [B, B, B, B, B, print(boxBack(l))], 0, 0, -d / 2 + t / 2);
    add(S, new THREE.BoxGeometry(w, t, d - t * 2), [B, B, print(boxTop(l, r)), B, B, B], 0, h / 2 - t / 2, 0); add(S, new THREE.BoxGeometry(w, t, d - t * 2), [B, B, B, print(boxBottom(l, r)), B, B], 0, -h / 2 + t / 2, 0); const EH = 512, EW = Math.round((EH * d) / h);
    add(S, new THREE.BoxGeometry(t, h - t * 2, d - t * 2), [B, print(boxEnd(l, EW, EH)), B, B, B, B], -w / 2 + t / 2, 0, 0);
    // 右邊的盒舌：從後面的摺線往前蓋住開口，前面一小段折進正面紙板裡
    this.span = d - t * 3 - GAP * 2 - 0.007; const long = this.span + TONGUE, g = new THREE.BoxGeometry(t, h - t * 2 - GAP, long, 1, 1, 64).translate(0, 0, long / 2); this.flapMesh = add(S, g, [print(boxEnd(l, Math.round((EH * long) / h), EH, TONGUE / long)), B, B, B, B, B], w / 2 - t / 2, 0, -d / 2 + t + GAP); this.flap = new Flex(g, long, (x, y, z) => [y, z, x], (u, s, n) => [n, u, s]);
    for (const up of [1, -1]) { const q = new THREE.Group(), a = d / 2 - t - 0.012, s = new THREE.Shape([[-a, 0], [a, 0], [a * 0.84, -0.2], [-a * 0.84, -0.2]].map(([x, y]) => new THREE.Vector2(x, y * up))); add(q, new THREE.ExtrudeGeometry(s, { depth: t * 0.8, bevelEnabled: false }).rotateY(-PI / 2), B); q.position.set(w / 2 - t - GAP, up * (h / 2 - t), 0); S.add(q); this.dust.push(q); }
    // 透明內襯：下盤裝車，上蓋從後緣掀開
    const { lip, w: tw, h: th, d: td } = TRAY, low = th * 0.4, up = th - low - 0.003, clear = plastic(0.045), rim = plastic(0.42), at = -th / 2 + low, o = { w: tw - lip * 2, h: td - lip * 2, lip, r: 0.05 }, edge = hoop(tw / 2, td / 2, 0.06);
    const slant = sharp(), line = sharp(null, true), solid = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, y: number, z: number) => { add(g, geo, m, 0, y, z); add(g, geo, m === rim ? line : slant, 0, y, z); };
    solid(this.tray, cup({ ...o, d: low }).rotateX(PI / 2), clear, at, 0); solid(this.tray, wire(edge, 0.0035).rotateX(PI / 2), rim, at, 0); solid(this.lid, cup({ ...o, d: up }).rotateX(-PI / 2), clear, 0, td / 2); solid(this.lid, wire(edge, 0.0035).rotateX(-PI / 2), rim, 0, td / 2); this.lid.position.set(0, at + 0.004, -td / 2); this.tray.position.z = -TRAY.back; this.tray.add(this.lid, this.seat);
    this.seat.position.set(0, -th / 2 + 0.006, 0); this.seat.rotation.y = PI; this.pose();
  }
  fit(s: THREE.Vector3) { return Math.min(CAR_LONG / s.x, (TRAY.d - TRAY.lip * 2 - 0.045) / s.z, (TRAY.h - 0.035) / s.y); }
  grip(t: Tug) {
    const { w, d } = BOX, x = this.tray.position.x, V = THREE.Vector3; if (t === 'flap') { const a = this.turned; return new V(w / 2 + Math.sin(a) * this.span, 0, -d / 2 + Math.cos(a) * this.span); }
    if (t === 'slide') return new V(w / 2 + x, -0.06, d * 0.2); if (t === 'lid') { const a = -this.lid.rotation.x; return new V(x, this.lid.position.y + Math.sin(a) * d * 0.95, -d / 2 + Math.cos(a) * d * 0.95); } return new V(x, -0.02, 0);
  }
  free() { free(this.root); }
  private turned = 0;
  pose() {
    const key = [this.flapped, this.slid, this.lifted, this.away].map((v) => v.toFixed(4)).join(); if (key === this.was) return; const old = this.was.split(',')[0]; this.was = key; if (old !== this.flapped.toFixed(4)) this.fold(); const q = smoothstep(this.flapped, 1.5, 2);
    this.dust[0].rotation.z = 112 * D * q; this.dust[1].rotation.z = -112 * D * q; this.tray.position.x = this.slid * (BOX.w + 0.1); const k = this.lifted; this.lid.rotation.x = -k * 106 * D; this.lid.position.y = this.lidY + Math.sin(Math.min(1, k * 1.6) * PI * 0.5) * 0.05; this.sleeve.position.set(-this.away * 1.7, -this.away * 0.5, 0); this.sleeve.visible = this.away < 1;
  }
  private lidY = -TRAY.h * 0.1 + 0.004;
  /** 盒舌推開時尖端貼著正面紙板的內側滑，紙板微微鼓起；滑出來之後才彈開 */
  private fold() {
    const { span } = this, push = clamp(this.flapped, 0, 1), swing = clamp((this.flapped - 1) / 0.75, 0, 1), out = Math.asin((TONGUE * 1.03) / span), e = 1 - (1 - swing) ** 3, a = out * push + (124 * D - out) * e, bow = Math.sin(push * PI * 0.5) * 0.3 * (1 - e) + 0.05 * Math.sin(e * PI), tangent = (s: number) => a + bow * Math.cos((s / span) * PI);
    this.turned = a; let z = 0; for (let i = 0; i < 48; i++) z += (Math.cos(tangent(((i + 0.5) / 48) * span)) * span) / 48; const tuck = Math.asin(clamp((span - z) / TONGUE, -1, 1)), end = tangent(span), free = end - 58 * D, inside = -PI / 2 + tuck, tip = lerp(inside, free, smoothstep(e, 0, 0.5)), crease = 0.014;
    this.flap.bend((s) => (s < span ? tangent(s) : lerp(end, tip, clamp((s - span) / crease, 0, 1))));
  }
}

// ---------- 吊卡 ----------
const DEEP = 0.42;
/** 塑膠殼平的那一片：透明度就是塑膠多厚。外框、掛孔、壓線亮一點，泡殼和小紙盒的位置挖空 */
function plate(kind: keyof typeof SHELL, hook: boolean, back: boolean) {
  const s = SHELL[kind], W = 760, H = W * s.ratio, T = H * (TAB[2] / 100), c = document.createElement('canvas'); c.width = W; c.height = Math.round(H + T); const g = c.getContext('2d')!, X = (p: number) => (p * W) / 100, Y = (p: number) => (p * H) / 100;
  const round = (x0: number, y0: number, x1: number, y1: number, r: number) => { g.moveTo(x0 + r, y0); g.arcTo(x1, y0, x1, y1, r); g.arcTo(x1, y1, x0, y1, r); g.arcTo(x0, y1, x0, y0, r); g.arcTo(x0, y0, x1, y0, r); g.closePath(); }, [h0, h1, h2, h3] = s.hole, m = (h0 + h1) / 2;
  const outline = (q: number) => { const r = 34, a = q, b = W - q, y = H - q; g.beginPath(); g.moveTo(a + r, q); if (hook) { g.lineTo(X(m - 4), q); g.lineTo(X(m - 4), Y(h2 + 2.2)); g.lineTo(X(h0 + 2), Y(h2 + 2.2)); g.lineTo(X(h0 + 2), Y(h3) + q * 0.4); g.lineTo(X(h1 - 2), Y(h3) + q * 0.4); g.lineTo(X(h1 - 2), Y(h2 + 2.2)); g.lineTo(X(m + 4), Y(h2 + 2.2)); g.lineTo(X(m + 4), q); } g.arcTo(b, q, b, y, r); g.arcTo(b, y, a, y, r); if (!back) { g.lineTo(X(TAB[1]), y); g.lineTo(X(TAB[1] - 4), y + T - 4); g.lineTo(X(TAB[0] + 4), y + T - 4); g.lineTo(X(TAB[0]), y); } g.arcTo(a, y, a, q, r); g.arcTo(a, q, b, q, r); g.closePath(); }, hole = () => { g.beginPath(); g.moveTo(X(m), Y(h2)); g.lineTo(X(h1), Y(h3) - 14); g.lineTo(X(h1) - 14, Y(h3)); g.lineTo(X(h0) + 14, Y(h3)); g.lineTo(X(h0), Y(h3) - 14); g.closePath(); };
  g.lineJoin = 'round'; outline(2); g.fillStyle = `rgba(255,255,255,${back ? 0.03 : 0.055})`; g.fill(); g.strokeStyle = 'rgba(255,255,255,.62)'; g.lineWidth = 5; g.stroke(); if (!back) { outline(13); g.strokeStyle = 'rgba(255,255,255,.17)'; g.lineWidth = 2.5; g.stroke(); if (kind === 'clear') { g.beginPath(); g.moveTo(16, Y(12.6)); g.lineTo(W - 16, Y(12.6)); g.stroke(); } }
  if (!hook) { hole(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fill(); g.globalCompositeOperation = 'source-over'; g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 5; g.stroke(); }
  if (!back) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; for (const [x0, x1, y0, y1] of [s.bubble, s.box]) { g.beginPath(); round(X(x0) + 3, Y(y0) + 3, X(x1) - 3, Math.min(Y(y1), H - 6) - 3, 22); g.fill(); } }
  return texture(c);
}
export class Blister implements Pack {
  readonly kind = 'blister'; readonly tugs: Tug[] = ['peel', 'take']; root = new THREE.Group(); seat = new THREE.Group(); w = CARD_W; h: number; readonly type; readonly front = new THREE.Group(); readonly card = new THREE.Group(); readonly small = new THREE.Group(); private skins: Flex[] = []; readonly box: THREE.Mesh; readonly board: THREE.Mesh;
  /** 塑膠殼：0..1 是掀凸耳，殼先彎；1..2 是整片往前彈開、往上翻。鬆開後背卡和小紙盒往前倒多少（0..1） */
  peeled = 0; loose = 0; /** 翻過去的速度，殼會甩一下 */ whip = 0; /** 整片殼飛走多少 */ away = 0; private was = ''; private rest: { card: THREE.Vector3; small: THREE.Vector3 };
  constructor(l: Label) {
    const kind = (this.type = kindOf(l.no)), hook = hookOf(l.no), s = SHELL[kind], W = CARD_W, H = (this.h = W * s.ratio), X = (p: number) => (p / 100 - 0.5) * W, Y = (p: number) => (0.5 - p / 100) * H, B = board(), T = (H * TAB[2]) / 100; this.root.add(this.card, this.small, this.front);
    // 背卡：有厚度的紙，滿版的那種掛孔打穿
    const [c0, c1, c2, c3] = s.card, cw = X(c1) - X(c0), ch = Y(c2) - Y(c3), cx = (X(c0) + X(c1)) / 2, R = 0.035, shape = new THREE.Shape(), a = -cw / 2, b = cw / 2; shape.moveTo(a + R, 0); shape.lineTo(b - R, 0); shape.quadraticCurveTo(b, 0, b, R); shape.lineTo(b, ch - R); shape.quadraticCurveTo(b, ch, b - R, ch);
    if (kind === 'full') { const [h0, h1, h2, h3] = s.hole, m = X((h0 + h1) / 2) - cx, l0 = X(h0) - cx, l1 = X(h1) - cx, y0 = Y(h3) - Y(c3) - 0.008, y1 = Y(h2) - Y(c3) + 0.008; if (hook) for (const [x, y] of [[m + 0.068, ch], [m + 0.068, y1 - 0.03], [l1, y1 - 0.03], [l1, y0], [l0, y0], [l0, y1 - 0.03], [m - 0.068, y1 - 0.03], [m - 0.068, ch]]) shape.lineTo(x, y); else shape.holes.push(new THREE.Path([[m, y1], [l0 - 0.008, y0 + 0.03], [l0 + 0.02, y0], [l1 - 0.02, y0], [l1 + 0.008, y0 + 0.03]].map(([x, y]) => new THREE.Vector2(x, y)))); }
    shape.lineTo(a + R, ch); shape.quadraticCurveTo(a, ch, a, ch - R); shape.lineTo(a, R); shape.quadraticCurveTo(a, 0, a + R, 0); const g = new THREE.ExtrudeGeometry(shape, { depth: 0.011, bevelEnabled: false, curveSegments: 6 }), uv = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (P.getX(i) - a) / cw, P.getY(i) / ch);
    this.board = add(this.card, g, [print(backCard(l, kind)), B], 0, 0, -0.011); const rear = new THREE.ShapeGeometry(shape, 6), rp = rear.attributes.position, ri = rear.index!, rn = rear.attributes.normal; for (let i = 0; i < rp.count; i++) { rear.attributes.uv.setXY(i, 1 - (rp.getX(i) - a) / cw, rp.getY(i) / ch); rn.setXYZ(i, 0, 0, -1); } for (let i = 0; i < ri.count; i += 3) { const q = ri.getX(i); ri.setX(i, ri.getX(i + 1)); ri.setX(i + 1, q); } add(this.card, rear, print(cardBack(l, kind)), 0, 0, -0.0118); this.card.position.set(cx, Y(c3), -0.004);
    // 車站的地方：透明的小平台，前面一道低低的擋邊
    const clear = plastic(0.05), rim = plastic(0.4), [k0, k1, floor] = s.car, seatY = Y(floor) - Y(c3), sx = (X(k0) + X(k1)) / 2 - cx, pw = X(k1) - X(k0) + 0.16; add(this.card, new THREE.BoxGeometry(pw, 0.008, DEEP - 0.02), clear, sx, seatY - 0.007, DEEP / 2 + 0.008); add(this.card, new THREE.BoxGeometry(pw, 0.004, 0.006), rim, sx, seatY - 0.004, DEEP - 0.004); this.seat.position.set(sx, seatY, DEEP / 2 + 0.006); this.seat.rotation.y = PI; this.card.add(this.seat);
    // 小紙盒：就是同一個紙盒，正面整張縮小
    const [b0, b1, b2, b3] = s.box, bw = X(b1) - X(b0), bh = bw / FACE.ratio, grey = new THREE.MeshPhysicalMaterial({ color: greyOf(l.color), roughness: 0.5, clearcoat: 0.7 }), tint = new THREE.MeshPhysicalMaterial({ color: l.color, roughness: 0.5, clearcoat: 0.7 }); this.box = add(this.small, new THREE.BoxGeometry(bw, bh, DEEP - 0.012), [grey, tint, print(boxTop(l, DEEP / bw)), print(boxBottom(l, DEEP / bw)), print(boxFace(l, 1340)), grey], 0, bh / 2, -(DEEP - 0.012) / 2); this.small.position.set((X(b0) + X(b1)) / 2, (Y(b2) + Y(b3)) / 2 - bh / 2, DEEP - 0.004);
    // 塑膠殼：平片、車的泡殼、小紙盒那格、外框亮邊，一起彎
    const tex = plate(kind, hook, false), flat = new THREE.PlaneGeometry(W, H + T, 2, 72).translate(0, -T / 2, 0), slant = sharp(), line = sharp(null, true), skin = (geo: THREE.BufferGeometry, m: THREE.Material, near: THREE.Material = m === rim ? line : slant) => { this.skins.push(new Flex(geo, H + T, (x, y, z) => [x, H / 2 - y, z], (u, q, n) => [u, H / 2 - q, n])); for (const k of [m, near]) add(this.front, geo, k).frustumCulled = false; };
    skin(flat, plastic(0, tex), sharp(tex)); const pocket = (x0: number, x1: number, y0: number, y1: number, d: number, m: number, r = 0.05, e = 0.04) => { const w = X(x1) - X(x0) + m * 2, h = Y(y0) - Y(y1) + m * 2, x = (X(x0) + X(x1)) / 2, y = (Y(y0) + Y(y1)) / 2; skin(cup({ w, h, d, r, e, draft: 0.006 }).translate(x, y, 0), clear); skin(wire(hoop(w / 2 - e - 0.006, h / 2 - e - 0.006, r * 0.6), 0.0028, d - 0.0005).translate(x, y, 0), rim); };
    pocket(s.bubble[0], s.bubble[1], s.bubble[2], s.bubble[3], DEEP + 0.03, 0); const my = (b2 + b3) / 2, half = ((bh / H) * 100) / 2; pocket(b0, b1, my - half, my + half, DEEP + 0.016, 0.018, 0.018, 0.022);
    const o = hoop(W / 2 - 0.004, H / 2 - 0.004, 0.066); skin(wire(o, 0.0045), rim); const bk = add(this.root, new THREE.PlaneGeometry(W, H + T).translate(0, -T / 2, 0), plastic(0, plate(kind, hook, true)), 0, 0, -0.03); bk.renderOrder = -1;
    this.rest = { card: this.card.position.clone(), small: this.small.position.clone() }; this.pose();
  }
  fit(s: THREE.Vector3) { const t = SHELL[this.type], room = ((t.car[2] - t.bubble[2]) / 100) * this.h; return Math.min(CAR_LONG / s.x, (DEEP - 0.03) / s.z, (room - 0.03) / s.y); }
  pose() {
    const key = [this.peeled, this.loose, this.whip, this.away].map((v) => v.toFixed(4)).join(); if (key === this.was) return; const old = this.was.split(','); this.was = key; const { h } = this, L = h * (1 + TAB[2] / 100), p = clamp(this.peeled, 0, 1), f = clamp(this.peeled - 1, 0, 1), pop = smoothstep(f, 0, 0.3), flip = smoothstep(f, 0.2, 1);
    if (old[0] !== this.peeled.toFixed(4) || old[2] !== this.whip.toFixed(4) || old[3] !== this.away.toFixed(4)) { const tilt = 158 * flip * D, tab = 62 * p * (1 - pop) * D, out = 0.15 * p * (1 - pop); for (const s of this.skins) s.bend((q) => tilt - this.whip * (q / L) ** 2 * 1.6 + tab * smoothstep(q, h, L), (q) => out * (q / L) ** 2); this.front.position.set(0, flip * 0.12 + this.away * this.away * 2.6, pop * 0.5 - this.away * 0.8); this.front.visible = this.away < 1; }
    const k = this.loose, e = k * k * (3 - 2 * k); this.card.rotation.x = 4 * D * e; this.small.position.set(this.rest.small.x, this.rest.small.y - 0.085 * e, this.rest.small.z + 0.035 * e); this.small.rotation.x = 8 * D * e;
  }
  grip(t: Tug) {
    if (t === 'take') return this.seat.position.clone().add(this.card.position).add(new THREE.Vector3(0, 0.12, 0.05)); const p = clamp(this.peeled, 0, 1), a = 40 * p * D, l = (this.h * TAB[2]) / 200; return new THREE.Vector3(((TAB[0] + TAB[1]) / 200 - 0.5) * this.w, -this.h / 2 - Math.cos(a) * l, 0.15 * p + Math.sin(a) * l);
  }
  free() { free(this.root); }
}
