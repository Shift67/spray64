import * as THREE from 'three';
import { tuning } from './tuning';

/**
 * 景深 + 色調映射。
 * 場景畫到半浮點貼圖，alpha 存「離鏡頭多遠」，省掉深度貼圖；
 * 模糊在 1/4 解析度做，成本固定。
 */

// 不透明材質的 alpha 改寫成視線深度（gl_FragCoord.w = 1 / 深度）
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace(
  /#ifdef OPAQUE\s+diffuseColor\.a = 1\.0;\s+#endif/,
  '#ifdef OPAQUE\n diffuseColor.a = 1.0 / gl_FragCoord.w;\n#endif',
);

const VERT = /* glsl */ `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const COC = /* glsl */ `
uniform float uFocus, uRange, uBlur;
float coc(float d){ return uBlur * smoothstep(0., 1., (abs(d - uFocus) - uRange) / 1.9); }`;

const pass = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: VERT, uniforms, depthTest: false, depthWrite: false,
  fragmentShader: `precision highp float; in vec2 vUv; out vec4 o;\n${frag}`,
});

/** 透明塑膠放這一層，不進景深：後面的東西先模糊好，再把清楚的塑膠疊上去。直接一起模糊的話，塑膠會糊掉，外面還會多一圈光暈 */
export const GLASS = 2;
/** 半透明的東西只疊顏色，不動 alpha 裡的距離，景深才不會把它後面的東西弄糊 */
export function seeThrough<M extends THREE.Material>(m: M) {
  m.transparent = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m;
}
export class Post {
  private main = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  private small = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private blur = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private glass = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace, samples: 4 }); // 用螢幕色階存，暗部夠細，又比浮點省一半記憶體
  private none = new THREE.DataTexture(new Uint8Array(4), 1, 1); private solid = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private quad = new THREE.Scene().add(this.tri);
  private cam = new THREE.Camera();
  private shared = { uFocus: { value: 8 }, uRange: { value: 1 }, uBlur: { value: 1 } };

  // 縮小時以模糊程度加權，清楚的車身不會暈到背景裡
  private down = pass(/* glsl */ `uniform sampler2D tMain; uniform vec2 uPx; ${COC}
    void main(){ vec4 s = vec4(0.);
      for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
        vec4 c = texture(tMain, vUv + (vec2(x, y) * 2. - 1.) * uPx);
        float w = coc(c.a) + 1e-3; s += vec4(min(c.rgb, 12.) * w, w); }
      o = s / 4.; }`, { tMain: { value: this.main.texture }, uPx: { value: new THREE.Vector2() }, ...this.shared });

  private disc = pass(/* glsl */ `uniform sampler2D tSmall; uniform vec2 uPx;
    void main(){ vec4 s = texture(tSmall, vUv);
      for (int i = 1; i < 28; i++) { float r = sqrt(float(i) / 28.), a = float(i) * 2.39996;
        s += texture(tSmall, vUv + vec2(cos(a), sin(a)) * r * uPx); }
      o = s / 28.; }`, { tSmall: { value: this.small.texture }, uPx: { value: new THREE.Vector2() } });

  private out = pass(/* glsl */ `uniform sampler2D tMain, tBlur, tGlass; uniform float uExposure; ${COC}
    vec3 aces(vec3 c){
      c = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777) * c;
      c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * c, 0., 1.); }
    void main(){
      vec4 m = texture(tMain, vUv), b = texture(tBlur, vUv);
      vec3 c = mix(m.rgb, b.rgb / max(b.a, 1e-4), smoothstep(.0, .3, coc(m.a))); vec4 g = texture(tGlass, vUv); c = c * (1. - g.a) + g.rgb;
      c = aces(c * uExposure / .6);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; // 避免暗部色階
      o = vec4(c, 1.); }`, { tMain: { value: this.main.texture }, tBlur: { value: this.small.texture }, tGlass: { value: this.none as THREE.Texture }, uExposure: { value: 1 }, ...this.shared });

  constructor(private renderer: THREE.WebGLRenderer) {
    this.tri.frustumCulled = false; this.none.needsUpdate = true;
    renderer.toneMapping = THREE.NoToneMapping;
  }

  /** 邊緣平滑取幾點。換了要重建畫布 */
  smooth(n: number) { if (this.main.samples === n) return; for (const t of [this.main, this.glass]) { t.samples = n; t.dispose(); } }

  setSize(w: number, h: number) {
    const sw = Math.ceil(w / 4), sh = Math.ceil(h / 4);
    this.main.setSize(w, h); this.small.setSize(sw, sh); this.blur.setSize(sw, sh);
    this.down.uniforms.uPx.value.set(1 / w, 1 / h);
  }

  /** 塑膠自己畫一張。先畫一次其他東西、只記遠近，擋在前面的紙盒和車才蓋得住它 */
  private drawGlass(scene: THREE.Scene, camera: THREE.PerspectiveCamera, on: boolean) {
    const { renderer: r, glass: g, main: { width, height } } = this, soft: THREE.Object3D[] = []; if (on) { on = false; scene.traverseVisible((o) => { if ([(o as THREE.Mesh).material ?? []].flat().some((m) => m.transparent)) soft.push(o); on ||= o.layers.isEnabled(GLASS) && (o as THREE.Mesh).isMesh; }); } this.out.uniforms.tGlass.value = on ? g.texture : this.none; if (!on) { if (g.width > 1) g.setSize(1, 1); return; }
    if (g.width !== width || g.height !== height) g.setSize(width, height); const bg = scene.background, auto = r.autoClear;
    for (const o of soft) o.visible = false; scene.background = null; r.autoClear = false; r.setRenderTarget(g); r.setClearColor(0, 0); r.clear(); scene.overrideMaterial = this.solid; r.render(scene, camera);
    for (const o of soft) o.visible = true; scene.overrideMaterial = null; camera.layers.set(GLASS); r.render(scene, camera); camera.layers.set(0); scene.background = bg; r.autoClear = auto;
  }

  /** to：畫到哪（沒給就是螢幕）。glass：場景裡有透明塑膠 */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: number, to: THREE.WebGLRenderTarget | null = null, glass = false) {
    const r = this.renderer;
    this.shared.uFocus.value = focus; this.shared.uRange.value = tuning.focusRange; this.shared.uBlur.value = Math.min(1, tuning.blur * 1.5);
    const rad = 0.03 * tuning.blur; // 佔畫面高度的比例
    const px = this.disc.uniforms.uPx.value.set((rad * this.main.height) / this.main.width, rad);
    this.out.uniforms.uExposure.value = tuning.exposure;
    r.setRenderTarget(this.main); r.render(scene, camera); this.drawGlass(scene, camera, glass);
    this.blit(this.down, this.small); 
    this.disc.uniforms.tSmall.value = this.small.texture; this.blit(this.disc, this.blur);
    px.multiplyScalar(0.4); this.disc.uniforms.tSmall.value = this.blur.texture; this.blit(this.disc, this.small); // 第二次抹掉取樣顆粒
    this.blit(this.out, to);
  }
  /** 拍一張照：畫到別的地方再讀回來，螢幕上的畫面不會閃 */
  snap(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: number, w: number, h: number) {
    const { width: W, height: H } = this.main, to = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }), px = new Uint8Array(w * h * 4), c = document.createElement('canvas'), img = new ImageData(w, h); this.setSize(w, h); this.render(scene, camera, focus, to); this.renderer.readRenderTargetPixels(to, 0, 0, w, h, px); this.renderer.setRenderTarget(null); to.dispose(); this.setSize(W, H);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); c.width = w; c.height = h; c.getContext('2d')!.putImageData(img, 0, 0); return c;
  }

  private blit(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.tri.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.quad, this.cam);
  }
}
