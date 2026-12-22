import * as THREE from 'three';
import { Post } from './post'; // 先載入：會改寫 three 的著色器片段
import { loadCar } from './carModel';
import { CarControl } from './carControl';
import { bindInput } from './input';
import { buildStage, PIVOT_Y } from './stage';
import { Film, CM, type Spot } from './film';
import { paintMaterial, syncPaintTuning } from './paintMaterial';
import { Mist } from './mist';
import { Drips } from './drips';
import { Sound } from './sound';
import { buildUi } from './ui';
import { COLORS } from './colors';
import { judge, type Review } from './review';
import { CARD, drawCard, saveCard } from './card';
import { tuning } from './tuning';

const debug = new URLSearchParams(location.search).get('debug') === '1' || location.hash === '#debug';
const D = Math.PI / 180;

async function boot() {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const stage = buildStage(renderer);
  const post = new Post(renderer);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 40);
  const control = new CarControl();

  const car = await loadCar();
  car.root.position.y = -PIVOT_Y;
  stage.mount.add(car.root);
  const film = new Film(renderer, car.body, car.root);
  car.body.material = paintMaterial(film, car.grooves ? grooveMaps(car.grooves, renderer) : {});
  const sound = new Sound();
  const drips = new Drips(car.body, car.root, () => sound.drip());
  const mist = new Mist();
  stage.scene.add(mist.points);

  // ---------- 鏡頭：車寬固定佔畫面比例 ----------
  const hull = sampleHull(car.root);
  const v = new THREE.Vector3(), rot = new THREE.Matrix4(), eul = new THREE.Euler();
  const TILT = 9 * D, camDir = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)), camUp = new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT));
  /** 某個姿態要多遠才剛好佔滿設定的寬度 */
  function fitDistance(yaw: number, pitch: number) {
    rot.makeRotationFromEuler(eul.set(pitch * D, yaw * D, 0, 'XYZ'));
    const th = Math.tan((camera.fov * D) / 2), tw = th * camera.aspect;
    const at = (d: number) => {
      let l = 0, r = 0, b = 0, t = 0;
      for (const p of hull) {
        v.copy(p).applyMatrix4(rot); v.y += PIVOT_Y;
        const z = d - v.dot(camDir), x = v.x / z / tw, y = v.dot(camUp) / z / th;
        l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y);
      }
      return Math.max((r - l) / 2 / tuning.carWidth, (t - b) / 2 / 0.74);
    };
    let d = 8;
    for (let i = 0; i < 4; i++) d *= at(d);
    return d;
  }
  let dist = 0, refDist = 8, visStale = true;
  /** 構圖：zoom 1 = 噴漆時的大小；raise / shift 是車在畫面上的位移比例 */
  const frameNow = { zoom: 1, raise: tuning.carRaise, shift: 0 };
  let frameTo = { ...frameNow };
  function placeCamera(dt: number) {
    const { yaw, pitch } = control.angles;
    for (const k of ['zoom', 'raise', 'shift'] as const) {
      const d = frameTo[k] - frameNow[k];
      if (Math.abs(d) > 1e-4) { frameNow[k] += d * (1 - Math.exp(-dt * 5)); visStale = true; }
    }
    camera.setViewOffset(innerWidth, innerHeight, innerWidth * frameNow.shift, innerHeight * frameNow.raise, innerWidth, innerHeight);
    const want = Math.max(3, (fitDistance(yaw, pitch) ** tuning.zoomFollow * refDist ** (1 - tuning.zoomFollow)) / frameNow.zoom);
    dist = dist ? dist + (want - dist) * (1 - Math.exp(-dt * 7)) : want;
    camera.position.copy(camDir).multiplyScalar(dist);
    camera.lookAt(0, 0, 0);
  }

  // ---------- 尺寸與自動降級 ----------
  const LEVELS = [{ dpr: 2, shadow: 1024 }, { dpr: 1.6, shadow: 1024 }, { dpr: 1.3, shadow: 512 }, { dpr: 1, shadow: 512 }];
  let level = 0;
  let phase: 'play' | 'spin' | 'result' = 'play';
  let panel = { width: 0, height: 0 };
  function framing() {
    if (phase === 'play') return { zoom: 1, raise: tuning.carRaise, shift: 0 };
    if (phase === 'spin') return { zoom: 1.22, raise: 0.02, shift: 0 };
    // 成績面板：手機在下方，電腦在右側
    return innerWidth >= 900 ? { zoom: (innerWidth - panel.width) / innerWidth, raise: 0, shift: panel.width / 2 / innerWidth } : { zoom: 1.1, raise: panel.height / 2 / innerHeight, shift: 0 };
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[level].dpr));
    renderer.setSize(w, h, false);
    post.setSize(renderer.domElement.width, renderer.domElement.height);
    stage.setShadowSize(LEVELS[level].shadow);
    camera.aspect = w / h;
    refDist = fitDistance(tuning.startYaw, tuning.startPitch);
    dist = 0; visStale = true;
    frameTo = framing();
  }
  addEventListener('resize', resize);
  stage.applyTuning();
  resize();

  // ---------- 操作 ----------
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  let paint = COLORS[0], cm = tuning.startDistance;
  /** 噴漆中的螢幕座標；prev 是上一格的位置，兩點之間會補噴 */
  let gun: { x: number; y: number; px: number; py: number; lift: number; depth: number; speed: number } | null = null;
  let showRingUntil = 0, hoverAt: { x: number; y: number } | null = null;
  const ui = buildUi({
    color(i) { paint = COLORS[i]; },
    distance(v) { cm = v; showRingUntil = performance.now() + 700; },
    mute(v) { sound.setMuted(v); },
    undo() { if (gun || !drips.undoable) return; film.undo(); drips.undo(); strokes--; refreshButtons(); },
    finish,
    save() { if (card && review) void saveCard(card, review.grade); },
    again,
  }, sound.muted);
  /** 有沒有噴過東西：復原到最初就不能完成 */
  let strokes = 0;
  function refreshButtons() { ui.allow(drips.undoable > 0, strokes > 0); }
  refreshButtons();

  // ---------- 結算 ----------
  let review: Review | null = null, card: Blob | null = null, spin = 0, from = { yaw: 0, pitch: 0 };
  function finish() {
    if (phase !== 'play' || !strokes) return;
    phase = 'spin'; spin = 0; gun = null; hoverAt = null; control.halt();
    from = { ...control.angles };
    ui.spraying(false); ui.playing(false); sound.spray(false, cm, 0);
    frameTo = framing();
  }
  function spinFrame(dt: number) {
    const t = Math.min(1, (spin += dt) / tuning.spinSeconds), e = t * t * (3 - 2 * t);
    control.pose(from.yaw + 360 * e, from.pitch + (tuning.startPitch - from.pitch) * Math.min(1, e * 3));
    if (t < 1) return;
    // 這裡才讀回貼圖
    review = judge(film.read(), drips.scorePoints(), drips.count);
    phase = 'result'; panel = ui.result(review); frameTo = framing();
    const made = review;
    drawCard(photograph(), made).then((b) => { if (review === made) { card = b; ui.saveReady(); } }).catch((err) => console.error(err));
  }
  /** 用固定構圖另外拍一張特寫，跟螢幕大小無關 */
  function photograph() {
    const pose = { ...control.angles }, view = { aspect: camera.aspect, pos: camera.position.clone() }, { w, photo: h } = CARD;
    control.pose(tuning.startYaw, tuning.startPitch); control.update(0, stage.mount); stage.scene.updateMatrixWorld(); stage.refreshShadow();
    camera.aspect = w / h; camera.setViewOffset(w, h, 0, h * 0.01, w, h);
    const d = fitDistance(tuning.startYaw, tuning.startPitch) * (tuning.carWidth / 0.86);
    camera.position.copy(camDir).multiplyScalar(d); camera.updateMatrixWorld();
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h);
    post.render(stage.scene, camera, d);
    out.getContext('2d')!.drawImage(renderer.domElement, 0, 0); // 同一格內取走，畫面不會閃
    control.pose(pose.yaw, pose.pitch); control.update(0, stage.mount); stage.refreshShadow();
    const keep = dist; camera.position.copy(view.pos); resize(); dist = keep; placeCamera(0); camera.updateMatrixWorld();
    post.render(stage.scene, camera, dist);
    return out;
  }
  function again() {
    phase = 'play'; review = null; card = null; strokes = 0;
    film.clear(); drips.clear(); control.pose(tuning.startYaw, tuning.startPitch);
    ui.playing(true); refreshButtons(); frameTo = framing();
  }
  showRingUntil = 0;
  const p2 = new THREE.Vector2(), toBody = new THREE.Matrix4();
  const aim = (x: number, y: number) => ray.setFromCamera(p2.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
  const sigma = () => (tuning.coneSize * cm) / 13;

  function sprayFrame(dt: number) {
    if (!gun) return null;
    if (visStale) { film.updateVisibility(stage.scene, camera); drips.viewChanged(camera.position); visStale = false; }
    toBody.copy(car.body.matrixWorld).invert();
    const pxPerUnit = innerHeight / 2 / Math.tan((camera.fov * D) / 2) / dist;
    // 補噴間距小於噴幅的 0.6 倍 → 不會斷成一顆一顆；每 1/40 秒至少一次 → 顆粒感不隨 fps 改變
    const gap = Math.hypot(gun.x - gun.px, gun.y - gun.py) / (sigma() * pxPerUnit * 0.6);
    const n = Math.min(48, Math.max(1, Math.ceil(gap), Math.ceil(dt * 40)));
    const spots: Spot[] = [], hit = new THREE.Vector3();
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n;
      aim(gun.px + (gun.x - gun.px) * t, gun.py + (gun.y - gun.py) * t - gun.lift);
      const h = ray.intersectObject(car.root, true)[0];
      if (h) gun.depth = h.distance; // 滑出車身時沿用最後的深度，車緣照樣噴得到
      ray.ray.at(gun.depth, hit);
      const dir = ray.ray.direction.clone();
      const nozzle = hit.clone().addScaledVector(dir, -cm * CM).applyMatrix4(toBody);
      spots.push({ nozzle, dir: dir.transformDirection(toBody), seconds: dt / n });
    }
    film.spray(spots, paint, cm, dt);
    drips.spray(spots, cm, COLORS.indexOf(paint));
    // 每秒移動半個畫面寬 ≈ 很快
    const speed = Math.min(1, Math.hypot(gun.x - gun.px, gun.y - gun.py) / dt / (Math.min(innerWidth, 560) * 1.2));
    gun.speed += (speed - gun.speed) * (1 - Math.exp(-dt * 12));
    sound.spray(true, cm, gun.speed);
    gun.px = gun.x; gun.py = gun.y;
    return hit;
  }

  bindInput(canvas, {
    hover(at) { hoverAt = at?.onCar ? at : null; },
    hitsCar(p, touch) {
      if (phase !== 'play') return false; // 看成績時整個畫面都能轉車
      const on = () => { ray.setFromCamera(p2.set(p.x, p.y), camera); return ray.intersectObject(car.root, true).length > 0; };
      if (on()) return true;
      // 噴點在手指上方：手指剛好在車子下緣外、但噴點在車上，也算噴漆
      if (!touch) return false;
      p.y += (tuning.touchLift / innerHeight) * 2;
      return on();
    },
    start(mode, x, y, touch) {
      hoverAt = null;
      if (phase === 'spin') return;
      if (mode === 'turn') { control.grab(); return; }
      film.save(); drips.save(); strokes++;
      control.halt(); ui.spraying(true); visStale = true;
      gun = { x, y, px: x, py: y, lift: touch ? tuning.touchLift : 0, depth: dist, speed: 0 };
      sound.click(true);
    },
    move(mode, dx, dy, dt, x, y) {
      if (mode === 'spray') { if (gun) { gun.x = x; gun.y = y; } return; }
      if (phase === 'spin') return;
      const ref = Math.min(innerWidth, 560); // 電腦螢幕寬，用固定參考寬度手感才一致
      control.drag(dx / ref, dy / ref, dt);
    },
    end(mode, idle) {
      if (mode === 'turn') { if (phase !== 'spin') control.release(idle); }
      else if (gun) { refreshButtons(); gun = null; ui.spraying(false); sound.spray(false, cm, 0); sound.click(false); }
    },
  });

  // ---------- 主迴圈 ----------
  let last = 0, fps = 60, slow = 0, warm = 0;
  function frame(now: number) {
    const raw = (now - last) / 1000; last = now;
    const dt = Math.min(raw, 0.05);
    if (phase === 'spin') spinFrame(dt);
    else if (!gun) drips.surveyReach(150); // 趁空檔分批算，結算時就不會卡
    if (control.update(dt, stage.mount)) { stage.refreshShadow(); visStale = true; }
    const before = dist;
    placeCamera(dt);
    if (Math.abs(dist - before) > 1e-4) visStale = true;
    stage.scene.updateMatrixWorld(); camera.updateMatrixWorld();

    // 漆量用真實經過的時間，掉格也不會少噴；切回分頁那一大格不算
    const real = raw > 0 && raw < 0.4 ? raw : dt;
    film.drawDrips(drips.update(real));
    const at = sprayFrame(real);
    if (!at) film.dry(real);
    const unitPx = 1 / 2 / Math.tan((camera.fov * D) / 2);
    mist.update(dt, unitPx * renderer.domElement.height, at, camDir, sigma(), paint.color);
    const r = (sigma() * 1.7 * unitPx * innerHeight) / dist;
    if (gun) ui.ring(gun.x, gun.y - gun.lift, r);
    else if (hoverAt) ui.ring(hoverAt.x, hoverAt.y, r);
    else ui.ring(innerWidth / 2, innerHeight * (0.5 - tuning.carRaise), now < showRingUntil ? r : 0);

    post.render(stage.scene, camera, dist);

    if (raw > 0 && raw < 0.5) fps += (1 / raw - fps) * 0.05;
    if ((warm += dt) > 2 && level < LEVELS.length - 1) {
      slow = fps < 45 ? slow + dt : 0;
      if (slow > 1) { level++; slow = 0; warm = 0; fps = 60; resize(); }
    }
  }
  stage.refreshShadow();
  renderer.setAnimationLoop(frame);
  // 切到背景時完全停下，回來不會跳一大格
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { renderer.setAnimationLoop(null); if (gun) { gun = null; ui.spraying(false); sound.spray(false, cm, 0); refreshButtons(); } }
    else { last = performance.now(); renderer.setAnimationLoop(frame); }
  });

  if (debug) {
    const [{ openDebugPanel }, { checkUv }] = await Promise.all([import('./debugPanel'), import('./uvCheck')]);
    const uv = checkUv(car.body.geometry);
    openDebugPanel(() => { stage.applyTuning(); syncPaintTuning(); resize(); stage.refreshShadow(); }, () => {
      const a = control.angles;
      return `${fps.toFixed(0)} fps  畫質 ${level}\nyaw ${a.yaw.toFixed(0)}  pitch ${a.pitch.toFixed(0)}\nUV 島 ${uv.islands} 重疊 ${uv.overlapPx}px 島距 ${uv.minGapPx}px`;
    });
    Object.assign(window, { __spray: { stage, post, frame, ray, drips, sound, tuning, judge, state: () => ({ phase, review, card }),  film, control, uv, car, camera, renderer, fitDistance } });
  }
}

/** 門縫線同時當凹凸與變暗 */
function grooveMaps(cv: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
  const bump = new THREE.CanvasTexture(cv);
  bump.flipY = false; bump.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const map = bump.clone(); map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap: bump, bumpScale: 1.5 };
}

/** 取車子外形的代表點，用來算畫面占比 */
function sampleHull(root: THREE.Object3D) {
  const dirs = new THREE.IcosahedronGeometry(1, 2).attributes.position;
  const best: { d: number; p: THREE.Vector3 }[] = Array.from({ length: dirs.count }, () => ({ d: -1e9, p: new THREE.Vector3() }));
  const p = new THREE.Vector3(), n = new THREE.Vector3(), rel = new THREE.Matrix4();
  root.parent!.updateMatrixWorld(true);
  const inv = root.parent!.matrixWorld.clone().invert();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.attributes.position; rel.multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < a.count; i += 3) {
      p.fromBufferAttribute(a, i).applyMatrix4(rel);
      best.forEach((b, k) => { const d = p.dot(n.fromBufferAttribute(dirs, k)); if (d > b.d) { b.d = d; b.p.copy(p); } });
    }
  });
  return best.map((b) => b.p);
}

boot().catch((e) => {
  console.error(e);
  const p = document.createElement('p'); p.id = 'fatal';
  p.textContent = '這個瀏覽器開不了 3D 畫面，換一個瀏覽器或更新系統試試。';
  document.body.append(p);
});
