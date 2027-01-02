import * as THREE from 'three';
import { Post } from './post'; // 先載入：會改寫 three 的著色器片段
import { PIVOT_Y, loadCar, type CarModel } from './carModel';
import { CarControl } from './carControl';
import { bindInput } from './input';
import { MAT_Y, buildStage } from './stage';
import { glow, syncPaintTuning } from './paintMaterial';
import { Mist } from './mist';
import { Painter } from './painter';
import { Strips } from './strips';
import { Decal } from './decals';
import { BoothCam } from './boothcam';
import { Booth } from './booth';
import { Sound } from './sound';
import { buildUi, type Report } from './ui';
import { buildHome } from './home';
import { gradeOf, type Grade } from './review';
import { Bench, HUB, standOf } from './mod/bench';
import { ModView, makeSkins } from './mod/view';
import { craftOf } from './mod/judge';
import { rubs } from './mod/parts';
import { commit, keepForever, save, type Item } from './save';
import { buildSettings, greet, remind } from './settings';
import { Governor, LEVELS, onQuality, setQuality } from './quality';
import { CARD, drawCard, saveCard } from './card';
import { TILT as TILT_DEG } from './drips';
import { fitCar, measure, type Shape } from './framing';
import { baseOf, freshKey, infoOf, isBare, liveryOf, migrate, modOf, newItem } from './garage';
import { ECONOMY, buy, give, has, priceOf, starter } from './economy';
import * as orders from './orders';
import { buildPages } from './pages';
import { Unbox, type Goods } from './unbox';
import { Doll } from './doll';
import type { Held } from './inhand';
import type { Shot } from './framing';
import { HERO, type Label } from './boxart';
import * as boxart from './boxart';
import * as packs from './packs';
import { Studio, bounds } from './portrait';
import { SLOT_UV, type Slot } from './skin';
import { dropFilm, getFilm, putFilm, putFilmNow } from './vault';
import { CARS } from './names';
import { CAN, MIX, canIndex } from './cans';
import { HELP, helpFor } from './guide';
import { TEXT } from './text';
import { tuning } from './tuning';
import { measureScreen, size, upright } from './size';

const debug = new URLSearchParams(location.search).get('debug') === '1' || location.hash === '#debug', D = Math.PI / 180;

async function boot() {
  const veteran = save.rev > 0 || Object.keys(save.best).length > 0; migrate(); starter(veteran); orders.refill(); commit();
  let pick = (_: string) => {}, start = () => {}, openMail = () => {}, openShop = () => {}; // 3D 還沒好之前，先讓車單出來
  const home = buildHome({ pick: (k) => pick(k), start: () => start(), mail: () => openMail(), shop: () => openShop() }); home.select(save.items[save.car] ? save.car : save.shelf[0]);
  const canvas = document.getElementById('view') as HTMLCanvasElement, gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) return fatal(TEXT.fatal.webgl);
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, powerPreference: 'high-performance' }), stage = buildStage(renderer), post = new Post(renderer), camera = new THREE.PerspectiveCamera(26, 1, 0.5, 40), control = new CarControl(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, sound = new Sound(), mist = new Mist();
  stage.scene.add(mist.points);
  const ui = buildUi({ mute(v) { sound.setMuted(v); }, save() { if (card && review) void saveCard(card, review.grade, shownName); }, help: () => helpNow(), helped: () => { if (phase === 'bench') bench.again(); else if (phase === 'unbox') unbox.again(); }, again: () => goHome(true).then(remind), other: () => goHome(false).then(remind), back, settings: () => settings.open() }, sound.muted);
  const painter = new Painter(renderer, { scene: stage.scene, camera, sound, mist, ring: ui.ring }), { film, drips } = painter, grooves = grooveMaps(renderer), skins = makeSkins(film, grooves.maps), strips = new Strips(film, drips); stage.scene.add(strips.ribbon); painter.sprayed = (s, cm, can, size) => strips.dust(s, cm, can, size);
  /** 噴漆會用掉罐子裡的漆；快沒了會斷斷續續 */
  painter.use = (can, dt) => { if (can === MIX) return 1; const n = has(can.id); if (n <= 0) return 0; give(can.id, -dt / ECONOMY.canSeconds); return n < 0.06 ? (Math.random() < 0.45 + n * 8 ? 1 : 0.05) : 1; };

  // ---------- 車 ----------
  let phase: 'home' | 'bench' | 'booth' | 'unbox' | 'spin' | 'result' = 'home', cur = '', car!: CarModel, view: ModView | null = null, shape!: Shape, bare!: Shape, torso!: Shape, shownName = ''; const shapes = new Map<string, Shape>(), bares = new Map<string, Shape[]>(), mods = new Map<CarModel, ModView>(), decals: Decal[] = [], item = () => save.items[cur] as Item;
  /** 換車、換零件後噴漆資料要算一陣子，拆到每一格做一點；算完才能噴 */
  let job: Iterator<unknown> | null = null, need = false, loadedShape = '', parts: Record<Slot, string> = { wing: '', front: '', rear: '', skirt: '' };
  const partsOf = (): typeof parts => { const m = item()?.mod; return { wing: m?.wing ?? '', front: m?.kits.front ?? '', rear: m?.kits.rear ?? '', skirt: m?.kits.skirt ?? '' }; };
  function* prepare() {
    const it = item(), key = cur; yield* painter.load(car, isBare(it)); if (key !== cur) return; drips.sync(film.gather()); drips.recolor(film.gather()); drips.dryNow(); drips.count = it.drips; strips.set(it.strips); booth.keep = unpackKeep(it.keep, drips.n);
    for (const d of decals.splice(0)) d.dispose(); for (const s of it.decals) { const d = new Decal(s); car.body.add(d.mesh); d.lay(drips); decals.push(d); }
  }
  /** 首頁和拍照看裝好的整台車，噴漆間看拆開的 */
  const dress = (where: 'show' | 'booth') => { if (view && item()?.mod) { view.where = where; view.sync(item().mod); painter.stale = true; } };
  function prep() { need = true; if (phase === 'bench' && view && item()?.order) { view.deck.update(); item().craft = craftOf(view.car, item().mod, view.deck); pinNote(); } }
  function workFrame() {
    if (need && phase !== 'home' && !(phase === 'bench' && !bench.still)) { need = false; const k = view ? view.shapeKey(item().mod) : cur, now = partsOf(); for (const s of Object.keys(now) as Slot[]) if (now[s] !== parts[s]) { film.wipe(SLOT_UV[s]); saveFilm(); } parts = now; if (`${cur}|${k}` !== loadedShape) { loadedShape = `${cur}|${k}`; job = prepare(); } }
    if (!job || (phase === 'home' && (move || !canvas.classList.contains('on'))) || phase === 'unbox') return; gov.busy(); // 開箱的時候先不算，拿到桌上再說；剛打開時先讓車出現
    for (const t = performance.now(), budget = phase === 'home' ? 5 : 14; job && performance.now() - t < budget; ) if (job.next().done) { job = null; painter.stale = true; if (phase === 'bench') bench.filmReady(); }
  }
  async function bring(key: string) {
    const c = infoOf(key), model = await loadCar(c); if (!shapes.has(c.id)) { model.root.updateMatrixWorld(true); if (model.mod) mods.set(model, new ModView(model, skins)); else model.body.material = skins.car; model.body.castShadow = true; model.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.receiveShadow = true; }); if (model.mod) mods.get(model)!.sync(modOf(key, model.mod)); shapes.set(c.id, measure(model.root, model.body)); bares.set(c.id, [measure(model.root, model.body, (o) => o === model.mod?.chassis || o === model.mod?.clamp || o.name === 'socket'), measure(model.body, model.body)]); }
    return { model, paint: await getFilm(key) };
  }
  /** 把握把上的車換成這台，漆也換成它的 */
  function mountCar(key: string, { model, paint }: { model: CarModel; paint: Uint8Array | null }) {
    if (car) stage.mount.remove(car.root); car?.root.removeFromParent(); for (const d of decals.splice(0)) d.dispose(); cur = key; car = model; view = mods.get(model) ?? null; shape = shapes.get(infoOf(key).id)!; [bare, torso] = bares.get(infoOf(key).id)!; stage.mount.add(car.root); car.root.visible = true; car.root.position.set(0, -PIVOT_Y, 0); car.root.rotation.set(0, 0, 0); car.root.scale.setScalar(1);
    grooves.draw(car); film.clear(); film.setBase(baseOf(item().tint)); drips.reset(); strips.list = item().strips; if (paint) film.import(paint); if (view) { const m = modOf(key, model.mod!); view.where = 'show'; view.sync(m); view.deck.load(m.field); view.deck.bloom = 1; glow.uBloom.value = 1; }
    parts = partsOf(); loadedShape = `${cur}|${view ? view.shapeKey(item().mod) : cur}`; need = false; job = prepare(); if (!item().order) save.car = key; painter.stale = true; if (phase === 'home') reframe();
  }

  // ---------- 漆膜存檔 ----------
  let dirtyAt = 0, storing: Promise<unknown> = Promise.resolve();
  function saveFilm() { dirtyAt = performance.now() + 120; }
  /** 寫漆膜一律排隊：同時寫兩份的話，舊的可能比較晚寫完，把新的蓋掉 */
  const queue = <T>(f: () => Promise<T>) => (storing = storing.then(f).catch((e) => console.error(e)));
  let writing = 0, hurry = 0, rushed = false; // 還有幾份沒寫完；當場寫過幾次
  function flushFilm() { if (!dirtyAt) return storing; dirtyAt = 0; const key = cur, was = hurry; writing++; return queue(async () => { try { const d = await film.export(); return save.items[key] ? await putFilm(key, d, () => was === hurry || key !== cur) : null; } finally { writing--; } }); }
  /** 重新整理、關分頁、切到別的 App：剛噴的還沒寫進去，就當場寫完 */
  function flushNow() { if ((!dirtyAt && !writing) || !film.ready || job || !save.items[cur]) return; hurry++; putFilmNow(cur, film.exportNow()); dirtyAt = 0; rushed = true; }
  /** 收工：把漆面、做工記在車上，計分用 */
  function writeUp() { const it = item(); if (!it) return; if (film.ready && !job && drips.n) { drips.sync(film.gather()); it.keep = packKeep(booth.keep); if (it.painted) { it.drips = drips.count; it.paint = drips.summary(booth.keep, booth.coatOf(it)); } } if (view) { view.deck.update(); it.craft = craftOf(view.car, it.mod, view.deck); } commit(); }

  // ---------- 鏡頭 ----------
  const TILT = TILT_DEG * D, camDir = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)), camUp = new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT)), fit = (yaw: number, pitch: number, w = 1, h = 1) => fitCar(shape, camera, camDir, camUp, yaw, pitch, w, h).d, viewDir = camDir.clone();
  let dist = 0, refDist = 8, homeDist = 8, room = { x: 0, y: 0, w: size.w, h: size.safe }, settled = false;
  /** 鏡頭看著車中心（高 m）往右 x、往上 y 的地方，退 d */
  const lens = { x: 0, y: 0, m: 0, d: 0, raise: 0, shift: 0 }, inside = (r: typeof room, d: number, x = 0, y = 0, m = shape.mid) => ({ x, y, m, d, raise: 0.5 - (r.y + r.h / 2) / size.h, shift: 0.5 - (r.x + r.w / 2) / size.w });
  const cam = new BoothCam({ camera, dir: camDir, up: camUp, shape: () => bare, body: () => torso, room: () => booth.room(), angles: () => control.angles });
  function lensTo(dt: number) {
    if (phase === 'home') return inside(room, homeDist); const { yaw, pitch } = control.angles;
    if (phase === 'booth') { const q = cam.frame(dt, booth.reaching); return inside(booth.room(), q.d, q.x, q.y, bare.mid); }
    const r = phase === 'spin' ? { x: 0, y: 0, w: size.w, h: size.safe } : !upright() ? { x: 0, y: 0, w: size.w - panel.width, h: size.safe } : { x: 0, y: 0, w: size.w, h: size.safe - panel.height }, k = r.w / size.w;
    return inside(r, Math.max(3, fit(yaw, pitch, 1.18 * k, r.h / size.h) ** tuning.zoomFollow * (refDist / 1.18 / k) ** (1 - tuning.zoomFollow)));
  }
  const focus = new THREE.Vector3();
  /** 換場景時鏡頭不要跳：記下現在的位置，接下來半秒慢慢靠過去 */
  const hand = { t: 1, p: new THREE.Vector3(), q: new THREE.Quaternion(), x: 0, y: 0 };
  function handOff() { hand.t = 0; hand.p.copy(camera.position); hand.q.copy(camera.quaternion); hand.x = (camera.view?.offsetX ?? 0) / size.w; hand.y = (camera.view?.offsetY ?? 0) / size.h; }
  function placeCamera(dt: number) {
    const to = lensTo(dt), k = lens.d ? 1 - Math.exp(-dt * 7) : 1; settled = true; for (const q of ['x', 'y', 'm', 'd', 'raise', 'shift'] as const) { const step = (to[q] - lens[q]) * k; if (Math.abs(step) > 1e-5) { lens[q] += step; painter.stale = true; } if (Math.abs(to[q] - lens[q]) > 0.02) settled = false; }
    dist = lens.d; camera.aspect = size.w / size.h; camera.setViewOffset(size.w, size.h, size.w * lens.shift, size.h * lens.raise, size.w, size.h); stage.mount.updateMatrixWorld(); focus.set(0, lens.m, 0).applyMatrix4(car.body.matrixWorld).addScaledVector(camUp, lens.y); focus.x += lens.x; camera.position.copy(focus).addScaledVector(camDir, dist); camera.lookAt(focus);
    if (hand.t < 1) { hand.t = Math.min(1, hand.t + dt / 0.6); const e = THREE.MathUtils.smoothstep(hand.t, 0, 1), mix = THREE.MathUtils.lerp, q = camera.quaternion.clone(); camera.position.lerpVectors(hand.p, camera.position.clone(), e); camera.quaternion.slerpQuaternions(hand.q, q, e); camera.setViewOffset(size.w, size.h, size.w * mix(hand.x, lens.shift, e), size.h * mix(hand.y, lens.raise, e), size.w, size.h); dist = camera.position.distanceTo(focus); painter.stale = true; settled = false; }
  }

  // ---------- 尺寸與自動降級 ----------
  const gov = new Governor(); let panel = { width: 0, height: 0 }; onQuality(() => { gov.reset(); applyQuality(); });
  function applyQuality() { const q = LEVELS[gov.level]; renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * q.scale); post.smooth(q.smooth); renderer.setSize(size.w, size.h, false); post.setSize(renderer.domElement.width, renderer.domElement.height); stage.setShadowSize(q.shadow); glow.uView.value.set(renderer.domElement.width, renderer.domElement.height); }
  function reframe() { camera.aspect = size.w / size.h; refDist = fit(tuning.startYaw, tuning.startPitch); room = home.room(); homeDist = 0; for (let y = 0; y < 360; y += 30) homeDist = Math.max(homeDist, fit(y, tuning.startPitch, (1.2 * room.w) / size.w, (1.2 * room.h) / size.h)); } // 自己轉圈時距離不變，才不會忽大忽小
  function resize() { applyQuality(); if (phase === 'bench') { bench.resize(); return; } if (phase === 'unbox') unbox.resize(); reframe(); lens.d = 0; painter.stale = true; stage.lamp.visible = !upright(); if (phase === 'result') panel = ui.panelSize(); }

  // ---------- 轉車 ----------
  let move: { t: number; secs: number; yaw: number; pitch: number; toYaw: number; toPitch: number; mid?: () => void } | null = null;
  /** 車轉到指定角度，走最短的方向。turns：多轉幾圈；mid：轉到最快的那一刻做的事，換車藏在這裡 */
  function turnTo(yaw: number, pitch: number, turns = 0, secs = tuning.moveSeconds, mid?: () => void) { const a = control.angles; control.halt(); move?.mid?.(); move = { t: 0, secs, yaw: a.yaw, pitch: a.pitch, toYaw: a.yaw + ((((yaw - a.yaw) % 360) + 540) % 360) - 180 + (calm ? 0 : turns * 360), toPitch: pitch, mid }; }
  function moveFrame(dt: number) {
    if (!move) return; const m = move, was = control.angles.yaw, t = Math.min(1, (m.t += dt / m.secs)), e = t * t * (3 - 2 * t), yaw = m.yaw + (m.toYaw - m.yaw) * e; if (m.mid && t >= 0.5) { const f = m.mid; m.mid = undefined; f(); }
    control.pose(yaw, m.pitch + (m.toPitch - m.pitch) * e); if (Math.abs(m.toYaw - m.yaw) > 300 && Math.floor(yaw / 24) !== Math.floor(was / 24)) sound.tick(4 * t * (1 - t)); if (t >= 1 && move === m) move = null; // 轉盤的棘輪聲
  }
  /** 右上角的問號：現在這個畫面怎麼玩 */
  function helpNow() { return phase === 'bench' ? helpFor(bench.m.step) : HELP[phase === 'booth' ? booth.topic : phase === 'unbox' ? 'unbox' : phase === 'home' ? 'home' : 'result']; }
  const next = (painted = false) => { const o = order(); return o ? orders.todo(o, cur, painted) : null; };
  const onStand = () => { dress('show'); stage.bench(false); stage.mount.add(car.root); car.root.visible = true; car.root.position.set(0, -PIVOT_Y, 0); car.root.rotation.set(0, 0, 0); car.root.scale.setScalar(1); lens.d = 0; painter.stale = true; };

  // ---------- 首頁 ----------
  let want = '', rest = 9, eager = false; const soon = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
  pick = async (key) => {
    if (phase !== 'home' || key === want) return; want = key; eager = false; home.select(key); if (move) move.mid = undefined; await soon(); if (want !== key || phase !== 'home') return; // 先讓車單亮起來，再去生成車
    try { await flushFilm(); const got = await bring(key); if (want !== key || phase !== 'home') return; home.ready(); turnTo(tuning.startYaw, tuning.startPitch, 1, tuning.whirlSeconds, () => { mountCar(key, got); commit(); }); if (eager) begin(); } catch (e) { console.error(e); if (want === key) home.broken(); }
  };
  function homeFrame(dt: number) { if (move || control.held) { rest = 0; return; } const k = calm ? 0 : THREE.MathUtils.smoothstep((rest += dt), 1.2, 2.6); control.drift(tuning.homeSpin * k * dt, tuning.startPitch, 1 - Math.exp(-dt * 2 * k)); }
  const settings = buildSettings();
  /** 首頁以外的都收起來 */
  function tidy() { painter.up(); ui.hideResult(); ui.dim(false); ui.canLeave(false); ui.noHint(); pages.pin(null, () => {}); glow.uMiss.value = 0; glow.uShine.value = -1; shine = -1; booth.leave(); }
  async function goHome(again: boolean) {
    if (phase === 'home') return; if (phase === 'bench') { bench.leave(); writeUp(); onStand(); control.pose(tuning.startYaw, tuning.startPitch); } if (phase === 'booth') { tidy(); writeUp(); dress('show'); }
    if (phase === 'unbox') { unbox.leave(); onStand(); } const from = cur, done = phase === 'result'; tidy(); review = null; card = null; save.bench = null; save.room = null; commit(); phase = 'home'; rest = 0; void flushFilm();
    const key = save.items[from] && !save.items[from].order ? from : save.items[save.car] ? save.car : save.shelf[0]; home.show(true); settings.show(true); home.select(key); home.ready(); reframe(); want = key;
    if (key !== from) { want = ''; await pick(key); } else turnTo(tuning.startYaw, tuning.startPitch); if (again && done) (from === key ? begin : openMail)();
  }
  /** 開始改：先到工作桌；沒辦法拆的車（自己的模型）直接噴 */
  function begin(room: 'bench' | 'booth' = 'bench') {
    if (phase !== 'home' && phase !== 'unbox') return; const m = move; move = null; m?.mid?.(); if (want && want !== cur) { eager = true; return; } eager = false; home.show(false); settings.show(false); keepForever();
    if (room === 'booth' || !view) toBooth(); else toBench();
  }
  start = begin;
  function pinNote() { const o = order(); pages.pin(o, () => note()); } const order = () => (item()?.order ? save.orders.find((o) => String(o.id) === item().order) ?? null : null);

  // ---------- 工作桌 ----------
  const bench = new Bench({ stage, camera, sound, ring: ui.ring, photo: snapshot, painter, prep, todo: next, simple: () => simple(), saveFilm, mark() { item().prints = (item().prints ?? 0) + 1; saveFilm(); }, useCan: (c) => c === MIX || has(c.id) > 0, paint() { bench.leave(); writeUp(); onStand(); control.pose(tuning.startYaw, 20); toBooth(); }, done: complete });
  let arrive: Shot | null = null; // 鏡頭從開箱的地方接過來
  function toBench() { phase = 'bench'; save.room = 'bench'; ui.canLeave(true); bench.enter(cur, car, view!, shape.roof, arrive); arrive = null; painter.stale = true; pinNote(); for (const d of decals) d.mesh.visible = true; }

  // ---------- 噴漆間 ----------
  const booth = new Booth({ painter, strips, sound, camera, decals, body: () => car.body, roof: () => shape.roof, look(yaw, pitch, at, k) { cam.look(at, k); turnTo(yaw, pitch); }, close: () => cam.close, closer: () => cam.closer, rough: () => !!order()?.tasks.some((k) => k.kind === 'rough'), whole(on) { if (on === undefined || on !== cam.whole) cam.toggle(); }, spin(y, p) { const a = control.angles; turnTo((move?.toYaw ?? a.yaw) + y, THREE.MathUtils.clamp(a.pitch + p, tuning.pitchMin, tuning.pitchMax), 0, 0.3); }, hint: ui.hint, ring: ui.ring, need: (c) => Math.max(0.1, painter.area * (c.kind === 'clear' ? ECONOMY.clearArea : ECONOMY.canArea)), saveFilm, clearFilm() { film.clear(); drips.reset(); strips.set(item().strips); dirtyAt = 0; const key = cur; void queue(() => dropFilm(key)); commit(); }, apart() { fromBooth(); bench.apart(); }, done: fromBooth, todo: next, simple: () => simple() });
  function toBooth() { phase = 'booth'; save.bench = cur; save.room = 'booth'; ui.canLeave(true); cam.enter(calm); lens.d = 0; painter.scale = 1; if (car.mod?.lamps) car.mod.lamps.rotation.z = 0; need = true; dress('booth'); booth.enter(item(), !view || item().mod.open); if (!move) turnTo(tuning.startYaw, 20); pinNote(); commit(); }
  function fromBooth() { if (phase !== 'booth') return; booth.leave(); writeUp(); void flushFilm(); ui.noHint(); glow.uMiss.value = 0; if (view) toBench(); else complete(); }
  function back() { if (phase === 'booth' && view) fromBooth(); else void goHome(false); }
  function boothFrame(dt: number) { booth.frame(dt, film.ready && !job); glow.uMiss.value += (booth.blink(dt) - glow.uMiss.value) * (1 - Math.exp(-dt * 14)); }

  // ---------- 委託 ----------
  const pages = buildPages({ thumb: (id) => bench.thumb(id, car.mod ?? [...mods.values()][0]?.car), car(model) { const k = freshKey(); save.items[k] = newItem(model); save.shelf.push(k); home.paint(); }, accept(o) { orders.accept(o); commit(); void openOrder(o); }, money: () => home.paint(), pop: () => sound.pop(1300, 0.6), close: () => home.paint() });
  openMail = () => { const o = orders.active(); if (o) void openOrder(o); else pages.mail(); }; openShop = () => pages.shop('shop');
  const unbox = new Unbox({ stage, camera, sound, get again() { return !!save.seen.unbox; }, note(o, done) { pages.paper(o, [[TEXT.page.pinUp, 'accent', done]], done); }, stepped: () => commit(), opened(o) { orders.unpack(o); if (o.bare) { commit(); handOff(); onStand(); want = cur; toBooth(); return; } save.seen.unbox = 1; commit(); arrive = { ...unbox.shot, at: unbox.shot.at.clone() }; void workOn(o, 0); }, sent(o) { finishOrder(o); }, gleam() { shine = 0; sound.ding([5, 7]); },
    grip() { control.halt(); control.pose(tuning.startYaw, 20); control.update(0, stage.mount); stage.mount.updateMatrixWorld(); return { p: new THREE.Vector3(0, -PIVOT_Y, 0).applyMatrix4(stage.mount.matrixWorld), q: stage.mount.getWorldQuaternion(new THREE.Quaternion()), s: 1 }; } });
  /** 新手第一張：車已經拆好、噴完自動裝回去，只露出用得到的按鈕 */
  const simple = () => !!order()?.bare;
  /** 把現在這台從握把上拿下來，交給開箱、寄回的動畫 */
  function held(): Held { dress('show'); const sock = car.root.getObjectByName('socket'); if (sock) sock.visible = false; car.root.removeFromParent(); car.root.position.set(0, 0, 0); car.root.rotation.set(0, 0, 0); car.root.scale.setScalar(1); car.root.updateMatrixWorld(true); return { root: car.root, box: bounds(car.root), stand: standOf(car.mod!, item().mod), yaw: HUB.yaw }; }
  let busy = false;
  /** 這一箱每台車的盒子照片、替身。盒子上印的是出廠的樣子，所以先裝成剛出廠拍完，用的時候再換回真的那台 */
  let stock: { id: number; list: { label: Label; doll: Doll }[] } | null = null;
  async function goodsOf(o: orders.Order): Promise<Goods[]> {
    await flushFilm(); const got = new Map<string, { model: CarModel; paint: Uint8Array | null }>(); for (const key of o.cars) got.set(key, key === cur && item().painted ? { model: car, paint: await film.export() } : await bring(key));
    if (stock?.id !== o.id) {
      stock?.list.forEach((q) => q.doll.free()); stock = { id: o.id, list: [] }; const temp = '~';
      o.cars.forEach((key, i) => { // 中間不能停下來等：暫時的車不可以被存進進度裡
        const { model } = got.get(key)!, c = infoOf(key), t = liveryOf(o.tints[i]); save.items[temp] = newItem(save.items[key].model, o.tints[i], String(o.id)); mountCar(temp, { model, paint: null }); job = null; const [maker, ...name] = c.name.split(' ');
        stock!.list.push({ label: { maker, name: name.join(' '), livery: t.name, color: t.hex, no: o.no[i], side: portrait(180, 4, 1300, 640), hero: portrait(HERO.yaw, HERO.pitch, 1300, 800, HERO.fov) }, doll: new Doll(car, skins.car, film, baseOf(o.tints[i])) }); delete save.items[temp];
      });
    }
    const lend = (key: string): Held => { if (key !== cur) mountCar(key, got.get(key)!); if (item().painted || item().decals.length) while (job) if (job.next().done) job = null; return held(); };
    return o.cars.map((key, i) => ({ ...stock!.list[i], lend: () => lend(key) }));
  }
  async function openOrder(o: orders.Order) {
    if (busy) return; busy = true; try { if (o.state === 'work') { await workOn(o, Math.max(0, o.cars.indexOf(save.bench ?? ''))); return; } home.show(false); settings.show(false); keepForever(); phase = 'unbox'; move = null; save.room = 'unbox'; commit();
      if (o.bare) { const key = o.cars[0]; await flushFilm(); if (key !== cur) mountCar(key, await bring(key)); const h = held(), { chassis, clamp } = car.mod!; dress('booth'); chassis.visible = true; clamp.visible = false; ui.canLeave(true); unbox.startBare(o, h, chassis); return; }
      const goods = await goodsOf(o); stage.mount.remove(car.root); ui.canLeave(true); unbox.start(o, goods); } catch (e) { console.error(e); phase = 'result'; void goHome(false); } finally { busy = false; }
  }
  async function workOn(o: orders.Order, i: number) { const key = o.cars[i]; if (phase === 'bench') { bench.leave(); writeUp(); } if (phase === 'booth') { booth.leave(); writeUp(); } home.show(false); settings.show(false); phase = 'unbox'; await flushFilm(); if (key !== cur) mountCar(key, await bring(key)); onStand(); want = key; begin(); }
  function note() { const o = order(); if (!o) return; if (phase === 'bench') { view!.deck.update(); item().craft = craftOf(view!.car, item().mod, view!.deck); } else if (phase === 'booth') writeUp(); pinNote(); const acts: [string, string, () => void][] = o.cars.map((_, i) => [TEXT.page.nth(i + 1), 'line', () => void workOn(o, i)] as [string, string, () => void]).filter((_, i) => o.cars[i] !== cur); pages.paper(o, [...acts, [TEXT.page.send, 'accent', () => void send(o)], [TEXT.page.stay, 'line', () => {}]]); }
  async function send(o: orders.Order) {
    if (busy) return; busy = true; const from = phase === 'bench' ? { ...bench.shot, at: bench.shot.at.clone() } : null, key = cur; if (phase === 'bench') bench.leave(); if (phase === 'booth') booth.leave(); writeUp(); onStand(); pages.pin(null, () => {}); ui.canLeave(false); phase = 'unbox'; while (job) if (job.next().done) job = null; shots = [photograph()];
    try { const goods = o.bare ? [] : await goodsOf(o); unbox.pack(o, goods, Math.max(0, o.cars.indexOf(key)), from, o.bare ? held() : null); } catch (e) { console.error(e); unbox.leave(); finishOrder(o); } finally { busy = false; }
  }
  let shots: HTMLCanvasElement[] = [];
  function finishOrder(o: orders.Order) { try{for(let i=0;i<o.cars.length;i++)(window as any).__ev?.('car');}catch{}
    const b = orders.settle(o), names = o.cars.map((k) => infoOf(k).name).join(TEXT.ui.and), keys = [...o.cars]; onStand(); shownName = names; review = { grade: b.grade, score: b.score, quip: b.quip, sub: TEXT.bill.paid(o.who, b.total), rows: b.rows, tip: b.tip, again: TEXT.bill.again, other: TEXT.bill.home, go: true }; orders.deliver(o, b); save.room = null; commit(); for (const k of keys) void queue(() => dropFilm(k));
    phase = 'result'; panel = ui.result(review); control.pose(tuning.startYaw, tuning.startPitch); lens.d = 0; sound.ding(b.grade === 'C' ? [1, 0] : [0, 2, 3, 5]); const made = review; drawCard(shots[0], made, shownName).then((q) => { if (review === made) { card = q; ui.saveReady(); } }).catch((e) => console.error(e));
  }

  // ---------- 結算 ----------
  let review: (Report & { score: number; grade: Grade }) | null = null, card: Blob | null = null, spin = 0, turn = 360, from = { yaw: 0, pitch: 0 }, shine = -1;
  function complete() {
    if (order()) { note(); return; } if (phase === 'bench') bench.leave(); writeUp(); void flushFilm(); onStand(); control.pose(-90, 14); const it = item(), r = gradeOf(it); it.tries++; shownName = infoOf(cur).name;
    if (r.rows.length && (!it.best || it.best.score < r.score)) it.best = { grade: r.grade, score: r.score }; review = { ...r, sub: r.rows.length ? TEXT.review.score(r.score) : '', again: TEXT.review.again, other: TEXT.review.home }; save.bench = null; save.room = null; commit(); pages.pin(null, () => {}); ui.canLeave(false);
    phase = 'spin'; spin = 0; shine = 0; from = { ...control.angles }; turn = 360 + ((((tuning.startYaw - from.yaw) % 360) + 540) % 360) - 180; sound.ding([0, 2, 3, 5]);
  }
  function spinFrame(dt: number) {
    const t = Math.min(1, (spin += dt) / tuning.spinSeconds), e = t * t * (3 - 2 * t); control.pose(from.yaw + turn * e, from.pitch + (tuning.startPitch - from.pitch) * Math.min(1, e * 3)); if (t < 1 || !review) return; phase = 'result'; panel = ui.result(review); const made = review;
    drawCard(photograph(), made, shownName).then((b) => { if (review === made) { card = b; ui.saveReady(); } }).catch((err) => console.error(err));
  }

  // ---------- 拍照 ----------
  /** 用固定構圖另外拍一張特寫，跟螢幕大小無關 */
  function photograph() {
    const pose = { ...control.angles }, { w, photo: h } = CARD, lamp = stage.lamp.visible; stage.lamp.visible = false; glow.uToBody.value.copy(car.body.matrixWorld).invert(); control.pose(tuning.startYaw, 26); control.update(0, stage.mount); stage.scene.updateMatrixWorld(); glow.uToBody.value.copy(car.body.matrixWorld).invert(); stage.refreshShadow();
    camera.aspect = w / h; camera.setViewOffset(w, h, 0, 0, w, h); const d = fit(tuning.startYaw, 26, 0.86 / tuning.carWidth); focus.set(0, shape.mid, 0).applyMatrix4(car.body.matrixWorld); camera.position.copy(focus).addScaledVector(camDir, d); camera.lookAt(focus); camera.updateMatrixWorld();
    const out = post.snap(stage.scene, camera, d, w, h);
    stage.lamp.visible = lamp; control.pose(pose.yaw, pose.pitch); control.update(0, stage.mount); stage.refreshShadow(); camera.aspect = size.w / size.h; return out;
  }
  /** 去背的車，印在盒子上 */
  const studio = new Studio(renderer, () => stage.scene.environment), portrait = (yaw: number, pitch: number, w: number, h: number, fov?: number) => studio.take(car.root, yaw, pitch, w, h, () => glow.uToBody.value.copy(car.body.matrixWorld).invert(), fov);
  /** 幫零件拍一張小圖，給按鈕用 */
  function snapshot(o: THREE.Object3D) {
    const w = 176, h = 132, s = new THREE.Scene(), c = new THREE.PerspectiveCamera(20, w / h, 0.5, 20), lamp = new THREE.DirectionalLight(0xffe2c0, 3.2), out = document.createElement('canvas'); out.width = w; out.height = h; s.background = new THREE.Color(0x1c1a19); s.environment = stage.scene.environment; s.environmentIntensity = 1.5; lamp.position.set(-2, 3, 3); s.add(o, lamp); c.position.set(0, 0.7, 3.6); c.lookAt(0, 0, 0);
    renderer.setRenderTarget(null); renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.render(s, c); out.getContext('2d')!.drawImage(renderer.domElement, 0, 0); applyQuality(); return out.toDataURL('image/png');
  }

  // ---------- 手指 ----------
  let hoverAt: { x: number; y: number } | null = null;
  bindInput(canvas, {
    hover(at) { hoverAt = at?.onCar && phase === 'booth' ? at : null; if (!hoverAt && phase === 'booth') ui.ring(0, 0, 0); },
    mode(x, y, touch) { if (phase !== 'booth' || !film.ready || job) return 'turn'; return painter.over(x, y) || (touch && painter.over(x, y - tuning.touchLift)) ? 'spray' : 'turn'; },
    start(mode, x, y, touch) {
      hoverAt = null; if (phase === 'bench') { bench.down(x, y, touch); return; } if (phase === 'unbox') { unbox.down(x, y); return; } if (phase === 'spin') return;
      if (mode === 'spray') { move = null; control.halt(); ui.dim(true); booth.down(x, y, touch); return; } if (move) { if (move.mid) return; move = null; } control.grab();
    },
    move(mode, dx, dy, dt, x, y) { if (phase === 'bench') { bench.drag(dx, dy, x, y); return; } if (phase === 'unbox') { unbox.drag(dx, dy, x, y); return; } if (mode === 'spray') { booth.move(x, y); return; } if (!control.held) return; const ref = Math.min(size.w, 560), slow = phase === 'booth' ? 1 / Math.sqrt(Math.max(1, cam.times)) : 1; control.drag((dx / ref) * slow, (dy / ref) * slow, dt); },
    end(mode, idle) { if (phase === 'bench') { bench.release(); return; } if (phase === 'unbox') { unbox.release(); return; } if (mode === 'spray') { ui.dim(false); if (phase === 'booth') booth.up(); commit(); } else if (control.held) control.release(idle); },
    cancel(mode) { if (phase === 'bench') { bench.release(); return; } if (phase === 'unbox') { unbox.release(); return; } if (mode === 'spray') { ui.dim(false); booth.cancel(); } else if (control.held) control.release(9); },
    pinch(dx, dy, scale, x, y) {
      if (phase !== 'booth' || painter.gun) return; move = null; const [ox, oy] = cam.pinch(dx, dy, scale, x, y); if (!ox && !oy) return;
      const a = control.angles, ref = Math.min(size.w, 560), k = 1 / Math.sqrt(Math.max(1, cam.times)); control.pose(a.yaw + (ox / ref) * tuning.yawPerScreen * k, THREE.MathUtils.clamp(a.pitch + (oy / ref) * tuning.pitchPerScreen * k, tuning.pitchMin, tuning.pitchMax)); // 移到車的盡頭，剩下的拿來轉車
    },
    pinchEnd() { if (phase === 'booth') booth.fresh(); },
  });
  // 鍵盤開箱：Enter 做這一步，方向鍵轉著看盒子
  addEventListener('keydown', (e) => { if (phase !== 'unbox' || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLButtonElement || document.querySelector('dialog[open], .page:not([hidden])')) return; if (unbox.key(e.key)) e.preventDefault(); });
  // 滾輪縮放：對準滑鼠指的地方
  canvas.addEventListener('wheel', (e) => { if (phase === 'booth' && !painter.gun) cam.pinch(0, 0, Math.exp(-THREE.MathUtils.clamp(e.deltaY * (e.deltaMode ? 30 : 1), -120, 120) * 0.0022), e.clientX, e.clientY); }, { passive: true });

  // ---------- 主迴圈 ----------
  let last = 0, odd = false, sick = false;
  function frame(now: number) {
    const raw = (now - last) / 1000; last = now; const dt = Math.min(raw, 0.05); if (gov.tick(raw, dt)) applyQuality(); // 降畫質會清空畫布，一定要在畫之前做，不然會閃一格黑
    workFrame(); if (phase === 'home') homeFrame(dt); if (phase === 'spin') spinFrame(dt); moveFrame(dt); if (shine >= 0) { glow.uShine.value = shine; if ((shine += dt) > 1) { shine = -1; glow.uShine.value = -1; } }
    if (control.update(dt, stage.mount)) { odd = !odd; if (odd || phase !== 'home' || move || control.held) stage.refreshShadow(); painter.stale = true; } // 首頁慢慢轉時，影子隔一格更新就夠
    if (phase === 'bench') { bench.frame(dt); painter.dist = bench.dist; } else if (phase === 'unbox') { if (unbox.on) { unbox.frame(dt); } painter.dist = unbox.dist; } else { placeCamera(dt); painter.dist = dist; }
    stage.scene.updateMatrixWorld(); camera.updateMatrixWorld(); if (car) glow.uToBody.value.copy(car.body.matrixWorld).invert(); if (!painter.gun) painter.stale = true;
    // 漆量用真實經過的時間，掉格也不會少噴；切回分頁那一大格不算
    const real = raw > 0 && raw < 0.4 ? raw : dt; if (phase === 'booth') boothFrame(dt); camera.getWorldDirection(viewDir).negate(); if (!job) painter.frame(real, viewDir);
    if (phase === 'booth' && hoverAt && !painter.gun && booth.tool === 'gun') ui.ring(hoverAt.x, hoverAt.y, painter.radius);
    if (dirtyAt && now > dirtyAt && !painter.gun && !job) void flushFilm();
    if (phase !== 'unbox' || unbox.on) post.render(stage.scene, camera, painter.dist, null, phase === 'unbox');
  }

  // ---------- 開場 ----------
  stage.applyTuning(); syncPaintTuning(); ui.canLeave(false); booth.leave(); let key = save.bench && save.items[save.bench] ? save.bench : save.items[save.car] ? save.car : save.shelf[0]; const resume = save.bench === key;
  let first = await bring(key).catch((e) => { console.error(e); return null; }); if (!first) { key = save.shelf.find((k) => !infoOf(k).file) ?? key; first = await bring(key); } // 自己加的模型壞了，換一台能開的
  want = key; if (!save.items[key].order) home.select(key); mountCar(key, first); resize(); addEventListener('resize', () => { if (measureScreen()) resize(); }); control.pose(tuning.startYaw, tuning.startPitch); stage.refreshShadow();
  const parcel = orders.active(); if (resume) begin(save.room === 'booth' ? 'booth' : 'bench'); else if (save.room === 'unbox' && parcel?.state === 'box') void openOrder(parcel); // 上次改到一半、開箱開到一半：直接接著做
  frame(performance.now()); canvas.classList.add('on'); home.ready(); greet(!veteran); renderer.setAnimationLoop(frame);
  // 顯示核心被系統收走（手機切到背景常見）：進度都在存檔裡，重開頁面接著做
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); if (sick) return; sick = true; renderer.setAnimationLoop(null); if (phase === 'bench') bench.release(); commit(); let again = 0; try { again = Number(sessionStorage.getItem('spray64-lost')); sessionStorage.setItem('spray64-lost', String(Date.now())); } catch { /* 無痕模式 */ }
    const reload = () => { if (!document.hidden) location.reload(); }; if (Date.now() - again < 15000) { home.show(true); fatal(TEXT.fatal.lost); return; } if (document.hidden) document.addEventListener('visibilitychange', reload); else setTimeout(reload, 400);
  });
  const pause = () => { if (phase === 'bench') bench.release(); if (phase === 'booth' && painter.gun) { ui.dim(false); booth.up(); } flushNow(); commit(); };
  addEventListener('pagehide', pause); addEventListener('beforeinstallprompt', (e) => e.preventDefault()); // 不要讓瀏覽器自己跳出「安裝」蓋住按鈕
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); renderer.setAnimationLoop(null); } else if (!sick) { if (rushed) { rushed = false; dirtyAt ||= performance.now(); } /* 切回來了：換成壓縮過的那種存法 */ last = performance.now(); renderer.setAnimationLoop(frame); } });

  if (debug) {
    const [{ openDebugPanel }, { checkUv }, { MeshBVH }] = await Promise.all([import('./debugPanel'), import('./uvCheck'), import('three-mesh-bvh')]), checked = new Map<CarModel, ReturnType<typeof checkUv>>(), uvOf = () => { let u = checked.get(car); if (!u) checked.set(car, (u = checkUv((car.body.userData.whole as THREE.BufferGeometry | undefined) ?? car.body.geometry))); return u; };
    openDebugPanel(() => { stage.applyTuning(); syncPaintTuning(); resize(); stage.refreshShadow(); }, () => { const a = control.angles; return `${gov.fps.toFixed(0)} fps  ${TEXT.settings.quality} ${gov.level}\nyaw ${a.yaw.toFixed(0)}  pitch ${a.pitch.toFixed(0)}`; });
    Object.assign(window, { __spray: { gov, size, remind, setQuality, THREE, rubs, can: (id: string) => CAN[id], canIndex, priceOf, buy, modOf_: (k: string) => modOf(k, car.mod!), stage, post, frame, drips, sound, tuning, painter, strips, decals, booth, bench, unbox, pages, orders, begin, goHome, back, save, commit, film, control, camera, renderer, uvOf, MeshBVH, gradeOf, give, has, item, bring, mountCar, flushFilm, portrait, boxart, packs, liveryOf, MAT_Y, CARS, newItem, freshKey, car: () => car, view: () => view, pick: (k: string) => pick(k), cam, state: () => ({ phase, level: gov.level, review, card, cur, moving: !!move, busy: !!job || need || busy, settled, shine, dirty: !!dirtyAt }) } });
  }
}

/** 膠帶留白的點，一點一個位元 */
function packKeep(k: Uint8Array | null) { if (!k || !k.some((v) => v)) return ''; const b = new Uint8Array(Math.ceil(k.length / 8)); k.forEach((v, i) => { if (v) b[i >> 3] |= 1 << (i & 7); }); return btoa(String.fromCharCode(...b)); }
function unpackKeep(s: string, n: number) { if (!s) return null; const b = atob(s), k = new Uint8Array(n); if (b.length !== Math.ceil(n / 8)) return null; for (let i = 0; i < n; i++) k[i] = (b.charCodeAt(i >> 3) >> (i & 7)) & 1; return k; }

/** 門縫線：一張變暗、一張凹凸（邊緣柔一點）。畫布和貼圖只有一份，換車時重畫 */
function grooveMaps(renderer: THREE.WebGLRenderer) {
  const make = (soft: boolean) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const ctx = cv.getContext('2d')!, t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); const pen = (g: CanvasRenderingContext2D, car: CarModel) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024); car.grooves?.(g, soft); };
    return { t, draw(car: CarModel) { ctx.setTransform(1, 0, 0, 1, 0, 0); if (soft) { const big = document.createElement('canvas'), g = big.getContext('2d')!; big.width = big.height = 2048; g.scale(2, 2); pen(g, car); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(big, 0, 0, 1024, 1024); big.width = big.height = 0; } else pen(ctx, car); t.needsUpdate = true; } }; }; // 凹凸那張畫大一倍再縮小，邊緣才夠平滑
  const line = make(false), dent = make(true); line.t.colorSpace = THREE.SRGBColorSpace;
  return { maps: { map: line.t, bumpMap: dent.t, bumpScale: 1.5 }, draw(car: CarModel) { line.draw(car); dent.draw(car); } };
}
/** 跟 index.html 裡的同一個：把話寫在標題底下 */
declare function fatal(text: string): void;
boot().catch((e) => { console.error(e); fatal(TEXT.fatal.load); });
