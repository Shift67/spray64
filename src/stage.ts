import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PIVOT_Y } from './carModel';
import { GLASS } from './post';
import { tuning } from './tuning';

/** 工作桌、握把、檯燈、環境反射。車子以外的一切。 */

const TABLE_Y = -1.32;
/** 工作桌模式的墊子表面高度 */
export const MAT_Y = -0.38;
const LAMP_POS = new THREE.Vector3(-1.25, 2.55, 1.35);

export interface Stage {
  scene: THREE.Scene;
  /** 車子掛在這裡；轉車就是轉這個（重力永遠是世界的 -Y）。 */
  mount: THREE.Group;
  /** 背景裡看得到的燈罩和燈架（只是擺設，不影響光照） */
  lamp: THREE.Group;
  /** 換成工作桌：桌面升到車底下、鋪切割墊、收起握把 */
  bench(on: boolean): void;
  /** 工作桌（1）和握把（0）之間慢慢換：桌子降下去，握把就露出來 */
  blend(k: number): void;
  applyTuning(): void;
  setShadowSize(px: number): void;
  refreshShadow(): void;
}

export function buildStage(renderer: THREE.WebGLRenderer): Stage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0908);
  scene.environment = makeEnvironment(renderer);

  const lamp = new THREE.SpotLight(0xffd3a3, 1, 0, 0.62, 0.75, 2);
  lamp.position.copy(LAMP_POS);
  lamp.target.position.set(0, -0.15, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.camera.near = 1; lamp.shadow.camera.far = 7;
  lamp.shadow.bias = -0.0012; lamp.shadow.normalBias = 0.04; lamp.shadow.radius = 5;
  const fill = new THREE.DirectionalLight(0x9db8ff, 1);
  fill.position.set(3, 0.6, 2.2);
  scene.add(lamp, lamp.target, fill);

  const props = new THREE.Group(), stand = new THREE.Group(), clutter = new THREE.Group(); let into: THREE.Group = props; scene.add(props, stand); props.add(clutter);
  const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const put = <M extends THREE.Material>(g: THREE.BufferGeometry, m: M, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; into.add(o); return o;
  };
  const cyl = (r1: number, r2: number, h: number, seg = 40) => new THREE.CylinderGeometry(r1, r2, h, seg).translate(0, h / 2, 0);

  // 桌面與牆
  const wood = woodTexture();
  const table = put(new THREE.BoxGeometry(14, 0.3, 7), new THREE.MeshStandardMaterial({ map: wood, bumpMap: wood, bumpScale: 0.6, roughness: 0.62 }), 0, TABLE_Y - 0.15, -0.6);
  table.castShadow = false;
  table.material.envMap = scene.environment; table.material.envMapIntensity = 0.12; // 木頭不吃燈的倒影，保持深色
  put(new THREE.PlaneGeometry(30, 16), std(0x1d1713, 0.95), 0, 3, -5.2).castShadow = false;

  // 握把：木座 + 滾花金屬桿 + 球接頭
  into = stand;
  const steel = std(0x8d8a85, 0.34, 1), blackMetal = std(0x161616, 0.45, 0.6);
  put(new THREE.CylinderGeometry(0.4, 0.43, 0.13, 64).translate(0, 0.065, 0), std(0x3a2213, 0.55), 0, TABLE_Y, 0);
  const knurl = knurlTexture();
  put(cyl(0.085, 0.085, 0.44, 48), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.7, roughness: 0.42, bumpMap: knurl, bumpScale: 2 }), 0, TABLE_Y + 0.13, 0);
  put(cyl(0.092, 0.092, 0.025, 48), steel, 0, TABLE_Y + 0.13, 0);
  put(cyl(0.092, 0.092, 0.025, 48), steel, 0, TABLE_Y + 0.56, 0);
  put(cyl(0.026, 0.036, 0.43, 24), steel, 0, TABLE_Y + 0.58, 0);
  put(new THREE.SphereGeometry(0.05, 32, 20), steel, 0, PIVOT_Y, 0);

  into = clutter;
  // 背景雜物：只負責變成模糊的色塊
  const jar = (x: number, z: number, h: number, body: number, cap: number) => {
    put(cyl(0.2, 0.2, h, 28), new THREE.MeshPhysicalMaterial({ color: body, roughness: 0.25, clearcoat: 1 }), x, TABLE_Y, z);
    put(cyl(0.17, 0.17, 0.13, 28), std(cap, 0.5), x, TABLE_Y + h, z);
  };
  jar(-1.15, -2.1, 0.4, 0x5b1210, 0x0c0c0c); jar(-0.62, -2.5, 0.4, 0x8c8a84, 0x0c0c0c); jar(1.3, -2.3, 0.4, 0x15284d, 0x0c0c0c);
  jar(-2.6, -1.9, 0.62, 0x26241f, 0x9a968d); jar(2.5, -2.4, 0.4, 0x8a6a12, 0x0c0c0c); jar(3.1, -2.0, 0.4, 0x3b3b3b, 0x0c0c0c);
  put(new THREE.TorusGeometry(0.24, 0.085, 16, 40).rotateX(Math.PI / 2), std(0xa98a4c, 0.8), 0.72, TABLE_Y + 0.085, -1.7);
  const cup = put(cyl(0.24, 0.2, 0.6, 32), blackMetal, 1.95, TABLE_Y, -2.7);
  for (let i = 0; i < 5; i++) {
    const b = put(cyl(0.017, 0.028, 1.15, 10), std([0x7a5a34, 0x5a1712, 0x2b2b2b, 0x9b7a4d, 0x33302b][i], 0.6), cup.position.x + (i - 2) * 0.06, TABLE_Y + 0.1, cup.position.z);
    b.rotation.z = (2 - i) * 0.11; b.rotation.x = (i % 2 ? 1 : -1) * 0.07;
  }

  // 檯燈本體（失焦在後方）
  const shadeMat = std(0x141414, 0.5, 0.4); shadeMat.side = THREE.DoubleSide;
  const head = new THREE.Group();
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.46, 0.42, 40, 1, true), shadeMat);
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.1, 1.05) }));
  bulb.position.y = -0.14;
  head.add(shade, bulb);
  head.position.set(-0.95, 1.55, -1.9);
  head.rotation.set(-0.42, 0, 0.3);
  const prop = new THREE.Group(); prop.add(head); scene.add(prop);
  const spill = new THREE.PointLight(0xffb46e, 2, 9, 1.6); // 燈罩在牆上的餘光
  spill.position.set(-0.8, 1.15, -2.6);
  scene.add(spill); for (const l of [lamp, fill, spill]) l.layers.enable(GLASS); // 透明塑膠分開畫，燈也要照得到
  const rod = (a: THREE.Vector3, b: THREE.Vector3) => {
    const o = put(new THREE.CylinderGeometry(0.03, 0.03, a.distanceTo(b), 12), shadeMat);
    o.position.copy(a).lerp(b, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); o.castShadow = false; prop.add(o);
  };
  const elbow = new THREE.Vector3(-2.3, 1.2, -2.6);
  rod(new THREE.Vector3(-2.0, TABLE_Y, -2.7), elbow); rod(elbow, new THREE.Vector3(-1.05, 1.76, -1.95));

  // 切割墊：深灰、細白格線
  const mat = new THREE.Mesh(new RoundedBoxGeometry(4.6, 0.03, 5, 3, 0.012).translate(0, -0.015, 0), std(0x24282a, 0.86)); mat.position.set(0, MAT_Y, 0.8); mat.receiveShadow = true; mat.visible = false; scene.add(mat);
  { const t = gridTexture(), g = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.8).rotateX(-Math.PI / 2).translate(0, 0.0012, 0), new THREE.MeshStandardMaterial({ map: t, roughness: 0.86 })); g.receiveShadow = true; mat.add(g); }

  const mount = new THREE.Group();
  mount.position.y = PIVOT_Y;
  scene.add(mount);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  return {
    scene, mount, lamp: prop,
    bench(on) { this.blend(on ? 1 : 0); },
    blend(k) { const drop = (MAT_Y - 0.032 - TABLE_Y) * k; props.position.y = drop; clutter.position.z = -k; stand.visible = k < 1; mat.visible = k > 0; mat.position.set(0, TABLE_Y + 0.032 + drop, 0.8 + (1 - k) * 5); prop.position.y = 0.45 * k; },
    applyTuning() {
      lamp.intensity = tuning.lamp; fill.intensity = tuning.fill;
      scene.environmentIntensity = tuning.reflection;
    },
    setShadowSize(px) {
      if (lamp.shadow.mapSize.x === px) return;
      lamp.shadow.mapSize.set(px, px); lamp.shadow.map?.dispose(); lamp.shadow.map = null; renderer.shadowMap.needsUpdate = true;
    },
    refreshShadow() { renderer.shadowMap.needsUpdate = true; },
  };
}

/** 反射用的小房間：一盞暖色長燈（位置對應畫面裡的檯燈）、一片很弱的冷光，其餘是暗的 */
function makeEnvironment(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene();
  const glow = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], look = true) => {
    const o = new THREE.Mesh(geo, m); o.position.set(...p); if (look) o.lookAt(0, 0, 0); s.add(o); return o;
  };
  // 房間：上暗下微暖，帶地平線
  const room = new THREE.SphereGeometry(20, 48, 32), col: number[] = [], p = room.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 20, h = Math.exp(-((y - 0.06) ** 2) / 0.03);
    const base = y < 0 ? [0.075, 0.045, 0.028] : [0.045, 0.036, 0.03];
    col.push(base[0] + h * 0.34, base[1] + h * 0.27, base[2] + h * 0.22);
  }
  room.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.add(new THREE.Mesh(room, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // 檯燈：長條燈管 + 燈罩邊
  add(new THREE.PlaneGeometry(11, 1.5), glow(13, 8.8, 5.4), [-3.4, 7, -6.6]);
  add(new THREE.PlaneGeometry(13, 3.4), glow(0.8, 0.46, 0.25), [-3.6, 7.4, -7]);
  add(new THREE.PlaneGeometry(8, 1.2), glow(3.2, 2.2, 1.4), [-4.5, 7, 7]); // 桌前反光
  // 冷色補光
  add(new THREE.PlaneGeometry(2.4, 7), glow(0.7, 0.95, 1.4), [12, 3, 5]);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.008, 0.1, 50, { size: 512 }).texture; // 稍微糊一點點：平的引擎蓋會把倒影放大，太利就看得到一格一格
  pm.dispose();
  return tex;
}

function woodTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let p = 0; p < 4; p++) {
    const y0 = p * 128, l = 13 + rnd() * 5;
    g.fillStyle = `hsl(${20 + rnd() * 6} 42% ${l}%)`; g.fillRect(0, y0, 1024, 128);
    for (let i = 0; i < 90; i++) {
      const y = y0 + rnd() * 128, amp = 2 + rnd() * 5, ph = rnd() * 6, dark = rnd() > 0.4;
      g.strokeStyle = dark ? `rgba(8,4,2,${0.1 + rnd() * 0.3})` : `rgba(150,92,50,${rnd() * 0.14})`;
      g.lineWidth = 0.5 + rnd() * 2; g.beginPath();
      for (let x = 0; x <= 1024; x += 32) g.lineTo(x, Math.min(y0 + 127, Math.max(y0, y + Math.sin(x / 1024 * Math.PI * 2 + ph) * amp)));
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(0, y0, 1024, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.anisotropy = 4;
  return t;
}

function gridTexture() {
  const c = document.createElement('canvas'); c.width = 1408; c.height = 1536;
  const g = c.getContext('2d')!; g.fillStyle = '#262a2c'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i <= 48; i++) { g.fillStyle = i % 4 ? '#343a3c' : '#565d60'; const w = i % 4 ? 1 : 2; g.fillRect(Math.min(c.width - w, i * 32), 0, w, c.height); g.fillRect(0, Math.min(c.height - w, i * 32), c.width, w); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function knurlTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#000'; g.lineWidth = 9;
  for (const [a, b, d, e] of [[0, 0, 64, 64], [64, 0, 0, 64]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 16);
  return t;
}
