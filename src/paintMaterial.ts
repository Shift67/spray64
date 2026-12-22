import * as THREE from 'three';
import type { Film } from './film';
import { tuning } from './tuning';

const uniforms = { uThin: { value: 0 }, uFull: { value: 0 }, uWetGloss: { value: 0 }, uDryGloss: { value: 0 }, uWetDeep: { value: 0 }, uPeelBump: { value: 0 }, uDripBump: { value: 0 } };
export function syncPaintTuning() {
  uniforms.uThin.value = tuning.seeThrough; uniforms.uFull.value = tuning.fullGloss;
  uniforms.uWetGloss.value = tuning.wetGloss; uniforms.uDryGloss.value = tuning.dryGloss; uniforms.uWetDeep.value = tuning.wetDeepen;
  uniforms.uPeelBump.value = tuning.peelBump; uniforms.uDripBump.value = tuning.dripBump;
}

/** 霧面鋅合金 + 上面那層漆。漆的樣子完全由漆膜貼圖決定。 */
export function paintMaterial(film: Film, maps: THREE.MeshPhysicalMaterialParameters) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x5b6169, metalness: 0.65, roughness: 0.56, clearcoat: 1, clearcoatRoughness: 0.1, ...maps });
  syncPaintTuning();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, film.uniforms, uniforms);
    const put = (chunk: string, code: string) => {
      if (!s.fragmentShader.includes(`#include <${chunk}>`)) throw new Error(`著色器片段不見了：${chunk}`);
      s.fragmentShader = s.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFilm;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvFilm = uv;');
    put('common', /* glsl */ `varying vec2 vFilm; uniform sampler2D tFilm, tPaint, tDrip, tPeel; uniform float uThin, uFull, uWetGloss, uDryGloss, uWetDeep, uPeelBump, uDripBump;
      // 漆面高度：漆膜 + 橘皮紋 + 垂流痕跡與圓珠
      float coatHeight(vec2 uv){ vec4 f = texture2D(tFilm, uv);
        return f.r * smoothstep(.1, .5, f.r) + f.b * smoothstep(.15, .6, f.r) * uPeelBump * texture2D(tPeel, uv).r + uDripBump * max(f.a, texture2D(tDrip, uv).b); }`);
    put('map_fragment', /* glsl */ `
      vec4 film = texture2D(tFilm, vFilm), coat = texture2D(tPaint, vFilm);
      float run = max(film.a, texture2D(tDrip, vFilm).b), body = film.r + run * 1.2;
      float hide = smoothstep(0., uThin, body); hide = 1. - (1. - hide) * (1. - hide);
      float gloss = smoothstep(uThin * .6, uFull, body), wet = smoothstep(0., .7, film.g);
      vec3 groove = vec3(1.);
      #ifdef USE_MAP
        groove = sampledDiffuseColor.rgb;
      #endif
      diffuseColor.rgb = mix(diffuseColor.rgb, coat.rgb * groove * (1. - uWetDeep * wet), hide);`);
    // 太薄：乾粉霧面；夠厚：亮
    put('roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, mix(.82, mix(.5, .3, coat.a), gloss), hide);');
    put('metalnessmap_fragment', 'metalnessFactor = mix(metalnessFactor, coat.a, hide);');
    // 漆膜高低差變成法線起伏
    put('clearcoat_normal_fragment_maps', /* glsl */ `
      {
        vec2 dx = dFdx(vFilm), dy = dFdy(vFilm);
        float h0 = coatHeight(vFilm), hx = coatHeight(vFilm + dx) - h0, hy = coatHeight(vFilm + dy) - h0;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * .0026 * (hx * r1 + hy * r2));
        clearcoatNormal = normal;
      }`);
    put('lights_physical_fragment', /* glsl */ `
      material.clearcoat = gloss * hide;
      material.clearcoatRoughness = max(.02, mix(uDryGloss, uWetGloss, wet) + .22 * film.b);`);
  };
  return m;
}
