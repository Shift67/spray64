import * as THREE from 'three';
import { Post } from './post'; // 先載入：會改寫 three 的著色器片段
import { loadCar } from './carModel';
import { CarControl } from './carControl';
import { bindInput } from './input';
import { buildStage, PIVOT_Y } from './stage';
import { Film, CM, type Spot } from './film';
import { Tapes } from './tape';
import { glow, paintMaterial, syncPaintTuning } from './paintMaterial';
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
  const sound = new Sound();
  const drips = new Drips(car.body, car.root, () => sound.drip());
  const tapes = new Tapes(drips.solid);
  stage.scene.add(tapes.ribbon);
  car.body.material = paintMaterial(film, tapes, car.grooves ? grooveMaps(car.grooves, renderer) : {});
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
  /** 噴漆的每一塊：車轉到哪、鏡頭對準車上哪一點、畫面要裝下多寬多高（車長 = 2） */
  interface Section { yaw: number; pitch: number; at: [number, number, number]; w: number; h: number }
  const tall = () => innerWidth / innerHeight < 0.9;
  const sections = (): Section[] => [
    // 車頂先噴：直式螢幕把車擺直，才填得滿
    tall() ? { yaw: 270, pitch: 60, at: [0, 0.05, 0], w: 1.05, h: 2.85 } : { yaw: 322, pitch: 58, at: [0, 0.05, 0], w: 2.3, h: 1.9 },
    { yaw: 322, pitch: 9, at: [0.42, -0.05, 0.2], w: 1.12, h: 1.05 },
    { yaw: 406, pitch: 9, at: [-0.45, -0.03, 0.2], w: 1.15, h: 1.05 },
    { yaw: 494, pitch: 9, at: [-0.45, -0.03, -0.2], w: 1.15, h: 1.05 },
    { yaw: 578, pitch: 9, at: [0.42, -0.05, -0.2], w: 1.12, h: 1.05 },
  ];
  let sec = 0;
  /** 鏡頭：對準點（車座標）、距離、車在畫面上的位移比例 */
  const lens = { x: 0, y: 0, z: 0, d: 0, raise: 0, shift: 0 };
  function lensTo() {
    if (phase === 'play' || phase === 'peel') {
      const s = phase === 'play' ? sections()[sec] : sections()[0], // 膠帶都從正上方撕
         th = Math.tan((camera.fov * D) / 2), k = tuning.closeUp;
      return { x: s.at[0], y: s.at[1], z: s.at[2], d: Math.max(s.w / th / camera.aspect, s.h / th) / 2 / k, raise: tall() ? tuning.carRaise : 0.03, shift: 0 };
    }
    const { yaw, pitch } = control.angles, fit = Math.max(3, fitDistance(yaw, pitch) ** tuning.zoomFollow * refDist ** (1 - tuning.zoomFollow));
    const base = { x: 0, y: PIVOT_Y, z: 0, shift: 0 }; // 看整台車時以握把為中心
    if (phase === 'spin') return { ...base, d: fit / 1.22, raise: 0.02 };
    // 成績面板：手機在下方，電腦在右側
    return innerWidth >= 900 ? { ...base, d: (fit * innerWidth) / (innerWidth - panel.width), raise: 0, shift: panel.width / 2 / innerWidth } : { ...base, d: fit / 1.1, raise: panel.height / 2 / innerHeight };
  }
  const focus = new THREE.Vector3();
  function placeCamera(dt: number) {
    const to = lensTo(), k = lens.d ? 1 - Math.exp(-dt * 6) : 1;
    for (const q of ['x', 'y', 'z', 'd', 'raise', 'shift'] as const) {
      const step = (to[q] - lens[q]) * k;
      if (Math.abs(step) > 1e-5) { lens[q] += step; visStale = true; }
    }
    dist = lens.d;
    camera.setViewOffset(innerWidth, innerHeight, innerWidth * lens.shift, innerHeight * lens.raise, innerWidth, innerHeight);
    stage.mount.updateMatrixWorld();
    focus.set(lens.x, lens.y, lens.z).applyMatrix4(car.body.matrixWorld);
    camera.position.copy(focus).addScaledVector(camDir, dist);
    camera.lookAt(focus);
  }

  // ---------- 尺寸與自動降級 ----------
  const LEVELS = [{ dpr: 2, shadow: 1024 }, { dpr: 1.6, shadow: 1024 }, { dpr: 1.3, shadow: 512 }, { dpr: 1, shadow: 512 }];
  let level = 0;
  let phase: 'play' | 'peel' | 'spin' | 'result' = 'play';
  let panel = { width: 0, height: 0 };
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[level].dpr));
    renderer.setSize(w, h, false);
    post.setSize(renderer.domElement.width, renderer.domElement.height);
    stage.setShadowSize(LEVELS[level].shadow);
    camera.aspect = w / h;
    refDist = fitDistance(tuning.startYaw, tuning.startPitch);
    lens.d = 0; visStale = true;
    glow.uView.value.set(renderer.domElement.width, renderer.domElement.height);
    if (phase === 'play') { move = null; arrived = false; }
  }
  /** 這一塊要噴的取樣點、進度、完成後的補漆動畫 */
  let mine: number[] = [];
  let ids: number[] = [], share = 0, arrived = false, sealing = 0, idle = 0, check = 0;
  let move: { t: number; yaw: number; pitch: number; toYaw: number; toPitch: number } | null = null;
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
    undo() { if (gun || sealing || !drips.undoable) return; film.undo(); drips.undo(); check = 0; refreshButtons(); },
    save() { if (card && review) void saveCard(card, review.grade); },
    again,
  }, sound.muted);
  function refreshButtons() { ui.canUndo(drips.undoable > 0); }

  // ---------- 一塊一塊噴 ----------
  /** 車轉到指定角度，走最短的方向 */
  function turnTo(yaw: number, pitch: number) {
    const a = control.angles; control.halt();
    move = { t: 0, yaw: a.yaw, pitch: a.pitch, toYaw: a.yaw + ((((yaw - a.yaw) % 360) + 540) % 360) - 180, toPitch: pitch };
  }
  function moveFrame(dt: number) {
    if (!move) return;
    const t = Math.min(1, (move.t += dt / tuning.moveSeconds)), e = t * t * (3 - 2 * t);
    control.pose(move.yaw + (move.toYaw - move.yaw) * e, move.pitch + (move.toPitch - move.pitch) * e);
    if (t >= 1) move = null;
  }
  function sectionFrame(dt: number) {
    const total = sections().length;
    if (sealing) {
      // 完成：剩下的補滿 + 一道亮光掃過
      const before = sealing; sealing += dt / 0.75; glow.uShine.value = Math.min(1, sealing - 1);
      if (visStale) return void (sealing = before);
      if (before < 1.6) film.fill(Math.min(1.05, (sealing - 1) * 1.9), paint, car.body.worldToLocal(camera.position.clone()), dt);
      if (sealing < 2) return;
      drips.fill(ids, 1.05, COLORS.indexOf(paint));
      sealing = 0; glow.uShine.value = -1; film.forget(); drips.forget(); refreshButtons();
      if (sec + 1 < total) { sec++; share = 0; arrived = false; const s = sections()[sec]; turnTo(s.yaw, s.pitch); ui.progress(sec, total, 0); }
      else startPeel();
      return;
    }
    if (move) return;
    if (!arrived) {
      // 鏡頭到位才決定這一塊的範圍；前面順手噴到的直接算進度
      const s = sections()[sec], a = control.angles;
      if (Math.abs(a.yaw - s.yaw) % 360 > 0.5 && 360 - (Math.abs(a.yaw - s.yaw) % 360) > 0.5) { control.pose(s.yaw, s.pitch); return; }
      if (Math.abs(lensTo().d - lens.d) > 0.02 * lens.d) return;
      drips.viewChanged(camera.position); ids = drips.inView(camera, tall() ? { x: 0.94, top: 0.72, bottom: -0.62 } : { x: 0.94, top: 0.8, bottom: -0.74 });
      arrived = true; check = 0;
    }
    idle = gun ? 0 : idle + dt;
    const blink = share > 0.55 && idle > tuning.missAfter ? 0.5 - 0.5 * Math.cos((idle - tuning.missAfter) * 5) : 0;
    glow.uMiss.value += (blink - glow.uMiss.value) * (1 - Math.exp(-dt * 14));
    if ((check -= dt) > 0) return;
    check = 0.1;
    share = Math.min(1, drips.covered(ids) / tuning.sectionDone);
    ui.progress(sec, total, share);
    if (share >= 1) {
      for (const t of drips.thickness(ids)) mine.push(t, 0, cm > tuning.peelStart ? 0.8 : 0, 0); // 補滿之前先記下玩家自己噴的
      sealing = 1; glow.uMiss.value = 0; ui.pop(); sound.ding([sec]); visStale = true; }
  }

  // ---------- 撕膠帶 ----------
  let strip = 0, peeled = 0, hold = false, ripAt = 0, tease = 0;
  const hand = new THREE.Vector3(), screenDir = new THREE.Vector2();
  function startPeel() {
    phase = 'peel'; strip = 0; peeled = 0; gun = null; hoverAt = null;
    ui.spraying(false); ui.peeling(true); sound.spray(false, cm, 0); tapes.hide(COLORS.indexOf(paint));
    turnTo(sections()[0].yaw, sections()[0].pitch); ui.hint('peel');
  }
  /** 膠帶兩端在螢幕上的位置 */
  function tapeOnScreen(along: number) {
    const p = (tapes.at(tapes.list[strip], along) ?? new THREE.Vector3()).applyMatrix4(car.body.matrixWorld).project(camera);
    return new THREE.Vector2(((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight);
  }
  function peelDrag(dx: number, dy: number) {
    if (!hold || move || peeled >= 1 || strip >= tapes.list.length) return;
    const t = tapes.list[strip], len = Math.hypot(dx, dy);
    screenDir.copy(tapeOnScreen(t.from * 0.7)).sub(tapeOnScreen(t.to * 0.7)).normalize();
    // 順著撕最快，但往哪拉都會動
    const along = Math.max(0, dx * screenDir.x + dy * screenDir.y);
    const add = (along * 0.6 + len * 0.4) / (Math.min(innerWidth, 560) * tuning.peelDrag);
    peeled = Math.min(1, peeled + add); ripAt += add;
    if (ripAt > 0.022) { ripAt = 0; sound.rip(Math.min(1, add * 22)); }
  }
  function peelFrame(dt: number) {
    tapes.update(dt);
    if (move) return;
    if (strip >= tapes.list.length) {
      if (!tapes.flying) finish();
      return;
    }
    if (tapes.flying) return;
    const t = tapes.list[strip];
    if (peeled > 0.72) { peeled = Math.min(1, peeled + dt * 2.6); if ((ripAt += dt) > 0.03) { ripAt = 0; sound.rip(0.9); } } // 過了大半就一口氣扯開
    tease += dt;
    const foot = (tapes.at(t, t.to + (t.from - t.to) * Math.max(0.06, peeled)) ?? new THREE.Vector3(0, 0.2, 0)).applyMatrix4(car.body.matrixWorld);
    if (!hold && peeled < 0.72) hand.lerp(foot.clone().addScaledVector(camUp, 0.5 + 0.12 * Math.sin(tease * 5)), 1 - Math.exp(-dt * 10)); // 沒人拉時翹著頭晃
    tapes.peel(strip, Math.max(0.06, peeled), hand, car.body, camera.position);
    if (peeled < 1) return;
    tapes.toss(strip, hand.clone().sub(foot).normalize());
    strip++; peeled = 0; sound.ding([4 + strip]);
  }
  function follow(x: number, y: number) { aim(x, y); ray.ray.at(dist - 0.35, hand); }

  // ---------- 結算 ----------
  let review: Review | null = null, card: Blob | null = null, spin = 0, turn = 360, from = { yaw: 0, pitch: 0 };
  function finish() {
    phase = 'spin'; spin = 0; hold = false;
    from = { ...control.angles };
    turn = 360 + ((((tuning.startYaw - from.yaw) % 360) + 540) % 360) - 180; // 轉一圈後停在最好看的角度
    ui.playing(false); sound.ding([0, 2, 3, 5]); glow.uShine.value = 0;
  }
  function spinFrame(dt: number) {
    glow.uShine.value = spin < 1 ? spin : -1;
    const t = Math.min(1, (spin += dt) / tuning.spinSeconds), e = t * t * (3 - 2 * t);
    control.pose(from.yaw + turn * e, from.pitch + (tuning.startPitch - from.pitch) * Math.min(1, e * 3));
    if (t < 1) return;
    // 只看玩家自己噴的，自動補滿的不算
    review = judge(Float32Array.from(mine), mine.filter((_, i) => i % 4 === 0).map((_, i) => i * 4), drips.count);
    phase = 'result'; panel = ui.result(review);
    const made = review;
    drawCard(photograph(), made).then((b) => { if (review === made) { card = b; ui.saveReady(); } }).catch((err) => console.error(err));
  }
  /** 用固定構圖另外拍一張特寫，跟螢幕大小無關 */
  function photograph() {
    const pose = { ...control.angles }, { w, photo: h } = CARD;
    control.pose(tuning.startYaw, 26); control.update(0, stage.mount); stage.scene.updateMatrixWorld(); stage.refreshShadow();
    camera.aspect = w / h; camera.setViewOffset(w, h, 0, h * 0.01, w, h);
    const d = fitDistance(tuning.startYaw, 26) * (tuning.carWidth / 0.86);
    camera.position.copy(camDir).multiplyScalar(d); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h);
    post.render(stage.scene, camera, d);
    out.getContext('2d')!.drawImage(renderer.domElement, 0, 0); // 同一格內取走，畫面不會閃
    control.pose(pose.yaw, pose.pitch); control.update(0, stage.mount); stage.refreshShadow();
    const keep = { ...lens }; resize(); Object.assign(lens, keep); placeCamera(0); camera.updateMatrixWorld();
    post.render(stage.scene, camera, dist);
    return out;
  }
  function again() {
    phase = 'play'; review = null; card = null; sec = 0; share = 0; mine = []; sealing = 0; idle = 0; arrived = false; move = null; glow.uShine.value = -1;
    film.clear(); drips.clear(); tapes.shuffle();
    const s = sections()[0]; control.pose(s.yaw, s.pitch); lens.d = 0;
    ui.peeling(false); ui.playing(true); ui.progress(0, sections().length, 0); refreshButtons();
  }
  showRingUntil = 0;
  const p2 = new THREE.Vector2(), toBody = new THREE.Matrix4();
  const aim = (x: number, y: number) => ray.setFromCamera(p2.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
  const sigma = () => (tuning.coneSize * cm) / 13;

  function refreshVisibility() { film.updateVisibility(stage.scene, camera); drips.viewChanged(camera.position); visStale = false; }
  function sprayFrame(dt: number) {
    if (!gun || move || sealing || !arrived) { if (gun) { gun.px = gun.x; gun.py = gun.y; sound.spray(false, cm, 0); } return null; } // 換塊時手指不用放開
    if (visStale) refreshVisibility();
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
    /** 噴漆時按哪裡都是噴；撕膠帶與看成績時都是拖 */
    hitsCar() { return phase === 'play'; },
    start(mode, x, y, touch) {
      hoverAt = null;
      if (phase === 'peel') { hold = true; follow(x, y); return; }
      if (phase === 'spin') return;
      if (mode === 'turn') { control.grab(); return; }
      film.save(); drips.save();
      control.halt(); ui.spraying(true); visStale = true;
      gun = { x, y, px: x, py: y, lift: touch ? tuning.touchLift : 0, depth: dist, speed: 0 };
      sound.click(true);
    },
    move(mode, dx, dy, dt, x, y) {
      if (mode === 'spray') { if (gun) { gun.x = x; gun.y = y; } return; }
      if (phase === 'peel') { follow(x, y); peelDrag(dx, dy); return; }
      if (phase !== 'result') return;
      const ref = Math.min(innerWidth, 560); // 電腦螢幕寬，用固定參考寬度手感才一致
      control.drag(dx / ref, dy / ref, dt);
    },
    end(mode, idle) {
      if (mode === 'turn') { hold = false; if (phase === 'result') control.release(idle); }
      else if (gun) { refreshButtons(); gun = null; ui.spraying(false); sound.spray(false, cm, 0); sound.click(false); }
    },
  });

  // ---------- 主迴圈 ----------
  let last = 0, fps = 60, slow = 0, warm = 0;
  function frame(now: number) {
    const raw = (now - last) / 1000; last = now;
    const dt = Math.min(raw, 0.05);
    if (phase === 'spin') spinFrame(dt);
    moveFrame(dt);
    if (phase === 'peel') peelFrame(dt);
    if (control.update(dt, stage.mount)) { stage.refreshShadow(); visStale = true; }
    placeCamera(dt);
    stage.scene.updateMatrixWorld(); camera.updateMatrixWorld();

    // 漆量用真實經過的時間，掉格也不會少噴；切回分頁那一大格不算
    const real = raw > 0 && raw < 0.4 ? raw : dt;
    if (phase === 'play') { if (sealing && visStale) refreshVisibility(); sectionFrame(dt); }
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
  again(); ui.hint('spray');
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
    Object.assign(window, { __spray: { stage, post, frame, ray, drips, sound, tuning, judge, state: () => ({ phase, review, card, sec, share, arrived, strip, peeled, ids: ids.length, moving: !!move, sealing }), tapes, again, film, control, uv, car, camera, renderer, fitDistance } });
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
