import * as THREE from 'three';
import { tuning } from './tuning';
import { COLORS } from './colors';
import type { DripQuad } from './drips';

/**
 * 漆膜模擬。1024x1024，每個點記錄：
 *   state：R 厚度（1.0 = 理想） G 濕度（0..1） B 橘皮（0..1） A 垂流留下的隆起
 *   color：RGB 漆色（線性） A 金屬感
 * 每個貼圖點先烘好車身座標與法線，噴漆時逐點判斷是否落在噴錐裡，
 * 所以跨 UV 接縫的噴痕是連續的。噴漆途中完全不讀回 GPU。
 */
export const FILM_SIZE = 1024;
/** 可以連續復原幾筆 */
export const UNDO_STEPS = 3;
const MAX_SPOTS = 8;
const MAX_QUADS = 40 * 5;
/** 1 公分換算成場景單位：1:64 車長約 7 公分 = 2 單位 */
export const CM = 2 / 7;

export interface Spot { nozzle: THREE.Vector3; dir: THREE.Vector3; seconds: number }
export interface Paint { color: THREE.Color; metal: number }
/** 車殼上的取樣點（見 drips.ts）：計分、進度跟畫面靠它對齊 */
export interface Samples { pos: Float32Array; nrm: Float32Array; uv: Float32Array; n: number }
/** 這個距離噴出來的漆有多粗（0..1）。GPU 與 CPU 都用這一條 */
export const peelAt = (cm: number) => THREE.MathUtils.smoothstep(cm, tuning.peelStart - 1, 25);
/** 範圍圖的邊長：一格 = 4x4 個漆膜貼圖點 */
const MAP = 256;
/** 每一格參考幾個取樣點 */
const NEAR = 6;
/** 讀回取樣點用的小貼圖寬度 */
const GATHER_W = 80;
const PALETTE = COLORS.map((c) => new THREE.Vector4(c.color.r, c.color.g, c.color.b, c.metal));

export class Film {
  private rt = [0, 1].map(() => new THREE.WebGLRenderTarget(FILM_SIZE, FILM_SIZE, {
    count: 2, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false,
  }));
  private cur = 0;
  private sim: THREE.ShaderMaterial;
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private cam = new THREE.Camera();
  /** 剩多少秒還有濕漆；0 就不用再跑乾燥 */
  private wetFor = 0;
  private dryDebt = 0;
  /** 給材質用，永遠指向最新的貼圖 */
  /** 每個貼圖點的車身座標（w = 1 有車殼、0.5 島外補的邊）、法線、橘皮紋路。換車時重算 */
  private pos = dataTexture(new Float32Array(FILM_SIZE ** 2 * 4), THREE.RGBAFormat, THREE.FloatType); private nrm = dataTexture(new Uint8Array(FILM_SIZE ** 2 * 4), THREE.RGBAFormat, THREE.UnsignedByteType);
  private rough = dataTexture(new Uint8Array(FILM_SIZE ** 2), THREE.RedFormat, THREE.UnsignedByteType, THREE.LinearFilter);
  readonly uniforms = { tFilm: { value: this.rt[0].textures[0] }, tPaint: { value: this.rt[0].textures[1] }, tDrip: { value: null as THREE.Texture | null }, tPeel: { value: this.rough }, tRegion: { value: null as THREE.Texture | null } };

  // 這一格的漆滴：R 痕跡高度 G 漆色編號 B 圓珠高度（只顯示、不留下） A 濕度
  private dripRt = new THREE.WebGLRenderTarget(FILM_SIZE, FILM_SIZE, { type: THREE.HalfFloatType, depthBuffer: false });
  private dripGeo = new THREE.BufferGeometry();
  private dripMesh: THREE.Mesh;
  private dripState: 'none' | 'fresh' | 'shown' = 'none';

  private vis = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private visCam = new THREE.PerspectiveCamera();
  private visMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(1. / gl_FragCoord.w, 0., 0., 1.); }',
  });

  /** 每一格附近的幾個取樣點與權重（-1 = 這格沒有車殼，或整局都看不到），第一個是最近的 */
  private near = { id: new Int16Array(MAP * MAP * NEAR).fill(-1), w: new Float32Array(MAP * MAP * NEAR) };
  /** 這一面的範圍：R 補滿的權重 G 要玩家噴的地方；最後補滿時每一格該是哪個漆色 */
  private region = mapTexture(THREE.RGFormat, THREE.LinearFilter); private left = mapTexture(THREE.RedFormat, THREE.NearestFilter);

  constructor(private renderer: THREE.WebGLRenderer, private samples: Samples) {
    const { pos, nrm } = this;
    this.dripMesh = this.buildDripPass(pos);
    this.gatherMat = this.buildGather(pos);
    this.uniforms.tDrip.value = this.dripRt.texture; this.uniforms.tRegion.value = this.region;
    const v3 = () => Array.from({ length: MAX_SPOTS }, () => new THREE.Vector3());
    this.sim = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      uniforms: {
        tState: { value: null }, tColor: { value: null }, tPos: { value: pos }, tNrm: { value: nrm }, tVis: { value: this.vis.texture }, tDrip: { value: this.dripRt.texture }, uDrip: { value: false }, uPalette: { value: PALETTE }, uPeel: { value: 0 },
        uVisView: { value: new THREE.Matrix4() }, uVisProj: { value: new THREE.Matrix4() },
        uCount: { value: 0 }, uNozzle: { value: v3() }, uDir: { value: v3() }, uAmount: { value: new Float32Array(MAX_SPOTS) },
        uCone: { value: 0 }, uReach: { value: 1 }, uGrain: { value: 0 }, uSeed: { value: 0 }, uDry: { value: 0 }, uLevel: { value: 0 }, uTake: { value: 1 }, uMax: { value: 4 },
        uPaint: { value: new THREE.Vector4() }, uFill: { value: 0 }, uFillAll: { value: false }, tRegion: { value: this.region }, tLeft: { value: this.left },
      },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler2D;
        layout(location = 0) out vec4 oState; layout(location = 1) out vec4 oColor;
        uniform sampler2D tState, tColor, tPos, tNrm, tVis, tDrip; uniform bool uDrip; uniform vec4 uPalette[6]; uniform float uPeel;
        uniform mat4 uVisView, uVisProj;
        uniform int uCount; uniform vec3 uNozzle[${MAX_SPOTS}], uDir[${MAX_SPOTS}]; uniform float uAmount[${MAX_SPOTS}];
        uniform float uCone, uReach, uGrain, uSeed, uDry, uMax, uLevel, uTake, uFill; uniform vec4 uPaint; uniform bool uFillAll; uniform sampler2D tRegion, tLeft;

        float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

        // 從玩家視線看不到的地方（被尾翼、後照鏡、車頂擋住）噴不到
        float visible(vec3 p, float slope){
          vec4 v = uVisView * vec4(p, 1.); vec4 c = uVisProj * v;
          ivec2 px = ivec2((c.xy / c.w * .5 + .5) * 1024.);
          float bias = .03 + .03 * slope, s = 0.;
          // 噴嘴有寬度，遮擋邊緣是柔的
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            float d = texelFetch(tVis, clamp(px + ivec2(x, y) * 2, ivec2(0), ivec2(1023)), 0).r;
            s += (d == 0. || -v.z < d + bias) ? 1. : 0.;
          }
          return s / 9.;
        }

        void main(){
          ivec2 at = ivec2(gl_FragCoord.xy);
          vec4 P = texelFetch(tPos, at, 0);
          if (P.w == 0.) { oState = vec4(0.); oColor = vec4(0.); return; }
          vec4 st = texelFetch(tState, at, 0), col = texelFetch(tColor, at, 0);
          vec3 N = normalize(texelFetch(tNrm, at, 0).xyz * 2. - 1.);
          float add = 0., slope = 0.;
          for (int i = 0; i < uCount; i++) {
            vec3 r = P.xyz - uNozzle[i];
            float along = dot(r, uDir[i]);
            if (along <= .05) continue;
            float q = length(r - uDir[i] * along) / (along * uCone);   // 偏離軸心幾個 sigma
            if (q > 3.6) continue;
            float cosv = -dot(N, normalize(r));                        // 背向噴槍 → 0
            float face = smoothstep(0., .45, cosv);
            float g = exp(-.5 * q * q) - .0015; if (g <= 0. || face <= 0.) continue;
            // 顆粒：越邊緣越散，平均值維持 1，不影響總漆量
            float grain = clamp(uGrain * (.35 + .45 * q), 0., .95), k = step(.86, hash(vec2(at) + uSeed * 61.7 + float(i) * 17.3));
            add += uAmount[i] * g * face * (uReach * uReach) / (along * along) * mix(1., k / .14, grain);
            slope = max(slope, 1. - cosv);
          }
          if (add > 0.) add *= visible(P.xyz, slope) * mix(1., uTake, smoothstep(.8, 1.4, st.r));
          // 流平：濕漆會把顆粒抹平；乾粉般的薄邊保留顆粒感
          // 兩點之間取較小的流動性，一邊流出多少另一邊就流入多少，總漆量不變
          float level = uLevel * st.g * smoothstep(.12, .5, st.r);
          if (level > 0.) {
            float flux = 0.;
            for (int i = 0; i < 8; i++) {
              float a = float(i) * .7854; ivec2 o = at + ivec2(round(vec2(cos(a), sin(a)) * 1.45));
              if (texelFetch(tPos, o, 0).w == 0.) continue;
              vec2 q = texelFetch(tState, o, 0).rg;
              flux += min(level, uLevel * q.g * smoothstep(.12, .5, q.r)) * (q.r - st.r);
            }
            st.r += flux / 8.;
          }
          st.g = max(0., st.g - uDry);
          if (add > 0.) {
            float over = 1. - exp(-add * 4.5);                         // 新漆蓋過舊色的程度
            col = mix(col, uPaint, max(over, add / (st.r + add)));
            st.b = mix(st.b, uPeel, add / (st.r + add));              // 遠噴的漆半乾才落下，留下橘皮
            st.r = min(uMax, st.r + add);
            st.g = min(1., st.g + add * 5.);
          }
          // 一面完成：範圍內還不夠厚的地方補到剛好。最後一次（uFillAll）連看不清的死角一起補，用旁邊的漆色
          if (uFill > 0.) {
            vec2 uv = (vec2(at) + .5) / 1024.;
            float goal = uFillAll ? uFill : uFill * texture(tRegion, uv).r;
            if (goal > st.r) {
              vec4 paint = uFillAll ? uPalette[int(texture(tLeft, uv).r * 255. + .5)] : uPaint;
              float more = goal - st.r;
              col = mix(col, paint, more / (st.r + more)); st.r = goal; st.g = 1.;
            }
          }
          if (uDrip) {
            vec4 d = texelFetch(tDrip, at, 0); float h = max(d.r, d.b);
            if (h > 0.) {
              float on = smoothstep(0., .2, h);
              st.a = max(st.a, d.r); st.g = max(st.g, on * d.a);
              col = mix(col, uPalette[int(d.g + .5)], on);
            }
          }
          oState = st; oColor = col;
        }`,
    });
    this.quad = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2), this.sim);
    this.quad.frustumCulled = false;
    this.clear();
  }

  private body!: THREE.Mesh;
  /** 換一台車，取樣點要先備好（Drips.load）。一樣切成小段，全部跑完才能噴 */
  *load(body: THREE.Mesh, car: THREE.Object3D) {
    this.body = body;
    car.traverse((o) => o.layers.enable(1)); // 可見度圖只畫車
    const pos = this.pos.image.data as Float32Array, nrm = this.nrm.image.data as Uint8Array;
    yield* bake(body.geometry, pos, nrm, this.rough.image.data as Uint8Array);
    yield* nearestSample(pos, nrm, this.samples, this.near);
    this.pos.needsUpdate = this.nrm.needsUpdate = this.rough.needsUpdate = true;
    this.loadGather();
  }

  clear() {
    const r = this.renderer, a = r.getClearAlpha(), c = r.getClearColor(new THREE.Color());
    r.setClearColor(0, 0);
    for (const t of this.rt) { r.setRenderTarget(t); r.clear(); }
    r.setRenderTarget(this.dripRt); r.clear(); this.dripState = 'none';
    this.spare.push(...this.saves); this.saves = [];
    r.setRenderTarget(null); r.setClearColor(c, a);
    this.wetFor = 0;
  }

  /** 從目前視角畫一張深度圖。車或鏡頭動了才需要重畫，按著噴的時候是固定的。 */
  updateVisibility(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.renderer, bg = scene.background;
    this.visCam.copy(camera, false);
    this.visCam.layers.set(1);
    this.visCam.updateMatrixWorld(true);
    scene.updateMatrixWorld();
    scene.overrideMaterial = this.visMat; scene.background = null;
    r.setRenderTarget(this.vis); r.setClearColor(0, 0); r.clear(); r.render(scene, this.visCam); r.setRenderTarget(null);
    scene.overrideMaterial = null; scene.background = bg;
    this.sim.uniforms.uVisView.value.multiplyMatrices(this.visCam.matrixWorldInverse, this.body.matrixWorld);
    this.sim.uniforms.uVisProj.value.copy(camera.projectionMatrix);
  }

  /** 噴（spots 為車身座標，size 是 13 公分時的噴幅）。漆量只跟秒數有關，跟格數無關。 */
  spray(spots: Spot[], paint: Paint, cm: number, size: number, dt: number) {
    const u = this.sim.uniforms;
    // 錐角固定 → 距離遠自然變大變薄；density 讓近距離濃度可調
    u.uCone.value = size / (13 * CM);
    u.uReach.value = cm * CM; u.uGrain.value = tuning.grain; u.uMax.value = tuning.maxFilm; u.uTake.value = tuning.thickTake;
    u.uPaint.value.set(paint.color.r, paint.color.g, paint.color.b, paint.metal);
    u.uPeel.value = peelAt(cm);
    const rate = tuning.flow * (13 / cm) ** tuning.nearDense;
    for (let i = 0; i < spots.length; i += MAX_SPOTS) {
      const part = spots.slice(i, i + MAX_SPOTS);
      part.forEach((s, k) => { u.uNozzle.value[k].copy(s.nozzle); u.uDir.value[k].copy(s.dir); u.uAmount.value[k] = s.seconds * rate; });
      u.uCount.value = part.length; u.uSeed.value = Math.random();
      this.step(i === 0 ? dt + this.dryDebt : 0);
      if (i === 0) this.dryDebt = 0;
    }
    this.wetFor = tuning.dryTime + 0.2;
  }

  // ---------- 範圍與補滿 ----------
  /**
   * 這一面的取樣點 → 畫成一張範圍圖，自動補滿和閃爍提示都只認這張圖，跟計分是同一份名單。
   * ids：要玩家噴的點；fill：每個點補滿的權重（0..1，邊緣漸淡）
   */
  setRegion(ids: number[], fill: Float32Array) {
    const { id, w } = this.near, out = this.region.image.data as Uint8Array, mine = new Uint8Array(fill.length);
    for (const i of ids) mine[i] = 1;
    for (let c = 0; c < MAP * MAP; c++) {
      let a = 0, b = 0, n = 0;
      for (let k = c * NEAR; k < c * NEAR + NEAR && id[k] >= 0; k++) { a += fill[id[k]] * w[k]; b += mine[id[k]] * w[k]; n += w[k]; }
      out[c * 2] = n ? (255 * a) / n : 0; out[c * 2 + 1] = n ? (255 * b) / n : 0;
    }
    // 往島外補一圈，內插時不會漏邊
    for (let y = 1; y < MAP - 1; y++) for (let x = 1; x < MAP - 1; x++) {
      const c = y * MAP + x;
      if (id[c * NEAR] >= 0) continue;
      let a = 0, b = 0, n = 0;
      for (const o of [-1, 1, -MAP, MAP, -MAP - 1, -MAP + 1, MAP - 1, MAP + 1]) if (id[(c + o) * NEAR] >= 0) { a += out[(c + o) * 2]; b += out[(c + o) * 2 + 1]; n++; }
      if (n) { out[c * 2] = a / n; out[c * 2 + 1] = b / n; }
    }
    this.region.needsUpdate = true;
  }
  /** 每個取樣點最後該是哪個漆色，給 fill(level, null) 用 */
  setLeft(paint: Uint8Array) {
    const out = this.left.image.data as Uint8Array, votes = COLORS.map(() => 0);
    for (const c of paint) votes[c]++;
    const main = votes.indexOf(Math.max(...votes));
    for (let i = 0; i < out.length; i++) out[i] = this.near.id[i * NEAR] >= 0 ? paint[this.near.id[i * NEAR]] : main;
    this.left.needsUpdate = true;
  }
  /** 補到 level 厚。有給漆色：只補這一面的範圍；null：整台補完，顏色照 setLeft */
  fill(level: number, paint: Paint | null, dt: number) {
    const u = this.sim.uniforms;
    if (paint) u.uPaint.value.set(paint.color.r, paint.color.g, paint.color.b, paint.metal);
    u.uCount.value = 0; u.uFill.value = level; u.uFillAll.value = !paint; this.step(dt + this.dryDebt); u.uFill.value = 0; this.dryDebt = 0;
    this.wetFor = tuning.dryTime + 0.2;
  }

  // ---------- 讀回取樣點 ----------
  private gatherRt = new THREE.WebGLRenderTarget(GATHER_W, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); private gatherMat: THREE.ShaderMaterial;
  private loadGather() {
    const { uv, n } = this.samples, h = Math.ceil(n / GATHER_W), at = new Float32Array(GATHER_W * h * 4), t = this.gatherMat.uniforms.tUv;
    for (let i = 0; i < n; i++) { at[i * 4] = uv[i * 2]; at[i * 4 + 1] = uv[i * 2 + 1]; }
    t.value?.dispose(); t.value = new THREE.DataTexture(at, GATHER_W, h, THREE.RGBAFormat, THREE.FloatType); t.value.needsUpdate = true;
    this.gatherRt.setSize(GATHER_W, h);
  }
  private buildGather(pos: THREE.Texture) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      uniforms: { tState: { value: null }, tPos: { value: pos }, tUv: { value: null as THREE.DataTexture | null }, uMax: { value: 4 } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
      // 一個取樣點代表約 11 個貼圖點寬，取一小圈平均，顆粒才不會讓數字亂跳
      fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D tState, tPos, tUv; uniform float uMax; out vec4 o;
        void main(){
          ivec2 at = ivec2(texelFetch(tUv, ivec2(gl_FragCoord.xy), 0).xy * ${FILM_SIZE}.); vec4 s = texelFetch(tState, at, 0); float n = 1.;
          for (int i = 0; i < 8; i++) { float a = float(i) * .7854; ivec2 q = at + ivec2(round(vec2(cos(a), sin(a)) * 3.)); if (texelFetch(tPos, q, 0).w > .75) { s += texelFetch(tState, q, 0); n += 1.; } }
          s /= n; o = vec4(s.r / uMax, s.gba); }`,
    });
  }
  /**
   * 讀回每個取樣點上真正的漆膜（厚度、濕度、橘皮、垂流）。只有幾千個像素。
   * 只在「這面好了」與結算時呼叫，噴漆途中不讀。
   */
  gather() {
    const r = this.renderer, w = this.gatherRt.width, h = this.gatherRt.height, bytes = new Uint8Array(w * h * 4), out = new Float32Array(w * h * 4);
    this.gatherMat.uniforms.tState.value = this.rt[this.cur].textures[0]; this.gatherMat.uniforms.uMax.value = tuning.maxFilm;
    this.quad.material = this.gatherMat; r.setRenderTarget(this.gatherRt); r.render(this.quad as unknown as THREE.Scene, this.cam);
    this.quad.material = this.sim; r.setRenderTarget(null);
    r.readRenderTargetPixels(this.gatherRt, 0, 0, w, h, bytes);
    for (let i = 0; i < bytes.length; i++) out[i] = (bytes[i] / 255) * (i % 4 ? 1 : tuning.maxFilm);
    return out;
  }

  // ---------- 復原 ----------
  private saves: THREE.WebGLRenderTarget[] = []; private spare: THREE.WebGLRenderTarget[] = [];
  private copyMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { a: { value: null }, b: { value: null } },
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; uniform sampler2D a, b; layout(location = 0) out vec4 x; layout(location = 1) out vec4 y;
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); x = texelFetch(a, p, 0); y = texelFetch(b, p, 0); }`,
  });
  private copy(from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) {
    this.copyMat.uniforms.a.value = from.textures[0]; this.copyMat.uniforms.b.value = from.textures[1];
    this.quad.material = this.copyMat; this.renderer.setRenderTarget(to); this.renderer.render(this.quad as unknown as THREE.Scene, this.cam);
    this.renderer.setRenderTarget(null); this.quad.material = this.sim;
  }
  /** 每一筆開始前呼叫；全在 GPU 上複製，不讀回 */
  save() {
    const to = this.saves.length >= UNDO_STEPS ? this.saves.shift()! : this.spare.pop() ?? this.rt[0].clone();
    this.copy(this.rt[this.cur], to); this.saves.push(to);
  }
  forget() { this.spare.push(...this.saves); this.saves = []; }
  undo() {
    const from = this.saves.pop();
    if (!from) return;
    this.copy(from, this.rt[this.cur]); this.spare.push(from);
    this.drawDrips([]); this.wetFor = tuning.dryTime + 0.2;
  }

  /** 沒在噴的時候只跑乾燥；每兩格一次就夠，全乾後完全不跑 */
  dry(dt: number) {
    if (this.dripState === 'fresh') this.wetFor = Math.max(this.wetFor, dt * 2);
    if (this.wetFor <= 0) return;
    this.dryDebt += dt; this.wetFor -= dt;
    if (this.dryDebt < 1 / 32 && this.wetFor > 0 && this.dripState !== 'fresh') return;
    this.sim.uniforms.uCount.value = 0;
    this.step(this.dryDebt); this.dryDebt = 0;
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
    u.tState.value = from.textures[0]; u.tColor.value = from.textures[1]; u.uDry.value = dt / tuning.dryTime;
    u.uLevel.value = 1 - Math.exp(-dt * tuning.leveling);
    u.uDrip.value = this.dripState === 'fresh';
    if (this.dripState === 'fresh') this.dripState = 'shown';
    r.setRenderTarget(to); r.render(this.quad as unknown as THREE.Scene, this.cam); r.setRenderTarget(null);
    this.cur = 1 - this.cur;
    this.uniforms.tFilm.value = to.textures[0]; this.uniforms.tPaint.value = to.textures[1];
  }

  /** 整張讀回，只給測試用，會卡住 GPU */
  read() {
    const half = new Uint16Array(FILM_SIZE * FILM_SIZE * 4), out = new Float32Array(half.length);
    this.renderer.readRenderTargetPixels(this.rt[this.cur], 0, 0, FILM_SIZE, FILM_SIZE, half);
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

function mapTexture(format: THREE.PixelFormat, filter: THREE.MagnificationTextureFilter) {
  const t = new THREE.DataTexture(new Uint8Array(MAP * MAP * (format === THREE.RGFormat ? 2 : 1)), MAP, MAP, format, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = filter; t.needsUpdate = true;
  return t;
}

/** 範圍圖的每一格對到附近的取樣點，距離加權讓數值平滑。尾翼上下兩面很近，法線方向不同的要罰分。 */
function* nearestSample(pos: Float32Array, nrm: Uint8Array, s: Samples, { id, w }: { id: Int16Array; w: Float32Array }) {
  const S = FILM_SIZE, step = S / MAP, G = 0.07, grid = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => ((x + 64) << 14) | ((y + 64) << 7) | (z + 64), cell = (v: number) => Math.floor(v / G);
  for (let i = 0; i < s.n; i++) { const k = key(cell(s.pos[i * 3]), cell(s.pos[i * 3 + 1]), cell(s.pos[i * 3 + 2])), l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
  id.fill(-1); w.fill(0);
  const bestD = new Float64Array(NEAR + 1), bestI = new Int32Array(NEAR + 1);
  for (let my = 0; my < MAP; my++) for (let mx = (my % 4 ? 0 : (yield, 0)); mx < MAP; mx++) {
    let o = -1;
    for (let k = 0; k < step * step && o < 0; k++) { const j = (k + (step * step) / 2 + step / 2) % (step * step), q = (my * step + Math.floor(j / step)) * S + mx * step + (j % step); if (pos[q * 4 + 3]) o = q; }
    if (o < 0) continue;
    const x = pos[o * 4], y = pos[o * 4 + 1], z = pos[o * 4 + 2], nx = nrm[o * 4] / 127.5 - 1, ny = nrm[o * 4 + 1] / 127.5 - 1, nz = nrm[o * 4 + 2] / 127.5 - 1;
    bestD.fill(1e9); bestI.fill(-1);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const i of grid.get(key(cell(x) + a, cell(y) + b, cell(z) + c)) ?? []) {
        const same = nx * s.nrm[i * 3] + ny * s.nrm[i * 3 + 1] + nz * s.nrm[i * 3 + 2];
        const d = Math.sqrt((x - s.pos[i * 3]) ** 2 + (y - s.pos[i * 3 + 1]) ** 2 + (z - s.pos[i * 3 + 2]) ** 2) + (same > 0.3 ? 0 : 0.2);
        if (d >= bestD[NEAR]) continue;
        let k = NEAR; for (; k > 0 && bestD[k - 1] > d; k--) { bestD[k] = bestD[k - 1]; bestI[k] = bestI[k - 1]; }
        bestD[k] = d; bestI[k] = i;
      }
    }
    // 第 NEAR + 1 近的權重剛好是 0，換人時數值不會跳
    const far = Math.min(bestD[NEAR], 0.12) + 1e-6, at = (my * MAP + mx) * NEAR;
    for (let k = 0; k < NEAR && bestI[k] >= 0; k++) { id[at + k] = bestI[k]; w[at + k] = Math.max(k ? 0 : 1e-4, 1 - bestD[k] / far) ** 2; }
  }
}
