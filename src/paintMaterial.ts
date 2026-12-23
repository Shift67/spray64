import * as THREE from 'three';
import type { Film } from './film';
import { OPACITY_GLSL } from './coat';
import { tuning } from './tuning';

const uniforms = { uEven: { value: 0 }, uThin: { value: 0 }, uFull: { value: 0 }, uWetGloss: { value: 0 }, uDryGloss: { value: 0 }, uWetDeep: { value: 0 }, uPeelBump: { value: 0 }, uDripBump: { value: 0 } };
/** 太薄的地方閃爍提示（0..1）；完成時掃過的亮光（-1 = 沒有）；畫布大小；白霧長出來多少；世界座標換成車殼座標 */
export const glow = { uMiss: { value: 0 }, uShine: { value: -1 }, uView: { value: new THREE.Vector2(1, 1) }, uBloom: { value: 1 }, uToBody: { value: new THREE.Matrix4() } };
export function syncPaintTuning() {
  uniforms.uEven.value = tuning.tooThin; uniforms.uThin.value = tuning.seeThrough; uniforms.uFull.value = tuning.fullGloss;
  uniforms.uWetGloss.value = tuning.wetGloss; uniforms.uDryGloss.value = tuning.dryGloss; uniforms.uWetDeep.value = tuning.wetDeepen;
  uniforms.uPeelBump.value = tuning.peelBump; uniforms.uDripBump.value = tuning.dripBump;
}
/** 出廠色的 uniform；零件可以有自己的底色 */
export type BaseUniforms = Film['base'];
export function plainBase(hex: number, metal = 0, gloss = 0, grip = 0.85): BaseUniforms {
  const c = new THREE.Color(hex), v = () => ({ value: new THREE.Vector4(c.r, c.g, c.b, metal) }); return { uLo: v(), uHi: v(), uSplit: { value: 9 }, uBaseGloss: { value: gloss }, uBaseRaw: { value: 1 }, uBaseFin: { value: new THREE.Vector2(0, 0) }, uGrip: { value: grip } };
}

/**
 * 出廠色（或素金屬） + 上面那層漆。漆的樣子完全由漆膜貼圖決定；出廠的烤漆用同一條公式畫，
 * 所以同一個顏色、同樣有上金油，出廠的跟自己噴的看起來一模一樣。
 * work：車尾黏尾翼那塊的工作面，頂點多帶 aLook（補土、磨掉的漆、白霧），沒動過的地方整片透明。
 */
export function paintMaterial(film: Film, more: THREE.MeshPhysicalMaterialParameters = {}, base: BaseUniforms = film.base, work = false, shared: typeof glow = glow) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.1, side: THREE.DoubleSide, ...more });
  if (work) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
  m.customProgramCacheKey = () => (work ? 'work' : 'coat');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, film.uniforms, uniforms, base, shared);
    const put = (chunk: string, code: string) => {
      if (!s.fragmentShader.includes(`#include <${chunk}>`)) throw new Error(`shader chunk not found: ${chunk}`);
      s.fragmentShader = s.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vFilm; varying vec3 vBodyP; uniform mat4 uToBody; ${work ? 'attribute vec4 aLook; varying vec4 vLook;' : ''}`).replace('#include <uv_vertex>', `#include <uv_vertex>\nvFilm = uv; vBodyP = (uToBody * modelMatrix * vec4(position, 1.)).xyz; ${work ? 'vLook = aLook;' : ''}`);
    put('common', /* glsl */ `varying vec2 vFilm; varying vec3 vBodyP; ${work ? 'varying vec4 vLook; uniform float uBloom;' : ''} uniform float uMiss, uShine, uSplit, uBaseGloss, uBaseRaw; uniform vec2 uView, uBaseFin; uniform vec4 uLo, uHi;
      uniform sampler2D tFilm, tPaint, tFin, tDrip, tPeel, tMask, tTape; ${OPACITY_GLSL} uniform float uEven, uThin, uFull, uWetGloss, uDryGloss, uWetDeep, uPeelBump, uDripBump;
      float hash3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float hash2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float blot(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
      struct Look { vec3 rgb; float rough, metal, coat, blur; };
      Look mixLook(Look a, Look b, float t){ return Look(mix(a.rgb, b.rgb, t), mix(a.rough, b.rough, t), mix(a.metal, b.metal, t), mix(a.coat, b.coat, t), mix(a.blur, b.blur, t)); }
      // 一層漆的樣子：顏色、金屬感、亮面 1 .. 消光 0、金油、夠不夠厚、多濕
      Look paintLook(vec3 c, float metal, float sheen, float clear, float full, float wet){ float shiny = mix(sheen, 1., wet);
        return Look(c * (1. - uWetDeep * wet) * (1. - .16 * clear * sheen), mix(.82, mix(.72, mix(.5, .3, metal), shiny), full), metal * mix(.55, 1., shiny), full * shiny * mix(.72, 1., max(wet, clear)), mix(mix(uDryGloss, .03, smoothstep(.1, .5, clear)), uWetGloss, wet) + .3 * (1. - shiny)); }
      // 珍珠：斜著看換一個顏色；金屬：亮粉一閃一閃
      vec3 shimmer(vec3 c, float metal, float rim, float near, vec3 flake){ float pearl = exp(-pow((metal - .5) / .12, 2.)); c = mix(c, c.brg * vec3(1.15, .75, 1.1), pearl * smoothstep(.15, .8, rim) * .75); return c * (1. + near * metal * (hash3(flake) - .45) * .5); }
      // 漆面高度：漆膜 + 橘皮紋 + 垂流痕跡與圓珠 + 膠帶的厚度
      float coatHeight(vec2 uv){ vec4 f = texture2D(tFilm, uv);
        return f.r * smoothstep(.1, .5, f.r) + f.b * smoothstep(.15, .6, f.r) * uPeelBump * texture2D(tPeel, uv).r + uDripBump * max(f.a, texture2D(tDrip, uv).b) + 1.2 * texture2D(tMask, uv).r; }`);
    // 車縫的起伏改成看斜角四格再相減：原本只往旁邊看一個像素，放大時亮邊會變成一點一點的
    s.fragmentShader = s.fragmentShader.replace('#include <bumpmap_pars_fragment>', `#include <bumpmap_pars_fragment>
      #ifdef USE_BUMPMAP
      vec2 grooveSlope(){ vec2 a = dFdx(vBumpMapUv), b = dFdy(vBumpMapUv); float e = max(1. / 1024., .5 * max(length(a), length(b)));
        vec4 h = vec4(texture2D(bumpMap, vBumpMapUv + vec2(e, e)).x, texture2D(bumpMap, vBumpMapUv + vec2(e, -e)).x, texture2D(bumpMap, vBumpMapUv + vec2(-e, e)).x, texture2D(bumpMap, vBumpMapUv - vec2(e, e)).x);
        vec2 g = vec2(h.x + h.y - h.z - h.w, h.x - h.y + h.z - h.w) * bumpScale / (4. * e); return vec2(dot(g, a), dot(g, b)); }
      #endif`).replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('dHdxy_fwd()', 'grooveSlope()'));
    put('map_fragment', /* glsl */ `
      ${work ? 'float touched = max(max(vLook.x, vLook.y), max(vLook.z * uBloom, vLook.w)); if (touched < .06) discard;' : ''}
      vec4 film = texture2D(tFilm, vFilm), coat = texture2D(tPaint, vFilm), fin = texture2D(tFin, vFilm), bead = texture2D(tDrip, vFilm);
      float run = max(film.a, bead.b) * smoothstep(.05, .3, film.r), body = film.r + run * 1.2, hide = coatOpacity(body, uThin), sealed = smoothstep(.02, .3, fin.b), full = max(smoothstep(uThin * .6, uFull, body), sealed), wet = smoothstep(0., .7, film.g), raw = uBaseRaw; // 蓋了金油的地方，漆再薄也是亮的
      vec3 groove = vec3(1.);
      #ifdef USE_MAP
        groove = sampledDiffuseColor.rgb;
      #endif
      float inner = gl_FrontFacing ? 0. : 1., aa = max(fwidth(vBodyP.y), 1e-5); vec4 under = mix(uLo, uHi, smoothstep(-aa, aa, vBodyP.y - uSplit)); float baseGloss = uBaseGloss, ruff = 0.;
      ${work ? `{ float g = blot(vBodyP.xz * vec2(900., 160.)), b = smoothstep(.25, .75, vLook.y + (g - .5) * .35), p = smoothstep(.15, .5, vLook.x);
        under = mix(under, vec4(vec3(.2, .2, .205) * (.8 + .4 * g), .3), b); under = mix(under, vec4(vec3(.34, .135, .07) * (.9 + .2 * g), 0.), p); baseGloss *= 1. - max(b, p); raw = max(raw, max(b, p)); }` : ''}
      vec3 V = normalize(vViewPosition); float rim = 1. - abs(dot(normalize(vNormal), V));
      float near = 1. - smoothstep(.0016, .006, fwidth(vBodyP.x) + fwidth(vBodyP.y) + fwidth(vBodyP.z)); vec3 flake = floor(vBodyP * 420.);
      Look look = paintLook(shimmer(under.rgb, under.a, rim, near, flake), under.a, mix(uBaseFin.x, fin.g, sealed), max(uBaseFin.y, fin.b), 1., wet * sealed), top = paintLook(shimmer(coat.rgb, coat.a, rim, near, flake), coat.a, fin.g, fin.b, full, wet); top.blur += .22 * film.b;
      look = mixLook(look, Look(under.rgb, mix(.56, .34, baseGloss), under.a, max(baseGloss, sealed * mix(fin.g, 1., wet)), mix(uDryGloss * .4, .03 + .3 * (1. - fin.g), sealed)), raw); // 素材：金屬、補土、樹脂
      look = mixLook(look, top, hide); float glint = mix(under.a * (1. - raw), coat.a, hide);
      diffuseColor.rgb = look.rgb * groove;
      // 膠帶：米黃紙面，噴到漆就蓋上漆色，邊緣有一道陰影
      vec2 stuck2 = texture2D(tMask, vFilm).rg; float stuck = smoothstep(.35, .65, stuck2.r); vec4 over = texture2D(tTape, vFilm);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.62, .42, .13), over.rgb * over.rgb * .85 + .03, over.a) * (.72 + .28 * smoothstep(.1, .8, stuck2.g)), stuck);
      ${work ? `{ float w = clamp(vLook.z * uBloom * (.65 + .7 * blot(vBodyP.xz * 130.)), 0., 1.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .43, .58), w * .85); ruff = w; }` : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), inner);
      float plain = (1. - stuck) * (1. - inner) * (1. - ruff), miss = (.35 * (1. - smoothstep(uEven * .8, uEven, body)) + .65 * (1. - hide)) * uMiss * plain;`);
    put('roughnessmap_fragment', 'roughnessFactor = mix(look.rough, .78, 1. - plain);');
    put('metalnessmap_fragment', 'metalnessFactor = look.metal * plain;');
    put('emissivemap_fragment', `totalEmissiveRadiance += vec3(.34) * miss + coat.rgb * fin.a * hide * plain * .5;
      { vec2 q = gl_FragCoord.xy / uView; float b = (q.x + (1. - q.y) * .35 - uShine * 1.7 + .15) / .05; if (uShine >= 0.) totalEmissiveRadiance += vec3(.32) * exp(-b * b); }`);
    // 漆膜高低差變成法線起伏；金屬亮粉讓法線微微散開
    put('clearcoat_normal_fragment_maps', /* glsl */ `
      vec3 lean = normal - nonPerturbedNormal, seam = max(abs(dFdx(lean)), abs(dFdy(lean))); // 縫線旁邊法線轉得很急：亮線比一個像素還細，會斷成一點一點
      {
        vec2 dx = dFdx(vFilm), dy = dFdy(vFilm); float h0 = coatHeight(vFilm), hx = coatHeight(vFilm + dx) - h0, hy = coatHeight(vFilm + dy) - h0;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * .0026 * (hx * r1 + hy * r2)); clearcoatNormal = normal;
        normal = normalize(normal + near * glint * .22 * (vec3(hash3(flake + 7.), hash3(flake + 13.), hash3(flake + 29.)) - .5));
      }`);
    put('lights_physical_fragment', /* glsl */ `
      float gap = min(groove.g * 1.25, 1.); // 縫的底部照不到燈
      material.clearcoat = look.coat * plain * gap; material.specularColor *= gap;
      float turn = min(max(max(seam.x, seam.y), seam.z), .35);
      material.clearcoatRoughness = min(max(.02, look.blur) + turn, 1.); material.roughness = min(material.roughness + turn, 1.);`);
  };
  return m;
}
