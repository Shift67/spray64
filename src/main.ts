import * as THREE from 'three';
import { Post } from './post'; // 先載入：會改寫 three 的著色器片段
import { PIVOT_Y, loadCar, type CarModel } from './carModel';
import { CarControl } from './carControl';
import { bindInput } from './input';
import { buildStage } from './stage';
import { Film, CM, type Spot } from './film';
import { Tapes, type Look } from './tape';
import { glow, paintMaterial, syncPaintTuning } from './paintMaterial';
import { Mist } from './mist';
import { Drips } from './drips';
import { Sound } from './sound';
import { buildUi, type Report } from './ui';
import { buildHome } from './home';
import { COLORS } from './colors';
import { judge, type Grade } from './review';
import { Bench, modOf } from './mod/bench';
import { ModView } from './mod/view';
import { rubs } from './mod/parts';
import { commit, keepForever, save } from './save';
import { buildKeepsake } from './keepsake';
import { CARD, drawCard, saveCard } from './card';
import { TILT as TILT_DEG, frameOf, viewBox, views } from './views';
import { fitCar, measure, type Shape } from './framing';
import { best, keepBest, lastCar, setLastCar } from './records';
import { CARS } from './names';
import { tuning } from './tuning';

const debug = new URLSearchParams(location.search).get('debug') === '1' || location.hash === '#debug';
const D = Math.PI / 180;

async function boot() {
  let pick = (_: number) => {}, start = () => {}; // 3D 還沒好之前，先讓車單出來
  const home = buildHome({ pick: (i) => pick(i), start: () => start() });
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) return fatal('這個瀏覽器不支援 WebGL2，換一個瀏覽器或更新系統試試。');
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, powerPreference: 'high-performance' });
  const stage = buildStage(renderer);
  const post = new Post(renderer);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 40);
  const control = new CarControl();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sound = new Sound();
  const drips = new Drips(() => sound.drip());
  const film = new Film(renderer, drips);
  const tapes = new Tapes();
  stage.scene.add(tapes.ribbon);
  const grooves = grooveMaps(renderer), coat = paintMaterial(film, tapes, grooves.maps);
  const mist = new Mist();
  stage.scene.add(mist.points);

  // ---------- 車 ----------
  let phase: 'home' | 'bench' | 'play' | 'peel' | 'spin' | 'result' = 'home';
  let car!: CarModel, info = CARS[0], shape!: Shape, frameSet = frameOf('', 0);
  const shapes = new Map<string, Shape>();
  /** 換車後噴漆資料要算一陣子，拆到每一格做一點；算完才能噴 */
  let job: Iterator<unknown> | null = null;
  function* prepare() { yield* drips.load(car.body, car.root); tapes.solid = drips.solid; yield* film.load(car.body, car.root); }
  function workFrame() {
    if (!job || (phase === 'home' && move)) return; // 轉盤在轉就先不算，免得卡
    warm = 0;
    for (const t = performance.now(), budget = phase === 'home' ? 5 : 14; job && performance.now() - t < budget; ) if (job.next().done) { job = null; visStale = true; }
  }
  /** 可以拆的車：把改裝狀態變成零件 */
  const mods = new Map<string, ModView>();
  function wearGrooves(model: CarModel) { Object.assign(model.body.material, grooves.maps); model.body.castShadow = true; model.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.receiveShadow = true; }); }
  async function bring(i: number) {
    const c = CARS[i], model = await loadCar(c);
    if (model.mod && !mods.has(c.id)) { mods.set(c.id, new ModView(model)); wearGrooves(model); mods.get(c.id)!.sync(modOf(c.id)); mods.get(c.id)!.deck.load(modOf(c.id).field); }
    if (!shapes.has(c.id)) shapes.set(c.id, measure(model.root, model.body));
    return model;
  }
  /** 把握把上的車換成這台，換上展示用的配色 */
  function mountCar(i: number, model: CarModel) {
    if (car) stage.mount.remove(car.root);
    car = model; info = CARS[i]; shape = shapes.get(info.id)!; frameSet = frameOf(info.id, shape.roof);
    stage.mount.add(car.root); car.root.updateWorldMatrix(true, true);
    grooves.draw(car);
    if (car.mod) { job = null; mods.get(info.id)!.sync(modOf(info.id)); } else { car.body.material = coat; job = prepare(); }
    dress(); setLastCar(info.id); reframe();
  }
  /** 首頁展示：玩家在這台車上最好的配色，還沒玩過就用原廠配色 */
  function dress() {
    if (car.mod) return;
    const c = COLORS[tapes.wear(info.id, best(info.id)?.look).paint];
    glow.uCoat.value.set(c.color.r, c.color.g, c.color.b, c.metal); glow.uShow.value = true;
  }

  // ---------- 鏡頭：車寬固定佔畫面比例 ----------
  const TILT = TILT_DEG * D, camDir = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)), camUp = new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT));
  const fit = (yaw: number, pitch: number, w = 1, h = 1) => fitCar(shape, camera, camDir, camUp, yaw, pitch, w, h).d;
  let dist = 0, refDist = 8, homeDist = 8, visStale = true;
  /** 首頁留給車的空位（px） */
  let room = { x: 0, y: 0, w: innerWidth, h: innerHeight };
  const tall = () => innerWidth / innerHeight < 0.9;
  const sections = () => views(tall(), frameSet);
  let sec = 0;
  /** 撕這條膠帶時從哪裡看：貼在側面的轉到側面，其餘從正上方 */
  function peelView() {
    const t = tapes.list[Math.min(strip, tapes.list.length - 1)];
    return Math.abs(t.g.z) < 0.5 ? sections()[0] : { yaw: t.g.z > 0 ? 0 : 180, pitch: 10, at: [0, shape.mid, 0], w: 2.15, h: 1.3 };
  }
  /** 鏡頭：對準點（車座標）、距離、車在畫面上的位移比例 */
  const lens = { x: 0, y: 0, z: 0, d: 0, raise: 0, shift: 0 };
  /** 整台車放進畫面上的這一塊 */
  const inside = (r: typeof room, d: number) => ({ x: 0, y: shape.mid, z: 0, d, raise: 0.5 - (r.y + r.h / 2) / innerHeight, shift: 0.5 - (r.x + r.w / 2) / innerWidth });
  function lensTo() {
    if (phase === 'home') return inside(room, homeDist);
    if (phase === 'play' || phase === 'peel') {
      const s = phase === 'play' ? sections()[sec] : peelView(), th = Math.tan((camera.fov * D) / 2), k = tuning.closeUp;
      const lensAt = { x: s.at[0], y: s.at[1], z: s.at[2], d: Math.max(s.w / th / camera.aspect, s.h / th) / 2 / k, raise: tuning.carRaise, shift: 0 };
      // 車再高也不能頂到進度的字、碰到顏色列；橫式的進度在左邊，上面可以用滿
      const H = innerHeight, r = tall() ? { y: 104, h: H - 190 } : H < 600 ? { y: 6, h: H - 12 } : { y: 14, h: H - 100 }, f = fitCar(shape, camera, camDir, camUp, s.yaw, s.pitch, 9, r.h / H / 0.74, s.at as number[]), q = Math.min(1, f.d / lensAt.d);
      if (tall()) return sec || phase === 'peel' ? { ...lensAt, d: Math.max(lensAt.d, f.d), raise: Math.min(tuning.carRaise, 0.5 - r.y / H - (f.y + r.h / H / 2) * q) } : lensAt;
      return { ...lensAt, d: Math.max(lensAt.d, f.d), raise: 0.5 - (r.y + r.h / 2) / H - f.y * q, shift: f.x * q - (H < 600 ? 84 : 30) / innerWidth };
    }
    // 成績面板：直式在下方，橫式在右側
    const r = phase === 'spin' ? { x: 0, y: 0, w: innerWidth, h: innerHeight } : !tall() ? { x: 0, y: 0, w: innerWidth - panel.width, h: innerHeight } : { x: 0, y: 0, w: innerWidth, h: innerHeight - panel.height };
    const { yaw, pitch } = control.angles, k = r.w / innerWidth;
    return inside(r, Math.max(3, fit(yaw, pitch, 1.18 * k, r.h / innerHeight) ** tuning.zoomFollow * (refDist / 1.18 / k) ** (1 - tuning.zoomFollow)));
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
  let panel = { width: 0, height: 0 };
  /** 只換解析度和陰影，不碰鏡頭與流程：自動降畫質走這裡，噴到一半也不會跳 */
  function applyQuality() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[level].dpr));
    renderer.setSize(innerWidth, innerHeight, false);
    post.setSize(renderer.domElement.width, renderer.domElement.height);
    stage.setShadowSize(LEVELS[level].shadow);
    glow.uView.value.set(renderer.domElement.width, renderer.domElement.height);
  }
  /** 依視窗和這台車的大小重算各種距離 */
  function reframe() {
    camera.aspect = innerWidth / innerHeight;
    refDist = fit(tuning.startYaw, tuning.startPitch);
    room = home.room(); homeDist = 0;
    for (let y = 0; y < 360; y += 30) homeDist = Math.max(homeDist, fit(y, tuning.startPitch, (1.2 * room.w) / innerWidth, (1.2 * room.h) / innerHeight)); // 自己轉圈時距離不變，才不會忽大忽小
  }
  /** 視窗大小變了：重新構圖，這一面的範圍也要重算 */
  function resize() {
    applyQuality(); if (phase === 'bench') { bench.resize(); return; } reframe();
    lens.d = 0; visStale = true; stage.lamp.visible = !tall(); // 直式的燈罩剛好在標題後面，只藏起來，光照不變
    if (phase === 'result') panel = ui.panelSize();
    if (phase === 'play') { const m = move; move = null; m?.mid?.(); arrived = false; }
  }
  /** 玩家自己噴的結果，一點四個數字，給 judge 用 */
  let mine: number[] = [];
  /** 這一面要噴的取樣點、進度、按下「這面好了」之後的補漆動畫（1..2） */
  let ids: number[] = [], share = 0, arrived = false, sealing = 0, idle = 0, check = 0;
  let move: { t: number; secs: number; yaw: number; pitch: number; toYaw: number; toPitch: number; mid?: () => void } | null = null;

  // ---------- 操作 ----------
  const ray = new THREE.Raycaster();
  let paint = COLORS[0], cm = tuning.startDistance;
  /** 噴漆中的螢幕座標；prev 是上一格的位置，兩點之間會補噴 */
  let gun: { x: number; y: number; px: number; py: number; lift: number; depth: number; speed: number; t: number; v: number } | null = null;
  let showRingUntil = 0, hoverAt: { x: number; y: number } | null = null;
  /** 這一局噴過漆了嗎：離開前要不要先問 */
  let touched = false, hinted = false;
  const ui = buildUi({
    color(i) { paint = COLORS[i]; },
    distance(v) { cm = v; if (arrived) showRingUntil = performance.now() + 700; },
    mute(v) { sound.setMuted(v); },
    undo() { if (gun || sealing || !drips.undoable) return; film.undo(); drips.undo(); check = 0; refreshButtons(); },
    next: sectionDone,
    save() { if (card && review) void saveCard(card, review.grade, info.name); },
    again: () => begin(),
    home: goHome,
    painted: () => touched && (phase === 'play' || phase === 'peel'),
  }, sound.muted);
  function refreshButtons() { ui.canUndo(drips.undoable > 0); }

  /** 車轉到指定角度，走最短的方向。turns：多轉幾圈；mid：轉到最快的那一刻做的事，換車、換漆都藏在這裡 */
  function turnTo(yaw: number, pitch: number, turns = 0, secs = tuning.moveSeconds, mid?: () => void) {
    const a = control.angles; control.halt(); move?.mid?.();
    move = { t: 0, secs, yaw: a.yaw, pitch: a.pitch, toYaw: a.yaw + ((((yaw - a.yaw) % 360) + 540) % 360) - 180 + (calm ? 0 : turns * 360), toPitch: pitch, mid };
  }
  function moveFrame(dt: number) {
    if (!move) return;
    const m = move, was = control.angles.yaw, t = Math.min(1, (m.t += dt / m.secs)), e = t * t * (3 - 2 * t), yaw = m.yaw + (m.toYaw - m.yaw) * e;
    if (m.mid && t >= 0.5) { const f = m.mid; m.mid = undefined; f(); }
    control.pose(yaw, m.pitch + (m.toPitch - m.pitch) * e);
    if (Math.abs(m.toYaw - m.yaw) > 300 && Math.floor(yaw / 24) !== Math.floor(was / 24)) sound.tick(4 * t * (1 - t)); // 轉盤的棘輪聲
    if (t >= 1 && move === m) move = null;
  }

  // ---------- 首頁 ----------
  let want = 0, rest = 9, eager = false;
  const paintSoon = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
  pick = async (i) => {
    if (phase !== 'home' || i === want) return;
    want = i; eager = false; home.select(i); if (move) move.mid = undefined; // 連點好幾台時，中間的直接跳過
    await paintSoon(); // 先讓車單亮起來，再去生成車
    if (want !== i || phase !== 'home') return;
    try {
      const model = await bring(i);
      if (want !== i || phase !== 'home') return;
      home.ready();
      turnTo(tuning.startYaw, tuning.startPitch, 1, tuning.whirlSeconds, () => { if (car !== model) mountCar(i, model); else dress(); shine = 0; });
      if (eager) begin();
    } catch (e) { console.error(e); if (want === i) home.broken(); }
  };
  /** 沒人碰的時候慢慢轉 */
  function homeFrame(dt: number) {
    if (move || control.held) { rest = 0; return; }
    const k = calm ? 0 : THREE.MathUtils.smoothstep((rest += dt), 1.2, 2.6);
    control.drift(tuning.homeSpin * k * dt, tuning.startPitch, 1 - Math.exp(-dt * 2 * k));
  }
  function goHome() {
    if (phase === 'home') return;
    if (phase === 'bench') { bench.leave(); backOnStand(); control.pose(tuning.startYaw, tuning.startPitch); }
    const done = phase === 'spin' || phase === 'result'; // 剛完成的車直接擺著看；中途放棄的換回展示配色
    phase = 'home'; gun = null; hold = false; hoverAt = null; sealing = 0; touched = false; review = null; card = null; glow.uMiss.value = 0; shine = glow.uShine.value = -1; rest = 0; want = CARS.indexOf(info);
    sound.spray(false, cm, 0); ui.spraying(false); ui.playing(false); ui.peeling(false); ui.canLeave(false);
    home.select(want); home.ready(); home.show(true); keepsake.show(true); reframe();
    if (car.mod) turnTo(tuning.startYaw, tuning.startPitch); else if (done) turnTo(tuning.startYaw, tuning.startPitch);
    else turnTo(tuning.startYaw, tuning.startPitch, 1, tuning.whirlSeconds, () => { dress(); shine = 0; });
  }
  /** 開始噴：車轉一圈，漆在最快的那一刻換成素車加膠帶，鏡頭同時靠近 */
  function begin() {
    if (phase === 'play' || phase === 'peel' || phase === 'bench') return;
    const m = move; move = null; m?.mid?.();
    if (want !== CARS.indexOf(info)) { eager = true; return; } // 這台還在生成，好了就開始
    eager = false; keepsake.show(false); keepForever();
    if (car.mod) { beginBench(); return; }
    phase = 'play'; review = null; card = null; mine = []; sealing = 0; idle = 0; closing = 1; touched = false; glow.uMiss.value = 0; shine = glow.uShine.value = -1;
    home.show(false); ui.peeling(false); ui.playing(true); ui.canLeave(true); ui.runs(0); openSection(0); refreshButtons(); sound.shake();
    const s = sections()[0];
    turnTo(s.yaw, s.pitch, 1, tuning.whirlSeconds * 1.5, () => { film.clear(); if (!job) drips.clear(); tapes.deal(info.id); glow.uShow.value = false; refreshButtons(); });
  }
  start = begin;

  // ---------- 改裝 ----------
  const bench = new Bench({ stage, camera, sound, ring: ui.ring, photo: snapshot, done(r) {
    backOnStand(); control.pose(-90, 14);
    review = { grade: r.grade, score: r.score, quip: r.quip, sub: r.sub, rows: r.rows, again: '再改一次' }; keepBest(info.id, { grade: r.grade, score: r.score }); showOff();
  } });
  function beginBench() {
    phase = 'bench'; review = null; card = null; touched = false; home.show(false); ui.playing(false); ui.canLeave(true);
    bench.enter(info.id, car, mods.get(info.id)!); visStale = true;
  }
  function backOnStand() { stage.mount.add(car.root); car.root.position.set(0, -PIVOT_Y, 0); car.root.rotation.set(0, 0, 0); lens.d = 0; visStale = true; }
  /** 幫零件拍一張小圖，給下面那排按鈕用 */
  function snapshot(o: THREE.Object3D) {
    const w = 176, h = 132, s = new THREE.Scene(), c = new THREE.PerspectiveCamera(20, w / h, 0.5, 20), lamp = new THREE.DirectionalLight(0xffe2c0, 3.2), out = document.createElement('canvas'); out.width = w; out.height = h;
    s.background = new THREE.Color(0x1c1a19); s.environment = stage.scene.environment; s.environmentIntensity = 1.5; lamp.position.set(-2, 3, 3); s.add(o, lamp); c.position.set(0, 0.7, 3.6); c.lookAt(0, 0, 0);
    renderer.setRenderTarget(null); renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.render(s, c); out.getContext('2d')!.drawImage(renderer.domElement, 0, 0); applyQuality();
    return out.toDataURL('image/png');
  }

  // ---------- 一塊一塊噴 ----------
  /** 從現在的漆開始算下一面，進度一定從 0 開始 */
  function openSection(i: number) { sec = i; share = 0; arrived = false; drips.mark(); ui.next(false); ui.progress(sec, sections().length, 0); }
  function sectionFrame(dt: number) {
    const all = sections(), total = all.length;
    if (sealing) {
      // 獎勵：剩下的補滿 + 一道亮光掃過。分數在按下的那一刻就記好了，跟這裡無關
      sealing += dt / 0.75; glow.uShine.value = Math.min(1, sealing - 1);
      film.fill(Math.min(1.05, (sealing - 1) * 1.9), paint, dt);
      ui.progress(sec, total, share + (1 - share) * Math.min(1, sealing - 1));
      if (sealing < 2) return;
      drips.sync(film.gather(), COLORS.indexOf(paint));
      sealing = 0; glow.uShine.value = -1; film.forget(); drips.forget(); refreshButtons();
      if (sec + 1 < total) { openSection(sec + 1); turnTo(all[sec].yaw, all[sec].pitch); }
      else startPeel();
      return;
    }
    if (move || job) return;
    if (!arrived) {
      // 鏡頭到位才決定這一面的範圍
      const s = all[sec], off = Math.abs(control.angles.yaw - s.yaw) % 360;
      if (off > 0.5 && 360 - off > 0.5) { control.pose(s.yaw, s.pitch); return; }
      if (Math.abs(lensTo().d - lens.d) > 0.02 * lens.d) return;
      drips.viewChanged(camera.position); ids = drips.region(camera, s, viewBox(tall(), innerHeight)); film.setRegion(ids, drips.feather(ids));
      arrived = true; check = 0;
      if (!hinted) { hinted = true; if (!gun) ui.hint('spray'); }
    }
    idle = gun ? 0 : idle + dt;
    const blink = share > 0.3 && idle > tuning.missAfter ? 0.5 - 0.5 * Math.cos((idle - tuning.missAfter) * 5) : 0;
    glow.uMiss.value += (blink - glow.uMiss.value) * (1 - Math.exp(-dt * 14));
    ui.runs(drips.count);
    if ((check -= dt) > 0) return;
    check = 0.1;
    share = drips.progress(ids);
    ui.progress(sec, total, share); ui.next(share >= tuning.sectionDone);
  }
  /** 玩家按下「這面好了」：先照畫面上真正的漆膜記分，再補滿 */
  function sectionDone() {
    if (phase !== 'play' || !arrived || move || sealing || share < tuning.sectionDone) return;
    drips.sync(film.gather()); drips.score(ids, mine);
    sealing = 1; glow.uMiss.value = 0; ui.next(false); ui.pop(); sound.ding([sec]);
  }

  // ---------- 撕膠帶 ----------
  let strip = 0, peeled = 0, hold = false, ripAt = 0, tease = 0, pointed = false;
  /** 最後把死角悄悄補完：0 開始，1 完成 */
  let closing = 1;
  /** 這台車噴得最多的顏色 */
  let look: Look;
  const hand = new THREE.Vector3(), screenDir = new THREE.Vector2();
  function startPeel() {
    phase = 'peel'; strip = 0; peeled = 0; pointed = false; gun = null; hoverAt = null; ui.runs(0);
    closing = 0; film.setLeft(drips.settle());
    const main = drips.mainPaint(); tapes.hide(main); look = { paint: main, tapes: tapes.key, under: tapes.under };
    ui.spraying(false); ui.peeling(true); sound.spray(false, cm, 0);
    const v = peelView(); turnTo(v.yaw, v.pitch);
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
    if (closing < 1) {
      film.fill((closing = Math.min(1, closing + dt / 0.8)) * 1.05, null, dt);
      if (closing >= 1) drips.sync(film.gather());
    }
    if (move) return;
    if (strip >= tapes.list.length) {
      if (!tapes.flying) finish();
      return;
    }
    if (tapes.flying) return;
    const v = peelView(), off = Math.abs(control.angles.yaw - v.yaw) % 360;
    if (off > 1 && 360 - off > 1) { turnTo(v.yaw, v.pitch); return; } // 下一條貼在另一面
    const t = tapes.list[strip];
    if (!pointed) { pointed = true; const a = tapeOnScreen(t.to * 0.7), b = tapeOnScreen(t.from * 0.7); if (!hold) ui.hint(Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? 'peel side' : 'peel'); }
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
  let review: (Report & { score: number; grade: Grade }) | null = null, card: Blob | null = null, spin = 0, turn = 360, from = { yaw: 0, pitch: 0 };
  /** 掃過車身的亮光（秒），負的 = 沒有 */
  let shine = -1;
  function finish() {
    ui.playing(false);
    // 只看玩家自己噴的，自動補滿的不算
    const r = judge(Float32Array.from(mine), mine.filter((_, i) => i % 4 === 0).map((_, i) => i * 4), drips.count);
    review = { ...r, sub: `${r.score} 分，垂流 ${r.drips} 道`, rows: [['覆蓋率', `${r.cover} / 45`], ['均勻度', `${r.even} / 35`], ['乾淨度', `${r.clean} / 20`]], again: '再噴一台' };
    keepBest(info.id, { grade: r.grade, score: r.score, look }); showOff();
  }
  /** 轉一圈，再顯示成績 */
  function showOff() {
    phase = 'spin'; spin = 0; hold = false; shine = 0;
    from = { ...control.angles };
    turn = 360 + ((((tuning.startYaw - from.yaw) % 360) + 540) % 360) - 180; // 轉一圈後停在最好看的角度
    sound.ding([0, 2, 3, 5]);
  }
  function spinFrame(dt: number) {
    const t = Math.min(1, (spin += dt) / tuning.spinSeconds), e = t * t * (3 - 2 * t);
    control.pose(from.yaw + turn * e, from.pitch + (tuning.startPitch - from.pitch) * Math.min(1, e * 3));
    if (t < 1 || !review) return;
    phase = 'result'; panel = ui.result(review);
    const made = review;
    drawCard(photograph(), made, info.name).then((b) => { if (review === made) { card = b; ui.saveReady(); } }).catch((err) => console.error(err));
  }
  /** 用固定構圖另外拍一張特寫，跟螢幕大小無關 */
  function photograph() {
    const pose = { ...control.angles }, { w, photo: h } = CARD, lamp = stage.lamp.visible; stage.lamp.visible = false; // 燈罩只會拍到一半
    control.pose(tuning.startYaw, 26); control.update(0, stage.mount); stage.scene.updateMatrixWorld(); stage.refreshShadow();
    camera.aspect = w / h; camera.setViewOffset(w, h, 0, 0, w, h);
    const d = fit(tuning.startYaw, 26, 0.86 / tuning.carWidth);
    focus.set(0, shape.mid, 0).applyMatrix4(car.body.matrixWorld);
    camera.position.copy(focus).addScaledVector(camDir, d); camera.lookAt(focus); camera.updateMatrixWorld();
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h);
    post.render(stage.scene, camera, d);
    out.getContext('2d')!.drawImage(renderer.domElement, 0, 0); // 同一格內取走，畫面不會閃
    stage.lamp.visible = lamp; control.pose(pose.yaw, pose.pitch); control.update(0, stage.mount); stage.refreshShadow();
    camera.aspect = innerWidth / innerHeight; applyQuality(); placeCamera(0); camera.updateMatrixWorld();
    post.render(stage.scene, camera, dist);
    return out;
  }
  const p2 = new THREE.Vector2(), toBody = new THREE.Matrix4();
  const aim = (x: number, y: number) => ray.setFromCamera(p2.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
  /** 噴幅：13 公分時的大小（車頂那面大一號）、目前距離下的大小 */
  const cone = () => tuning.coneSize * (phase === 'play' ? sections()[sec].brush : 1), sigma = () => (cone() * cm) / 13;

  function refreshVisibility() { film.updateVisibility(stage.scene, camera); drips.viewChanged(camera.position); visStale = false; }
  function sprayFrame(real: number) {
    const dt = Math.max(real, 1e-3);
    if (!gun || move || sealing || !arrived) { if (gun) { gun.px = gun.x; gun.py = gun.y; sound.spray(false, cm, 0); } return null; } // 換面時手指不用放開
    if (visStale) refreshVisibility();
    toBody.copy(car.body.matrixWorld).invert();
    const pxPerUnit = innerHeight / 2 / Math.tan((camera.fov * D) / 2) / dist;
    // 補噴間距小於噴幅的 0.6 倍 → 不會斷成一顆一顆；每 1/40 秒至少一次 → 顆粒感不隨 fps 改變
    const gap = Math.hypot(gun.x - gun.px, gun.y - gun.py) / (sigma() * pxPerUnit * 0.6);
    const n = Math.min(48, Math.max(1, Math.ceil(gap), Math.ceil(dt * 40)));
    // 起筆慢慢開、拖得快就多給漆：停頓處不會一坨，快掃也有基本著色
    gun.t += dt; gun.v += (Math.hypot(gun.x - gun.px, gun.y - gun.py) / pxPerUnit / dt - gun.v) * (1 - Math.exp(-dt * 20));
    const press = 0.3 + 0.7 * THREE.MathUtils.smoothstep(gun.t, 0, tuning.pressRamp), boost = Math.max(1, gun.v / (7.2 * sigma())) ** tuning.dragBoost;
    const spots: Spot[] = [], hit = new THREE.Vector3();
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n;
      aim(gun.px + (gun.x - gun.px) * t, gun.py + (gun.y - gun.py) * t - gun.lift);
      const h = drips.hit(ray.ray);
      if (h !== null) { gun.depth = h; touched = true; } // 滑出車身時沿用最後的深度，車緣照樣噴得到
      ray.ray.at(gun.depth, hit);
      const dir = ray.ray.direction.clone();
      const nozzle = hit.clone().addScaledVector(dir, -cm * CM).applyMatrix4(toBody);
      spots.push({ nozzle, dir: dir.transformDirection(toBody), seconds: (dt / n) * press * boost });
    }
    film.spray(spots, paint, cm, cone(), dt);
    drips.spray(spots, cm, COLORS.indexOf(paint), cone());
    // 每秒移動半個畫面寬 ≈ 很快
    const speed = Math.min(1, Math.hypot(gun.x - gun.px, gun.y - gun.py) / dt / (Math.min(innerWidth, 560) * 1.2));
    gun.speed += (speed - gun.speed) * (1 - Math.exp(-dt * 12));
    sound.spray(true, cm, gun.speed);
    gun.px = gun.x; gun.py = gun.y;
    return hit;
  }

  bindInput(canvas, {
    hover(at) { hoverAt = at?.onCar ? at : null; },
    /** 噴漆時按哪裡都是噴；首頁、撕膠帶、看成績時都是拖 */
    hitsCar() { return phase === 'play'; },
    start(mode, x, y, touch) {
      hoverAt = null;
      if (phase === 'bench') { bench.down(x, y, touch); return; }
      if (phase === 'peel') { hold = true; follow(x, y); return; }
      if (phase === 'spin') return;
      if (mode === 'turn') { if (phase === 'home' && move) { if (move.mid) return; move = null; } control.grab(); return; }
      film.save(); drips.save();
      control.halt(); ui.spraying(true); visStale = true;
      gun = { x, y, px: x, py: y, lift: touch ? tuning.touchLift : 0, depth: dist, speed: 0, t: 0, v: 0 };
      sound.click(true);
    },
    move(mode, dx, dy, dt, x, y) {
      if (phase === 'bench') { bench.drag(dx, dy, x, y); return; }
      if (mode === 'spray') { if (gun) { gun.x = x; gun.y = y; } return; }
      if (phase === 'peel') { follow(x, y); peelDrag(dx, dy); return; }
      if ((phase !== 'result' && phase !== 'home') || !control.held) return;
      const ref = Math.min(innerWidth, 560); // 電腦螢幕寬，用固定參考寬度手感才一致
      control.drag(dx / ref, dy / ref, dt);
    },
    end(mode, idle) {
      if (phase === 'bench') { bench.release(); return; }
      if (mode === 'turn') { hold = false; if (control.held) control.release(idle); }
      else if (gun) { refreshButtons(); gun = null; ui.spraying(false); sound.spray(false, cm, 0); sound.click(false); }
    },
  });

  // ---------- 主迴圈 ----------
  let last = 0, fps = 60, slow = 0, warm = 0, odd = false;
  function frame(now: number) {
    const raw = (now - last) / 1000; last = now;
    const dt = Math.min(raw, 0.05);
    // 降畫質會清空畫布，一定要在畫之前做，不然會閃一格黑
    if (raw > 0 && raw < 0.5) fps += (1 / raw - fps) * 0.05;
    if ((warm += dt) > 2 && level < LEVELS.length - 1) {
      slow = fps < 45 ? slow + dt : 0;
      if (slow > 1) { level++; slow = 0; warm = 0; fps = 60; applyQuality(); }
    }
    workFrame();
    if (phase === 'home') homeFrame(dt);
    if (phase === 'spin') spinFrame(dt);
    moveFrame(dt);
    if (phase === 'peel') peelFrame(dt);
    if (shine >= 0 && phase !== 'play') { glow.uShine.value = shine; if ((shine += dt) > 1) { shine = -1; glow.uShine.value = -1; } }
    if (control.update(dt, stage.mount)) { odd = !odd; if (odd || phase !== 'home' || move || control.held) stage.refreshShadow(); visStale = true; } // 首頁慢慢轉時，影子隔一格更新就夠
    if (phase === 'bench') bench.frame(dt); else placeCamera(dt);
    stage.scene.updateMatrixWorld(); camera.updateMatrixWorld();

    // 漆量用真實經過的時間，掉格也不會少噴；切回分頁那一大格不算
    const real = raw > 0 && raw < 0.4 ? raw : dt;
    if (phase === 'play') sectionFrame(dt);
    const wet = phase !== 'home' && phase !== 'bench' && !job && !car.mod;
    if (wet) film.drawDrips(drips.update(real));
    const at = wet ? sprayFrame(real) : null;
    if (!at) film.dry(real);
    const unitPx = 1 / 2 / Math.tan((camera.fov * D) / 2);
    mist.update(dt, unitPx * renderer.domElement.height, at, camDir, sigma(), paint.color);
    const r = (sigma() * 1.7 * unitPx * innerHeight) / dist;
    if (gun) ui.ring(gun.x, gun.y - gun.lift, r, !!at && drips.under > tuning.tooThick);
    else if (hoverAt && phase === 'play') ui.ring(hoverAt.x, hoverAt.y, r);
    else if (phase !== 'bench') ui.ring(innerWidth / 2, innerHeight * (0.5 - tuning.carRaise), phase === 'play' && now < showRingUntil ? r : 0);

    post.render(stage.scene, camera, phase === 'bench' ? bench.dist : dist);
  }

  // ---------- 開場 ----------
  stage.applyTuning();
  ui.playing(false); ui.canLeave(false);
  const keepsake = buildKeepsake();
  want = Math.max(0, CARS.findIndex((c) => c.id === (save.bench ?? lastCar()))); home.select(want);
  let first = await bring(want).catch((e) => { console.error(e); return null; });
  if (!first) { want = CARS.findIndex((c) => !c.file); home.select(want); first = await bring(want); } // 自己加的模型壞了，換一台能開的
  mountCar(want, first); resize(); addEventListener('resize', resize);
  control.pose(tuning.startYaw, tuning.startPitch); stage.refreshShadow();
  if (save.bench === info.id && car.mod) begin(); // 上次改到一半：直接回到工作桌
  frame(performance.now()); canvas.classList.add('on'); home.ready();
  renderer.setAnimationLoop(frame);
  // 切到背景時完全停下，回來不會跳一大格
  // 顯示核心被系統收走（手機切到背景常見）：進度都在存檔裡，重開頁面接著做
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); renderer.setAnimationLoop(null); if (phase === 'bench') { bench.release(); commit(); }
    let again = 0; try { again = Number(sessionStorage.getItem('spray64-lost')); sessionStorage.setItem('spray64-lost', String(Date.now())); } catch { /* 無痕模式 */ }
    const reload = () => { if (!document.hidden) location.reload(); };
    if (Date.now() - again < 15000) { home.show(true); fatal('畫面一直當掉，進度已經存好了。關掉其他分頁再重新整理。'); return; }
    if (document.hidden) document.addEventListener('visibilitychange', reload); else setTimeout(reload, 400);
  });
  addEventListener('pagehide', () => { if (phase === 'bench') { bench.release(); commit(); } });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (phase === 'bench') { bench.release(); commit(); } renderer.setAnimationLoop(null); if (gun) { gun = null; ui.spraying(false); sound.spray(false, cm, 0); refreshButtons(); } }
    else { last = performance.now(); renderer.setAnimationLoop(frame); }
  });

  if (debug) {
    const [{ openDebugPanel }, { checkUv }] = await Promise.all([import('./debugPanel'), import('./uvCheck')]), checked = new Map<CarModel, ReturnType<typeof checkUv>>();
    const uvOf = () => { let u = checked.get(car); if (!u) checked.set(car, (u = checkUv(car.body.geometry))); return u; };
    openDebugPanel(() => { stage.applyTuning(); syncPaintTuning(); resize(); stage.refreshShadow(); }, () => {
      const a = control.angles, uv = uvOf();
      return `${fps.toFixed(0)} fps  畫質 ${level}\nyaw ${a.yaw.toFixed(0)}  pitch ${a.pitch.toFixed(0)}\nUV 島 ${uv.islands} 重疊 ${uv.overlapPx}px 島距 ${uv.minGapPx}px`;
    });
    Object.assign(window, { __spray: {
      stage, post, frame, drips, sound, tuning, judge, tapes, rubs, begin, goHome, bench, save, commit, film, control, camera, renderer, uvOf,
      ids: () => ids, mine: () => mine, car: () => car, brush: () => sections()[sec].brush, frameSet: () => frameSet, pick: (i: number) => pick(i),
      state: () => ({ phase, level, review, card, sec, share, arrived, strip, peeled, closing, ids: ids.length, mine: mine.length / 4, moving: !!move, sealing, blink: glow.uMiss.value, car: info.id, busy: !!job, show: glow.uShow.value, touched }),
    } });
  }
}

/** 門縫線：同時當凹凸與變暗。畫布和貼圖只有一份，換車時重畫 */
function grooveMaps(renderer: THREE.WebGLRenderer) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const ctx = cv.getContext('2d')!, make = () => { const t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); return t; };
  const bumpMap = make(), map = make(); map.colorSpace = THREE.SRGBColorSpace;
  return {
    maps: { map, bumpMap, bumpScale: 1.5 },
    draw(car: CarModel) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1024, 1024); car.grooves?.(ctx); map.needsUpdate = bumpMap.needsUpdate = true; },
  };
}

/** 跟 index.html 裡的同一個：把話寫在標題底下 */
declare function fatal(text: string): void;

boot().catch((e) => { console.error(e); fatal('載入失敗，重新整理試試。'); });
