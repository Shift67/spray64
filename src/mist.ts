import * as THREE from 'three';

/** 噴點周圍的漆霧。純視覺，不影響漆量。 */
const N = 110;
export class Mist {
  readonly points: THREE.Points;
  private pos = new Float32Array(N * 3); private vel = new Float32Array(N * 3); private life = new Float32Array(N * 2);
  private next = 0; private debt = 0;
  private mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    // alpha 存的是景深用的深度，不能被霧改掉
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uColor: { value: new THREE.Color() }, uPx: { value: 1 } },
    vertexShader: `attribute vec2 life; uniform float uPx; varying float vA;
      void main(){ float t = life.x / max(life.y, .001); vA = life.x > 0. ? t * t * .13 : 0.;
        vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v;
        gl_PointSize = uPx * (.05 + .16 * (1. - t)) / -v.z; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA;
      void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = vA * smoothstep(1., 0., d); if (a < .002) discard; gl_FragColor = vec4(uColor, a); }`,
  });

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('life', new THREE.BufferAttribute(this.life, 2));
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }

  update(dt: number, pxPerUnit: number, at: THREE.Vector3 | null, toEye: THREE.Vector3, radius: number, color: THREE.Color) {
    this.mat.uniforms.uPx.value = pxPerUnit;
    if (at) {
      this.mat.uniforms.uColor.value.copy(color).multiplyScalar(0.7).addScalar(0.05);
      this.debt += dt * 130;
      for (; this.debt >= 1; this.debt--) {
        const i = this.next; this.next = (i + 1) % N;
        const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * radius * 1.4, off = [Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * r];
        for (let k = 0; k < 3; k++) {
          this.pos[i * 3 + k] = at.getComponent(k) + off[k] + toEye.getComponent(k) * 0.08;
          this.vel[i * 3 + k] = off[k] * 3 + toEye.getComponent(k) * (0.1 + Math.random() * 0.3) + (Math.random() - 0.5) * 0.15;
        }
        this.life[i * 2] = this.life[i * 2 + 1] = 0.25 + Math.random() * 0.45;
      }
    }
    let any = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i * 2] <= 0) continue;
      any = true; this.life[i * 2] -= dt;
      for (let k = 0; k < 3; k++) { this.vel[i * 3 + k] *= 1 - 2.5 * dt; this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt; }
    }
    this.points.visible = any;
    if (any) { this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.life.needsUpdate = true; }
  }
}
