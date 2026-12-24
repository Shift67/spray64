import * as THREE from 'three';
import { tuning } from './tuning';
import { KIND_ID, PALETTE, paletteOf, type Can } from './cans';
import type { DripQuad } from './drips';

/**
 * 漆膜模擬。1024x1024，每個點記錄：
 *   state：R 厚度（1.0 = 理想） G 濕度（0..1） B 橘皮（0..1） A 垂流留下的隆起
 *   color：RGB 漆色（線性） A 金屬感
 *   fin：R 底漆 G 亮面（1）到消光（0） B 金油厚度的一半 A 螢光
 * 每個貼圖點先烘好車身座標與法線，噴漆時逐點判斷是否落在噴錐裡，
 * 所以跨 UV 接縫的噴痕是連續的。貼了膠帶的地方（mask）漆只會落在膠帶上。噴漆途中完全不讀回 GPU。
 */
export const FILM_SIZE = 1024;
/** 可以連續復原幾筆 */
export const UNDO_STEPS = 3;
const MAX_SPOTS = 8, MAX_QUADS = 40 * 5;
/** 1 公分換算成場景單位：1:64 車長約 7 公分 = 2 單位 */
export const CM = 2 / 7;

export interface Spot { nozzle: THREE.Vector3; dir: THREE.Vector3; seconds: number }
/** 車殼上的取樣點（見 drips.ts）：計分、進度跟畫面靠它對齊 */
export interface Samples { pos: Float32Array; nrm: Float32Array; uv: Float32Array; n: number }
/** 這個距離噴出來的漆有多粗（0..1）。GPU 與 CPU 都用這一條 */
export const peelAt = (cm: number) => THREE.MathUtils.smoothstep(cm, tuning.peelStart - 1, 25);
/** 沒有底漆時，光滑的金屬抓得住多少漆（0..1） */
export const grip = (primer: number, film: number, bare: number) => bare + (1 - bare) * Math.min(1, Math.max(primer, film * 1.2));
/** 讀回取樣點用的小貼圖寬度；每點讀三個貼圖各四個數字 */
const GATHER_W = 80;
export const GATHER = 12;

/** 出廠時的車色：沒噴到漆的地方就是這個。split 是上下雙色的分界高度（車身座標） */
export interface Base { lo: THREE.Vector4; hi: THREE.Vector4; split: number; /** 1 = 沒上漆的素材，0 = 出廠就有烤漆 */ raw: number; /** 烤漆的亮面 1 .. 消光 0、金油 0..1，跟噴漆罐同一套 */ sheen: number; clear: number; /** 抓漆力 */ grip: number }
export const MAX_KNOTS = 64;
/** 一條膠帶：沿著車殼表面的一串點，half 是半寬，cut 是撕到哪（長度，從頭開始） */
export interface Strip { half: number; p: number[]; n: number[]; cut: number }

const VERT = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }';
const PASS = { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: VERT } as const;
/** 漆霧會繞到多側面、多深的縫裡。CPU 的取樣點用同樣的數字 */
export const WRAP = -0.12, NOOK = 0.2, MIST = 0.22;
/** 這一格吃到多少漆：噴錐、距離、正不正對、有沒有被擋住 */
const SPRAY = /* glsl */ `
  uniform sampler2D tPos, tNrm, tVis; uniform mat4 uVisView, uVisProj; uniform int uCount; uniform vec3 uNozzle[${MAX_SPOTS}], uDir[${MAX_SPOTS}]; uniform float uAmount[${MAX_SPOTS}]; uniform float uCone, uReach, uGrain, uSeed;
  float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // 看不到的地方噴不到；只差一點點的死角，飄進去的漆霧還是會慢慢上色
  float visible(vec3 p, float slope){
    vec4 v = uVisView * vec4(p, 1.); vec4 c = uVisProj * v; ivec2 px = ivec2((c.xy / c.w * .5 + .5) * 1024.); float bias = .03 + .03 * slope, s = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float d = texelFetch(tVis, clamp(px + ivec2(x, y) * 2, ivec2(0), ivec2(1023)), 0).r; s += (d == 0. || -v.z < d + bias) ? 1. : -v.z < d + ${NOOK.toFixed(2)} ? ${MIST.toFixed(2)} : 0.; }
    return s / 9.;
  }
  float sprayed(ivec2 at, vec3 p, vec3 N){
    float add = 0., slope = 0.;
    for (int i = 0; i < uCount; i++) {
      vec3 r = p - uNozzle[i]; float along = dot(r, uDir[i]); if (along <= .05) continue;
      float q = length(r - uDir[i] * along) / (along * uCone); if (q > 3.6) continue;
      float cosv = -dot(N, normalize(r)), face = smoothstep(${WRAP.toFixed(2)}, .45, cosv), g = exp(-.5 * q * q) - .0015; if (g <= 0. || face <= 0.) continue;
      float grain = clamp(uGrain * (.35 + .45 * q), 0., .95), k = step(.86, hash(vec2(at) + uSeed * 61.7 + float(i) * 17.3));
      add += uAmount[i] * g * face * (uReach * uReach) / (along * along) * mix(1., k / .14, grain); slope = max(slope, 1. - cosv);
    }
    return add > 0. ? add * visible(p, slope) : 0.;
  }`;

const target = (count: number, type: THREE.TextureDataType, size = FILM_SIZE) => new THREE.WebGLRenderTarget(size, size, { count, type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
const filmTarget = () => { const t = target(3, THREE.HalfFloatType); t.textures[2].type = THREE.UnsignedByteType; return t; };

export class Film {
  private rt = [filmTarget(), filmTarget()]; private cur = 0;
  private sim: THREE.ShaderMaterial; private over: THREE.ShaderMaterial; private quad: THREE.Mesh<THREE.BufferGeometry, THREE.Material>; private cam = new THREE.Camera();
  /** 剩多少秒還有濕漆；0 就不用再跑乾燥 */
  private wetFor = 0; private dryDebt = 0;
  /** 每個貼圖點的車身座標（w = 1 有車殼、0.5 島外補的邊）、法線、橘皮紋路。換車時重算 */
  private pos = dataTexture(new Float32Array(FILM_SIZE ** 2 * 4), THREE.RGBAFormat, THREE.FloatType); private nrm = dataTexture(new Uint8Array(FILM_SIZE ** 2 * 4), THREE.RGBAFormat, THREE.UnsignedByteType);
  private rough = dataTexture(new Uint8Array(FILM_SIZE ** 2), THREE.RedFormat, THREE.UnsignedByteType, THREE.LinearFilter);
  /** 膠帶：mask R 蓋住多少、G 離邊緣多遠；tape 是噴在膠帶上的漆（RGB 顏色、A 多厚） */
  private mask = target(1, THREE.UnsignedByteType); private tape = target(1, THREE.UnsignedByteType);
  /** 給材質用，永遠指向最新的貼圖 */
  readonly uniforms = { tFilm: { value: this.rt[0].textures[0] }, tPaint: { value: this.rt[0].textures[1] }, tFin: { value: this.rt[0].textures[2] }, tDrip: { value: null as THREE.Texture | null }, tPeel: { value: this.rough }, tMask: { value: this.mask.texture }, tTape: { value: this.tape.texture } };
  /** 這台車的出廠色 */
  readonly base = { uLo: { value: new THREE.Vector4(0.1, 0.12, 0.14, 0.65) }, uHi: { value: new THREE.Vector4(0.1, 0.12, 0.14, 0.65) }, uSplit: { value: 9 }, uBaseGloss: { value: 0 }, uBaseRaw: { value: 1 }, uBaseFin: { value: new THREE.Vector2(1, 0) }, uGrip: { value: 0.62 } };

  // 這一格的漆滴：R 痕跡高度 G 漆色編號 B 圓珠高度（只顯示、不留下） A 濕度
  private dripRt = new THREE.WebGLRenderTarget(FILM_SIZE, FILM_SIZE, { type: THREE.HalfFloatType, depthBuffer: false });
  private dripGeo = new THREE.BufferGeometry(); private dripMesh: THREE.Mesh; private dripState: 'none' | 'fresh' | 'shown' = 'none';
  private vis = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); private visCam = new THREE.PerspectiveCamera();
  private visMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1. / gl_FragCoord.w, 0., 0., 1.); }' });
  /** 換過車或零件之後，貼圖座標算好了沒 */
  ready = false;

  constructor(private renderer: THREE.WebGLRenderer, private samples: Samples) {
    const { pos, nrm } = this; this.dripMesh = this.buildDripPass(pos); this.uniforms.tDrip.value = this.dripRt.texture;
    const v3 = () => Array.from({ length: MAX_SPOTS }, () => new THREE.Vector3());
    const gun = {
      tPos: { value: pos }, tNrm: { value: nrm }, tVis: { value: this.vis.texture }, uVisView: { value: new THREE.Matrix4() }, uVisProj: { value: new THREE.Matrix4() },
      uCount: { value: 0 }, uNozzle: { value: v3() }, uDir: { value: v3() }, uAmount: { value: new Float32Array(MAX_SPOTS) }, uCone: { value: 0 }, uReach: { value: 1 }, uGrain: { value: 0 }, uSeed: { value: 0 }, uPaint: { value: new THREE.Vector4() },
    };
    this.sim = new THREE.ShaderMaterial({
      ...PASS,
      uniforms: {
        ...gun, ...this.base, tState: { value: null }, tColor: { value: null }, tFinIn: { value: null }, tMask: { value: this.mask.texture }, tDrip: { value: this.dripRt.texture }, uDrip: { value: false }, uPalette: { value: PALETTE }, uPeel: { value: 0 }, uKind: { value: 0 }, uSheen: { value: 1 }, uSeal: { value: 0 },
        uDry: { value: 0 }, uLevel: { value: 0 }, uTake: { value: 1 }, uMax: { value: 4 }, uFill: { value: 0 }, uRubN: { value: 0 }, uRub: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uRubMuch: { value: 0 }, uPress: { value: 0 }, uWipe: { value: new THREE.Vector4() },
      },
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler2D;
        layout(location = 0) out vec4 oState; layout(location = 1) out vec4 oColor; layout(location = 2) out vec4 oFin;
        uniform sampler2D tState, tColor, tFinIn, tMask, tDrip; uniform bool uDrip; uniform vec4 uPalette[${PALETTE.length}]; uniform float uPeel, uSheen, uSeal; uniform int uKind;
        uniform float uDry, uMax, uLevel, uTake, uFill; uniform vec4 uPaint, uLo, uHi; uniform float uSplit, uGrip; uniform int uRubN; uniform vec4 uRub[8]; uniform float uRubMuch, uPress; uniform vec4 uWipe;
        ${SPRAY}
        void main(){
          ivec2 at = ivec2(gl_FragCoord.xy); vec4 P = texelFetch(tPos, at, 0);
          vec2 uv = gl_FragCoord.xy / ${FILM_SIZE}.;
          if (P.w == 0. || (uWipe.z > 0. && all(greaterThan(uv, uWipe.xy)) && all(lessThan(uv, uWipe.xy + uWipe.zz)))) { oState = oColor = vec4(0.); oFin = vec4(0., 1., 0., 0.); return; }
          vec4 st = texelFetch(tState, at, 0), col = texelFetch(tColor, at, 0), fin = texelFetch(tFinIn, at, 0);
          vec3 N = normalize(texelFetch(tNrm, at, 0).xyz * 2. - 1.); float open = 1. - texelFetch(tMask, at, 0).r;
          float raw = open > 0. && uCount > 0 ? sprayed(at, P.xyz, N) * open : 0.;
          if (uFill > 0.) raw = uKind == 4 ? uFill * open : max(0., uFill - st.r) * open;
          float add = raw, soak = raw;
          if (uFill <= 0. && uKind != 4) { soak *= mix(uGrip, 1., clamp(max(fin.r, st.r * 1.2), 0., 1.)); add = soak * mix(1., uTake, smoothstep(.8, 1.4, st.r)); }
          // 流平：濕漆會把顆粒抹平；兩點之間取較小的流動性，總漆量不變
          float level = uLevel * st.g * smoothstep(.12, .5, st.r);
          if (level > 0.) {
            float flux = 0.;
            for (int i = 0; i < 8; i++) {
              float a = float(i) * .7854; ivec2 o = at + ivec2(round(vec2(cos(a), sin(a)) * 1.45)); if (texelFetch(tPos, o, 0).w == 0. || texelFetch(tMask, o, 0).r > .5 != open < .5) continue;
              vec2 q = texelFetch(tState, o, 0).rg; flux += min(level, uLevel * q.g * smoothstep(.12, .5, q.r)) * (q.r - st.r);
            }
            st.r += flux / 8.;
          }
          st.g = max(0., st.g - uDry);
          if (add > 0. && uKind == 4) {                                   // 金油：不改顏色，只改亮度
            float k = 1. - exp(-add * 3.); fin.b = min(1., fin.b + add * mix(1., uTake, smoothstep(.8, 1.4, fin.b * 2.)) * .5); fin.g = mix(fin.g, uSheen, k); st.b = mix(st.b, uPeel, k * .8); st.g = min(1., st.g + add * 5.);
          } else if (add > 0.) {
            float over = 1. - exp(-raw * (uKind == 1 ? 6. : 4.5)), share = add / (st.r + add);
            if (uKind == 2) {                                             // 透明漆：讓底下的顏色透上來，越厚越深
              vec4 base = P.y > uSplit ? uHi : uLo, from = mix(vec4(base.rgb * 2.2, base.a), col, smoothstep(0., .3, st.r));
              col = vec4(from.rgb * pow(max(uPaint.rgb, vec3(.02)), vec3(add * 1.15)), from.a); fin.g = mix(fin.g, 1., over); add *= .5;
            } else if (uKind == 3) {                                      // 螢光漆：底下要是白的才亮
              float lit = max(smoothstep(.45, .72, dot(col.rgb, vec3(.3, .6, .1)) * smoothstep(.2, .7, st.r)), fin.a);
              col = mix(col, vec4(uPaint.rgb * mix(.32, 1., lit), 0.), max(over, share)); fin.a = mix(fin.a, lit, over); fin.g = mix(fin.g, uSheen, max(over, share));
            } else {
              col = mix(col, uPaint, max(over, share)); fin.g = mix(fin.g, uSheen, max(over, share)); fin.a *= 1. - over;
              if (uKind == 1) { fin.r = min(1., fin.r + raw * 1.5); add *= .7; }
            }
            fin.b = mix(fin.b, uSeal, uSeal > 0. ? max(over, share) : over);   // 新漆蓋掉金油；調好的原色自己帶著金油
            st.b = mix(st.b, uPeel, share); st.r = min(uMax, st.r + add); st.g = min(1., st.g + soak * 5.);
          }
          if (add > 0. && uFill <= 0.) fin += (hash(vec2(at) + uSeed * 97.) - .5) / 255.;   // 這張只有 8 位元：每格一點點的量要靠抖動才累積得起來
          if (uRubN > 0) {                                                // 砂紙、鋸子：把漆磨掉
            float w = 0.; for (int i = 0; i < uRubN; i++) { float d = distance(P.xyz, uRub[i].xyz) / uRub[i].w; if (d < 1.) w = max(w, 1. - d * d); }
            if (uPress > 0.) { st.a = max(st.a, w * uPress); st.b = max(st.b, w * .8); fin.g *= 1. - w * .85; fin.b *= 1. - w; }   // 指紋：壓出一圈一圈凸起來的霧面
            else { float left = max(0., 1. - w * uRubMuch); st.r *= left; st.a *= left; fin.r *= left; fin.b *= left; fin.a *= left; }
          }
          if (uDrip && open > .5) {
            vec4 d = texelFetch(tDrip, at, 0); float h = max(d.r, d.b);
            if (h > 0.) { float on = smoothstep(0., .2, h); st.a = max(st.a, d.r); st.g = max(st.g, on * d.a); if (st.r > .3) col = mix(col, uPalette[int(d.g + .5)], on * (uPalette[int(d.g + .5)].a < 0. ? 0. : 1.)); }
          }
          oState = st; oColor = col; oFin = fin;
        }`,
    });
    // 噴在膠帶上的漆，用混色疊上去就好
    this.over = new THREE.ShaderMaterial({
      ...PASS, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true, uniforms: { ...gun, tMask: { value: this.mask.texture } },
      fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D tMask; uniform vec4 uPaint; out vec4 o; ${SPRAY}
        void main(){ ivec2 at = ivec2(gl_FragCoord.xy); if (texelFetch(tMask, at, 0).r < .02) discard; vec4 P = texelFetch(tPos, at, 0); if (P.w == 0.) discard; o = vec4(sqrt(uPaint.rgb), 1. - exp(-4. * sprayed(at, P.xyz, normalize(texelFetch(tNrm, at, 0).xyz * 2. - 1.)))); }`,
    });
    this.quad = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2), this.sim); this.quad.frustumCulled = false;
    this.clear();
  }

  // ---------- 換車 ----------
  private body!: THREE.Mesh; private texel = 0.004;
  /** skin：所有會上漆的零件合成的一份。取樣點要先備好（Drips.load）。切成小段，全部跑完才能噴 */
  *load(body: THREE.Mesh, skin: THREE.BufferGeometry, car: THREE.Object3D, texel: number) {
    this.ready = false; this.body = body; this.texel = texel; car.traverse((o) => { if (o.userData.ghost) o.layers.disable(1); else o.layers.enable(1); }); // 可見度圖只畫車
    yield* bake(skin, this.pos.image.data as Float32Array, this.nrm.image.data as Uint8Array, this.rough.image.data as Uint8Array);
    this.pos.needsUpdate = this.nrm.needsUpdate = this.rough.needsUpdate = true; this.loadGather(); this.ready = true;
  }
  setBase(b: Base) { const u = this.base; u.uLo.value.copy(b.lo); u.uHi.value.copy(b.hi); u.uSplit.value = b.split; u.uBaseGloss.value = 0; u.uBaseRaw.value = b.raw; u.uBaseFin.value.set(b.sheen, b.clear); u.uGrip.value = b.grip; }
  private wipeRt(t: THREE.WebGLRenderTarget, alpha = 0) { const r = this.renderer, a = r.getClearAlpha(), c = r.getClearColor(new THREE.Color()); r.setClearColor(0, alpha); r.setRenderTarget(t); r.clear(); r.setRenderTarget(null); r.setClearColor(c, a); }
  clear() {
    for (const t of this.rt) this.wipeRt(t);
    this.wipeRt(this.dripRt); this.dripState = 'none'; this.forget(); this.setStrips([]); this.wipeRt(this.tape); this.wetFor = 0;
  }
  /** 換了零件：那一格貼圖上的漆清掉 */
  wipe([x, y, s]: [number, number, number]) { const u = this.sim.uniforms; u.uWipe.value.set(x, y, s, 0); u.uCount.value = 0; this.step(0); u.uWipe.value.set(0, 0, 0, 0); this.forget(); }

  /** 從目前視角畫一張深度圖。車或鏡頭動了才需要重畫，按著噴的時候是固定的。 */
  updateVisibility(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.renderer, bg = scene.background, u = this.sim.uniforms;
    this.visCam.copy(camera, false); this.visCam.layers.set(1); this.visCam.updateMatrixWorld(true); scene.updateMatrixWorld(); scene.overrideMaterial = this.visMat; scene.background = null;
    r.setRenderTarget(this.vis); r.setClearColor(0, 0); r.clear(); r.render(scene, this.visCam); r.setRenderTarget(null); scene.overrideMaterial = null; scene.background = bg;
    u.uVisView.value.multiplyMatrices(this.visCam.matrixWorldInverse, this.body.matrixWorld); u.uVisProj.value.copy(camera.projectionMatrix);
  }

  // ---------- 噴 ----------
  private load1(can: Can) { const u = this.sim.uniforms, p = PALETTE[paletteOf(can)]; u.uPaint.value.copy(p); u.uSeal.value = can.clear ?? 0; u.uKind.value = KIND_ID[can.kind]; u.uSheen.value = can.sheen; u.uMax.value = tuning.maxFilm; u.uTake.value = tuning.thickTake; }
  /** 噴（spots 為車身座標，size 是 13 公分時的噴幅）。漆量只跟秒數有關，跟格數無關。 */
  spray(spots: Spot[], can: Can, cm: number, size: number, dt: number) {
    const u = this.sim.uniforms; this.load1(can);
    // 錐角固定 → 距離遠自然變大變薄；density 讓近距離濃度可調
    u.uCone.value = size / (13 * CM); u.uReach.value = cm * CM; u.uGrain.value = can.id === 'mix' ? 0 : tuning.grain;   /* 補漆的邊緣要看不出來，不留噴點 */ u.uPeel.value = peelAt(cm);
    const rate = tuning.flow * (13 / cm) ** tuning.nearDense, r = this.renderer;
    for (let i = 0; i < spots.length; i += MAX_SPOTS) {
      const part = spots.slice(i, i + MAX_SPOTS);
      part.forEach((s, k) => { u.uNozzle.value[k].copy(s.nozzle); u.uDir.value[k].copy(s.dir); u.uAmount.value[k] = s.seconds * rate; });
      u.uCount.value = part.length; u.uSeed.value = Math.random();
      if (this.taped && can.kind !== 'clear') { this.quad.material = this.over; const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(this.tape); r.render(this.quad as unknown as THREE.Scene, this.cam); r.setRenderTarget(null); r.autoClear = auto; this.quad.material = this.sim; }
      this.step(i === 0 ? dt + this.dryDebt : 0); if (i === 0) this.dryDebt = 0;
    }
    u.uCount.value = 0; this.wetFor = tuning.dryTime + 0.2;
  }
  /** 整台一次上好（膠帶以外），立刻乾。做出廠塗裝、測試用 */
  fill(can: Can, level = 1) { const u = this.sim.uniforms; this.load1(can); u.uCount.value = 0; u.uPeel.value = 0; u.uFill.value = level; this.step(0); u.uFill.value = 0; this.step(tuning.dryTime); }
  /** 磨掉漆。spots：車身座標加半徑。press：不磨，改成壓出紋路 */
  rub(spots: THREE.Vector4[], much: number, press = 0) {
    const u = this.sim.uniforms; u.uCount.value = 0; u.uRubMuch.value = Math.min(1, much); u.uPress.value = press;
    for (let i = 0; i < spots.length; i += 8) { const part = spots.slice(i, i + 8); part.forEach((s, k) => u.uRub.value[k].copy(s)); u.uRubN.value = part.length; this.step(0); }
    u.uRubN.value = 0;
  }

  // ---------- 膠帶 ----------
  private taped = false;
  private stripMat = new THREE.ShaderMaterial({
    ...PASS, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true,
    uniforms: { tPos: { value: this.pos }, tNrm: { value: this.nrm }, uP: { value: Array.from({ length: MAX_KNOTS }, () => new THREE.Vector4()) }, uN: { value: Array.from({ length: MAX_KNOTS }, () => new THREE.Vector3()) }, uLen: { value: 0 }, uHalf: { value: 0 }, uCut: { value: 0 }, uTexel: { value: 0.004 }, uLo: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() } },
    fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D tPos, tNrm; uniform vec4 uP[${MAX_KNOTS}]; uniform vec3 uN[${MAX_KNOTS}]; uniform int uLen; uniform float uHalf, uCut, uTexel; uniform vec3 uLo, uUp; out vec4 o;
      void main(){ ivec2 at = ivec2(gl_FragCoord.xy); vec4 P = texelFetch(tPos, at, 0); if (P.w == 0. || any(lessThan(P.xyz, uLo)) || any(greaterThan(P.xyz, uUp))) discard; vec3 N = normalize(texelFetch(tNrm, at, 0).xyz * 2. - 1.); float best = 9., far = (uHalf + .13) * (uHalf + .13);
        for (int i = 0; i < uLen - 1; i++) {
          vec3 a = uP[i].xyz, ab = uP[i + 1].xyz - a, r = P.xyz - a; float L2 = max(dot(ab, ab), 1e-9), t = dot(r, ab) / L2;
          if ((i == 0 && t < 0.) || (i == uLen - 2 && t > 1.)) continue; t = clamp(t, 0., 1.); r -= ab * t; if (dot(r, r) > far) continue;
          vec3 n = normalize(mix(uN[i], uN[i + 1], t)); if (dot(N, n) < -.3 || mix(uP[i].w, uP[i + 1].w, t) < uCut) continue;
          best = min(best, length(r));
        }
        float e = uHalf - best, on = clamp(.5 + e / uTexel, 0., 1.); if (on <= 0.) discard; o = vec4(on, clamp(e / .02, 0., 1.), 0., 1.); }`,
  });
  /** 其他膠帶畫好存一份，正在貼、正在撕的那條（live）每一格只重算它自己 */
  private still = this.mask.clone(); private stillOf: Strip[] | null = null;
  private stillMat = new THREE.ShaderMaterial({ ...PASS, uniforms: { tFrom: { value: this.still.texture } }, fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D tFrom; out vec4 o; void main(){ o = texelFetch(tFrom, ivec2(gl_FragCoord.xy), 0); }` });
  setStrips(list: Strip[], live?: Strip) {
    this.taped = list.length > 0; const rest = live ? list.filter((s) => s !== live) : list, old = this.stillOf;
    if (!live || !old || old.length !== rest.length || rest.some((s, i) => s !== old[i])) { const to = live ? this.still : this.mask; this.wipeRt(to); this.drawStrips(rest, to); this.stillOf = live ? rest : null; }
    if (!live) return; const r = this.renderer; this.quad.material = this.stillMat; r.setRenderTarget(this.mask); r.render(this.quad as unknown as THREE.Scene, this.cam); this.drawStrips([live], this.mask);
  }
  private drawStrips(list: Strip[], to: THREE.WebGLRenderTarget) {
    const r = this.renderer, u = this.stripMat.uniforms, auto = r.autoClear, box = new THREE.Box3(), p = new THREE.Vector3(); r.autoClear = false; this.quad.material = this.stripMat; r.setRenderTarget(to);
    for (const s of list) {
      const n = Math.min(MAX_KNOTS, s.p.length / 3); let len = 0; box.makeEmpty();
      for (let i = 0; i < n; i++) { if (i) len += Math.hypot(s.p[i * 3] - s.p[i * 3 - 3], s.p[i * 3 + 1] - s.p[i * 3 - 2], s.p[i * 3 + 2] - s.p[i * 3 - 1]); u.uP.value[i].set(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2], len); u.uN.value[i].fromArray(s.n, i * 3); if (len >= s.cut || i === n - 1) { if (i) box.expandByPoint(p.fromArray(s.p, i * 3 - 3)); box.expandByPoint(p.fromArray(s.p, i * 3)); } }
      u.uLo.value.copy(box.min).subScalar(s.half + 0.13); u.uUp.value.copy(box.max).addScalar(s.half + 0.13);
      u.uLen.value = n; u.uHalf.value = s.half; u.uCut.value = s.cut; u.uTexel.value = this.texel * 1.4; r.render(this.quad as unknown as THREE.Scene, this.cam);
    }
    r.setRenderTarget(null); r.autoClear = auto; this.quad.material = this.sim;
  }
  /** 剛貼上的膠帶是乾淨的 */
  freshTape() { this.wipeRt(this.tape); }

  // ---------- 讀回取樣點 ----------
  private gatherRt = new THREE.WebGLRenderTarget(GATHER_W, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private gatherMat = new THREE.ShaderMaterial({
    ...PASS, uniforms: { tFrom: { value: null as THREE.Texture | null }, tPos: { value: this.pos }, tUv: { value: null as THREE.DataTexture | null }, uScale: { value: new THREE.Vector4(1, 1, 1, 1) }, uSqrt: { value: false } },
    // 一個取樣點代表約 11 個貼圖點寬，取一小圈平均，顆粒才不會讓數字亂跳
    fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D tFrom, tPos, tUv; uniform vec4 uScale; uniform bool uSqrt; out vec4 o;
      void main(){ ivec2 at = ivec2(texelFetch(tUv, ivec2(gl_FragCoord.xy), 0).xy * ${FILM_SIZE}.); vec4 s = texelFetch(tFrom, at, 0); float n = 1.;
        for (int i = 0; i < 8; i++) { float a = float(i) * .7854; ivec2 q = at + ivec2(round(vec2(cos(a), sin(a)) * 3.)); if (texelFetch(tPos, q, 0).w > .75) { s += texelFetch(tFrom, q, 0); n += 1.; } }
        s = s / n * uScale; o = uSqrt ? sqrt(max(s, 0.)) : s; }`,
  });
  private loadGather() { this.uvTexture(this.samples.uv, this.samples.n); }
  private uvTexture(uv: Float32Array, n: number) {
    const h = Math.max(1, Math.ceil(n / GATHER_W)), at = new Float32Array(GATHER_W * h * 4), t = this.gatherMat.uniforms.tUv;
    for (let i = 0; i < n; i++) { at[i * 4] = uv[i * 2]; at[i * 4 + 1] = uv[i * 2 + 1]; }
    t.value?.dispose(); t.value = new THREE.DataTexture(at, GATHER_W, h, THREE.RGBAFormat, THREE.FloatType); t.value.needsUpdate = true; this.gatherRt.setSize(GATHER_W, h);
  }
  /**
   * 讀回每個取樣點上真正的漆膜，每點 12 個數字：厚度、濕度、橘皮、垂流、紅、綠、藍、金屬、底漆、亮面、金油、螢光。
   * 只有幾千個像素，但噴漆途中還是不讀。
   */
  gather() { return this.pull(this.samples.n); }
  /** 讀這幾個貼圖座標上的漆膜（補漆蓋住了沒） */
  peek(uv: Float32Array, n: number) {
    const u = this.gatherMat.uniforms, was = u.tUv.value, h = this.gatherRt.height; u.tUv.value = null; this.uvTexture(uv, n); const out = this.pull(n);
    (u.tUv.value as THREE.DataTexture | null)?.dispose(); u.tUv.value = was; this.gatherRt.setSize(GATHER_W, h); return out;
  }
  private pull(n: number) {
    const r = this.renderer, w = this.gatherRt.width, h = this.gatherRt.height, bytes = new Uint8Array(w * h * 4), out = new Float32Array(n * GATHER), u = this.gatherMat.uniforms;
    for (let k = 0; k < 3; k++) {
      u.tFrom.value = this.rt[this.cur].textures[k]; u.uScale.value.set(k ? 1 : 1 / tuning.maxFilm, 1, 1, 1); u.uSqrt.value = k === 1;
      this.quad.material = this.gatherMat; r.setRenderTarget(this.gatherRt); r.render(this.quad as unknown as THREE.Scene, this.cam); this.quad.material = this.sim; r.setRenderTarget(null); r.readRenderTargetPixels(this.gatherRt, 0, 0, w, h, bytes);
      for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { const v = bytes[i * 4 + c] / 255; out[i * GATHER + k * 4 + c] = k === 1 ? v * v : k || c ? v : v * tuning.maxFilm; }
    }
    return out;
  }

  // ---------- 復原、存檔 ----------
  private saves: THREE.WebGLRenderTarget[] = []; private spare: THREE.WebGLRenderTarget[] = [];
  private copyMat = new THREE.ShaderMaterial({
    ...PASS, uniforms: { a: { value: null }, b: { value: null }, c: { value: null }, uIn: { value: new THREE.Vector2(1, 1) } },
    // uIn：厚度的倍率、顏色的次方（存檔用 8 位元，讀回來要還原）
    fragmentShader: `precision highp float; uniform sampler2D a, b, c; uniform vec2 uIn; layout(location = 0) out vec4 x; layout(location = 1) out vec4 y; layout(location = 2) out vec4 z;
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); x = texelFetch(a, p, 0) * vec4(uIn.x, 1., 1., 1.); y = pow(max(texelFetch(b, p, 0), 0.), vec4(uIn.y)); z = texelFetch(c, p, 0); }`,
  });
  private copy(from: THREE.Texture[], to: THREE.WebGLRenderTarget, scale = 1, power = 1) {
    const u = this.copyMat.uniforms; u.a.value = from[0]; u.b.value = from[1]; u.c.value = from[2]; u.uIn.value.set(scale, power);
    this.quad.material = this.copyMat; this.renderer.setRenderTarget(to); this.renderer.render(this.quad as unknown as THREE.Scene, this.cam); this.renderer.setRenderTarget(null); this.quad.material = this.sim;
  }
  /** 每一筆真的噴到車之前呼叫；全在 GPU 上複製，不讀回 */
  save() { const to = this.saves.length >= UNDO_STEPS ? this.saves.shift()! : this.spare.pop() ?? filmTarget(); this.copy(this.rt[this.cur].textures, to); this.saves.push(to); }
  forget() { this.spare.push(...this.saves); this.saves = []; }
  undo() { const from = this.saves.pop(); if (!from) return; this.copy(from.textures, this.rt[this.cur]); this.spare.push(from); this.drawDrips([]); this.wetFor = tuning.dryTime + 0.2; }

  private packRt: THREE.WebGLRenderTarget | null = null;
  /** 整張漆膜變成位元組，給自動存檔用。非同步讀，不會卡住畫面 */
  async export(): Promise<Uint8Array> {
    const N = FILM_SIZE ** 2 * 4, out = new Uint8Array(N * 3), rt = (this.packRt ??= target(3, THREE.UnsignedByteType)); this.copy(this.rt[this.cur].textures, rt, 1 / tuning.maxFilm, 0.5);
    for (let k = 0; k < 3; k++) await this.renderer.readRenderTargetPixelsAsync(rt, 0, 0, FILM_SIZE, FILM_SIZE, out.subarray(k * N, k * N + N), undefined, k);
    for (let i = 1; i < N; i += 4) out[i] = 0; // 濕度不存，回來就是乾的
    return out;
  }
  /** 頁面馬上要關掉：等不了非同步，當場讀回來 */
  exportNow(): Uint8Array {
    const N = FILM_SIZE ** 2 * 4, out = new Uint8Array(N * 3), rt = (this.packRt ??= target(3, THREE.UnsignedByteType)); this.copy(this.rt[this.cur].textures, rt, 1 / tuning.maxFilm, 0.5);
    for (let k = 0; k < 3; k++) this.renderer.readRenderTargetPixels(rt, 0, 0, FILM_SIZE, FILM_SIZE, out.subarray(k * N, k * N + N), undefined, k);
    for (let i = 1; i < N; i += 4) out[i] = 0; return out;
  }
  import(d: Uint8Array) {
    const N = FILM_SIZE ** 2 * 4; if (d.length !== N * 3) return false;
    const t = [0, 1, 2].map((k) => { const q = new THREE.DataTexture(d.slice(k * N, k * N + N), FILM_SIZE, FILM_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType); q.needsUpdate = true; return q; });
    this.copy(t, this.rt[this.cur], tuning.maxFilm, 2); t.forEach((q) => q.dispose()); this.forget(); this.drawDrips([]); this.wetFor = 0; return true;
  }

  /** 沒在噴的時候只跑乾燥；每兩格一次就夠，全乾後完全不跑 */
  dry(dt: number) {
    if (this.dripState === 'fresh') this.wetFor = Math.max(this.wetFor, dt * 2);
    if (this.wetFor <= 0) return;
    this.dryDebt += dt; this.wetFor -= dt;
    if (this.dryDebt < 1 / 32 && this.wetFor > 0 && this.dripState !== 'fresh') return;
    this.sim.uniforms.uCount.value = 0; this.step(this.dryDebt); this.dryDebt = 0;
  }

  /** 每格重畫漆滴層；之後的 spray / dry 會把痕跡併進漆膜 */
  drawDrips(quads: DripQuad[]) {
    if (!quads.length && this.dripState === 'none') return;
    const g = this.dripGeo, n = Math.min(MAX_QUADS, quads.length), at = (k: string) => g.attributes[k] as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const q = quads[i], half = q.half + 2 / FILM_SIZE;
      for (let k = 0; k < 4; k++) {
        const o = i * 4 + k;
        at('position').setXYZ(o, (q.uv.x + (k & 1 ? half : -half)) * 2 - 1, (q.uv.y + (k & 2 ? half : -half)) * 2 - 1, 0);
        at('a').setXYZ(o, q.a.x, q.a.y, q.a.z); at('b').setXYZ(o, q.b.x, q.b.y, q.b.z);
        at('size').setXYZW(o, q.trailR, q.trailH, q.headR, q.headH); at('paint').setXY(o, q.paint, q.wet);
      }
    }
    for (const k of ['position', 'a', 'b', 'size', 'paint']) at(k).needsUpdate = true;
    g.setDrawRange(0, n * 6);
    const r = this.renderer;
    r.setRenderTarget(this.dripRt); r.setClearColor(0, 0); r.clear();
    if (n) r.render(this.dripMesh as unknown as THREE.Scene, this.cam);
    r.setRenderTarget(null);
    this.dripState = n ? 'fresh' : 'none';
    if (n) this.wetFor = tuning.dryTime + 0.2; // 漆滴流過的地方重新變濕，要多跑一輪乾燥
  }

  private buildDripPass(pos: THREE.Texture) {
    const g = this.dripGeo, idx: number[] = [];
    for (const [k, s] of [['position', 3], ['a', 3], ['b', 3], ['size', 4], ['paint', 2]] as [string, number][])
      g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 4 * s), s).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < MAX_QUADS; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tPos: { value: pos } },
      // 同一滴的前後段、相鄰的滴疊在一起時取最高
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `in vec3 a, b; in vec4 size; in vec2 paint; flat out vec3 vA, vB; flat out vec4 vSize; flat out vec2 vPaint;
        void main(){ vA = a; vB = b; vSize = size; vPaint = paint; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: `precision highp float; precision highp sampler2D;
        uniform sampler2D tPos; flat in vec3 vA, vB; flat in vec4 vSize; flat in vec2 vPaint; out vec4 o;
        float dome(float d, float r){ float x = 1. - (d * d) / (r * r); return x > 0. ? x : 0.; }
        void main(){
          vec4 P = texelFetch(tPos, ivec2(gl_FragCoord.xy), 0); if (P.w == 0.) discard;
          vec3 ab = vB - vA; float t = clamp(dot(P.xyz - vA, ab) / max(dot(ab, ab), 1e-9), 0., 1.);
          float trail = dome(distance(P.xyz, vA + ab * t), vSize.x) * vSize.y, head = dome(distance(P.xyz, vB), vSize.z) * vSize.w;
          if (trail + head <= 0.) discard;
          o = vec4(trail, vPaint.x, head, vPaint.y); }`,
    }));
    m.frustumCulled = false;
    return m;
  }

  private step(dt: number) {
    const u = this.sim.uniforms, from = this.rt[this.cur], to = this.rt[1 - this.cur], r = this.renderer;
    [u.tState.value, u.tColor.value, u.tFinIn.value] = from.textures; u.uDry.value = dt / tuning.dryTime; u.uLevel.value = 1 - Math.exp(-dt * tuning.leveling);
    u.uDrip.value = this.dripState === 'fresh'; if (this.dripState === 'fresh') this.dripState = 'shown';
    r.setRenderTarget(to); r.render(this.quad as unknown as THREE.Scene, this.cam); r.setRenderTarget(null); this.cur = 1 - this.cur;
    [this.uniforms.tFilm.value, this.uniforms.tPaint.value, this.uniforms.tFin.value] = to.textures;
  }

  /** 整張厚度讀回，只給測試用，會卡住 GPU */
  read() {
    const half = new Uint16Array(FILM_SIZE * FILM_SIZE * 4), out = new Float32Array(half.length); this.renderer.readRenderTargetPixels(this.rt[this.cur], 0, 0, FILM_SIZE, FILM_SIZE, half);
    for (let i = 0; i < half.length; i++) out[i] = THREE.DataUtils.fromHalfFloat(half[i]);
    return out;
  }
}

/** 把車身座標、法線畫到 UV 上，島邊往外補 4px，貼圖內插時不會在接縫露底 */
function* bake(geo: THREE.BufferGeometry, pos: Float32Array, bytes: Uint8Array, grain: Uint8Array) {
  const S = FILM_SIZE, P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, idx = geo.index!;
  const nrm = new Float32Array(S * S * 3); pos.fill(0); grain.fill(0);
  const p: number[] = [0, 0, 0], n: number[] = [0, 0, 0];
  for (let t = 0; t < idx.count; t += 3) {
    if (t % 6000 === 0) yield;
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    const ax = U.getX(a) * S, ay = U.getY(a) * S, bx = U.getX(b) * S, by = U.getY(b) * S, cx = U.getX(c) * S, cy = U.getY(c) * S;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      const w0 = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / area, w1 = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / area, w2 = 1 - w0 - w1;
      if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue;
      const o = y * S + x;
      for (let k = 0; k < 3; k++) {
        p[k] = P.getComponent(a, k) * w0 + P.getComponent(b, k) * w1 + P.getComponent(c, k) * w2;
        n[k] = N.getComponent(a, k) * w0 + N.getComponent(b, k) * w1 + N.getComponent(c, k) * w2;
        pos[o * 4 + k] = p[k]; nrm[o * 3 + k] = n[k];
      }
      pos[o * 4 + 3] = 1;
    }
  }
  for (let ring = 0; ring < 4; ring++) {
    const fresh: number[] = [];
    for (let y = 1; y < S - 1; y++) for (let x = (y % 128 ? 1 : (yield, 1)); x < S - 1; x++) {
      const o = y * S + x;
      if (pos[o * 4 + 3]) continue;
      let m = 0; p.fill(0); n.fill(0);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const q = o + dy * S + dx;
        if (!pos[q * 4 + 3]) continue;
        m++;
        for (let k = 0; k < 3; k++) { p[k] += pos[q * 4 + k]; n[k] += nrm[q * 3 + k]; }
      }
      if (m) fresh.push(o, p[0] / m, p[1] / m, p[2] / m, n[0] / m, n[1] / m, n[2] / m);
    }
    for (let i = 0; i < fresh.length; i += 7) {
      const o = fresh[i];
      pos.set([fresh[i + 1], fresh[i + 2], fresh[i + 3], 0.5], o * 4); nrm.set([fresh[i + 4], fresh[i + 5], fresh[i + 6]], o * 3);
    }
  }
  for (let o = 0; o < S * S; o++) {
    if (o % 131072 === 0) yield;
    const l = Math.hypot(nrm[o * 3], nrm[o * 3 + 1], nrm[o * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) bytes[o * 4 + k] = Math.round((nrm[o * 3 + k] / l) * 127.5 + 127.5);
  }
  // 橘皮的紋路：以車身座標算 3D 雜訊，跨接縫也連續
  for (let o = 0; o < S * S; o++) if (o % 16384 === 0) yield; else if (pos[o * 4 + 3]) grain[o] = 255 * (0.65 * noise(pos[o * 4] * 92, pos[o * 4 + 1] * 92, pos[o * 4 + 2] * 92) + 0.35 * noise(pos[o * 4] * 175 + 9, pos[o * 4 + 1] * 175, pos[o * 4 + 2] * 175));
}
function dataTexture(d: Float32Array | Uint8Array, format: THREE.PixelFormat, type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter = THREE.NearestFilter) {
  const t = new THREE.DataTexture(d as Float32Array<ArrayBuffer>, FILM_SIZE, FILM_SIZE, format, type);
  t.minFilter = t.magFilter = filter; t.needsUpdate = true;
  return t;
}

/** 3D 值雜訊 0..1 */
function noise(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z);
  const h = (i: number, j: number, k: number) => {
    let n = Math.imul(X + i, 374761393) ^ Math.imul(Y + j, 668265263) ^ Math.imul(Z + k, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v), l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

