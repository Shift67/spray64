import * as THREE from 'three';
import type { Film } from './film';
import { MAX_TAPES, type Tapes } from './tape';
import { OPACITY_GLSL } from './coat';
import { tuning } from './tuning';

const uniforms = { uEven: { value: 0 }, uThin: { value: 0 }, uFull: { value: 0 }, uWetGloss: { value: 0 }, uDryGloss: { value: 0 }, uWetDeep: { value: 0 }, uPeelBump: { value: 0 }, uDripBump: { value: 0 } };
/** 太薄的地方閃爍提示（0..1）：露底的最亮，上了色但偏薄的淡淡閃，補到不閃就是均勻度的及格厚度；完成一塊時掃過的亮光（-1 = 沒有）；uShow：首頁展示，不看漆膜，直接當成噴好 uCoat 這個顏色、膠帶也撕掉了 */
export const glow = { uMiss: { value: 0 }, uShine: { value: -1 }, uView: { value: new THREE.Vector2(1, 1) }, uShow: { value: false }, uCoat: { value: new THREE.Vector4() } };
export function syncPaintTuning() {
  uniforms.uEven.value = tuning.tooThin; uniforms.uThin.value = tuning.seeThrough; uniforms.uFull.value = tuning.fullGloss;
  uniforms.uWetGloss.value = tuning.wetGloss; uniforms.uDryGloss.value = tuning.dryGloss; uniforms.uWetDeep.value = tuning.wetDeepen;
  uniforms.uPeelBump.value = tuning.peelBump; uniforms.uDripBump.value = tuning.dripBump;
}

/** 霧面鋅合金 + 上面那層漆。漆的樣子完全由漆膜貼圖決定。 */
export function paintMaterial(film: Film, tapes: Tapes, maps: THREE.MeshPhysicalMaterialParameters) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x5b6169, metalness: 0.65, roughness: 0.56, clearcoat: 1, clearcoatRoughness: 0.1, ...maps });
  syncPaintTuning();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, film.uniforms, uniforms, tapes.uniforms, glow);
    const put = (chunk: string, code: string) => {
      if (!s.fragmentShader.includes(`#include <${chunk}>`)) throw new Error(`著色器片段不見了：${chunk}`);
      s.fragmentShader = s.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFilm; varying vec3 vBodyP, vBodyN;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvFilm = uv; vBodyP = position; vBodyN = normal;');
    put('common', /* glsl */ `varying vec2 vFilm; varying vec3 vBodyP, vBodyN; uniform int uTapeN; uniform vec4 uTapeA[${MAX_TAPES}], uTapeL[${MAX_TAPES}], uTapeG[${MAX_TAPES}]; uniform float uTapeCut[${MAX_TAPES}], uTapeTo[${MAX_TAPES}]; uniform vec4 uUnder; uniform float uMiss, uShine; uniform vec2 uView; uniform bool uShow; uniform vec4 uCoat;
      // x：有沒有膠帶範圍 y：是否已撕開 z：離膠帶邊緣多遠
      vec3 tapeAt(){ vec3 r = vec3(0., 0., 1.), n = normalize(vBodyN);
        for (int i = 0; i < uTapeN; i++) {
          float e = uTapeG[i].w - abs(dot(vBodyP, uTapeA[i].xyz) - uTapeA[i].w), l = dot(vBodyP, uTapeL[i].xyz);
          if (dot(n, uTapeG[i].xyz) < .12 || l < uTapeL[i].w || l > uTapeTo[i]) continue;
          float aa = max(fwidth(e), 1e-5), on = smoothstep(-aa, aa, e);
          if (on > r.x) r = vec3(on, l > uTapeCut[i] ? 1. : 0., e);
        } return r; }
      uniform sampler2D tFilm, tPaint, tDrip, tPeel, tRegion; ${OPACITY_GLSL} uniform float uEven, uThin, uFull, uWetGloss, uDryGloss, uWetDeep, uPeelBump, uDripBump;
      // 漆面高度：漆膜 + 橘皮紋 + 垂流痕跡與圓珠
      float coatHeight(vec2 uv){ vec4 f = texture2D(tFilm, uv); if (uShow) return 0.;
        return f.r * smoothstep(.1, .5, f.r) + f.b * smoothstep(.15, .6, f.r) * uPeelBump * texture2D(tPeel, uv).r + uDripBump * max(f.a, texture2D(tDrip, uv).b); }`);
    put('map_fragment', /* glsl */ `
      vec4 film = texture2D(tFilm, vFilm), coat = texture2D(tPaint, vFilm), bead = texture2D(tDrip, vFilm);
      if (uShow) { film = vec4(1., 0., 0., 0.); coat = uCoat; bead = vec4(0.); }
      float run = max(film.a, bead.b), body = film.r + run * 1.2;
      float hide = coatOpacity(body, uThin);
      float gloss = smoothstep(uThin * .6, uFull, body), wet = smoothstep(0., .7, film.g);
      vec3 groove = vec3(1.);
      #ifdef USE_MAP
        groove = sampledDiffuseColor.rgb;
      #endif
      vec3 tape = tapeAt(); if (uShow) tape.y = 1.; float stuck = tape.x * (1. - tape.y), bare = tape.x * tape.y;
      // 膠帶：米黃紙面，噴到漆就蓋上漆色，邊緣有一道陰影
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .42, .13), stuck);
      diffuseColor.rgb = mix(diffuseColor.rgb, coat.rgb * groove * (1. - uWetDeep * wet), hide);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .82 + .035, stuck * hide); // 噴過漆的膠帶比車殼霧一點，看得出還貼著
      diffuseColor.rgb *= 1. - .7 * stuck * (1. - smoothstep(0., .009, tape.z));
      // 撕開：底下是另一個顏色，乾淨、亮面
      diffuseColor.rgb = mix(diffuseColor.rgb, uUnder.rgb * groove, bare);
      coat.a = mix(coat.a, uUnder.a, bare); hide = max(hide, bare); gloss = mix(gloss, 1., bare); wet *= 1. - bare;
      gloss *= 1. - .6 * stuck; float miss = (.35 * (1. - smoothstep(uEven * .68, uEven, body)) + .65 * (1. - hide)) * uMiss * texture2D(tRegion, vFilm).g;`);
    // 太薄：乾粉霧面；夠厚：亮
    put('roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, mix(.82, mix(.5, .3, coat.a), gloss), hide); roughnessFactor = mix(roughnessFactor, .75, stuck * (1. - hide));');
    put('metalnessmap_fragment', 'metalnessFactor = mix(metalnessFactor, coat.a, hide) * (1. - stuck * (1. - hide));');
    put('emissivemap_fragment', `totalEmissiveRadiance += vec3(.34) * miss;
      { vec2 q = gl_FragCoord.xy / uView; float b = (q.x + (1. - q.y) * .35 - uShine * 1.7 + .15) / .05; if (uShine >= 0.) totalEmissiveRadiance += vec3(.32) * exp(-b * b); }`);
    // 漆膜高低差變成法線起伏
    put('clearcoat_normal_fragment_maps', /* glsl */ `
      {
        vec2 dx = dFdx(vFilm), dy = dFdy(vFilm);
        float h0 = coatHeight(vFilm), hx = coatHeight(vFilm + dx) - h0, hy = coatHeight(vFilm + dy) - h0;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * .0026 * (hx * r1 + hy * r2) * (1. - bare));
        clearcoatNormal = normal;
      }`);
    put('lights_physical_fragment', /* glsl */ `
      material.clearcoat = gloss * hide;
      material.clearcoatRoughness = max(.02, mix(uDryGloss, uWetGloss, wet) + .22 * film.b * (1. - bare));`);
  };
  return m;
}
