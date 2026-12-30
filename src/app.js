// 載入素材、主迴圈，並把流程、規則、畫面與輸入接起來。
import { Color, Vector3 } from 'three';
import { createHero } from './anim/hero.js';
import { createAudio } from './audio.js';
import { decodeChar } from './char-format.js';
import { ARENA, CAMERA, CHARGE, COLORS, FEEL, MAX_FRAME, POWERS, PUMP, TOUCH, WEAPON, WEAPONS } from './config.js';
import { createFlow, escapeAction } from './flow.js';
import { createInput } from './input/input.js';
import { createCharacterMesh } from './render/character.js';
import { createCutin } from './render/cutin.js';
import { createEffects, createHitStop } from './render/effects.js';
import { createField } from './render/field.js';
import { createMarker } from './render/marker.js';
import { createPowerEffects } from './render/powers/index.js';
import { createOrbitInput, createPreview } from './render/preview.js';
import { createSet } from './render/set.js';
import { createShowcase } from './render/showcase.js';
import { createSmoke } from './render/smoke.js';
import { createStage } from './render/stage.js';
import { createGhosts, createTrail } from './render/trail.js';
import { createZombieViews } from './render/zombie-view.js';
import { RESOLUTIONS, SHAKES, createSave } from './save.js';
import { createGame } from './sim/game.js';
import { createCutinView } from './ui/cutin-view.js';
import { createFullscreen } from './ui/fullscreen.js';
import { createTutorial } from './tutorial.js';
import { createHud } from './ui/hud.js';
import { createI18n, pickLanguage } from './ui/i18n.js';
import { createScreens } from './ui/screens.js';
import { createTurn, rectOf } from './turn.js';
import { createTouchView } from './ui/touch-view.js';
import { createTutorialView } from './ui/tutorial-view.js';

const LEVEL = 'trial';
const KEEP = 3; // 最多留著幾位玩家角色的模型，換回來時不必重新下載
const IMPACT = { seconds: 0.085, stop: 0.1, shake: 0.22 }; // 大招命中的那一刻：黑白畫面、停頓、震動
const STARTS = new Set(['depart', 'restart', 'resume', 'keepPlaying']); // 會進入戰鬥的操作
// 標題畫面：主角站在牆角前面，鏡頭拉近放低，人物在畫面右側
const CORNER = -ARENA.size / 2 + 2.6;
const TITLE = { hero: { x: CORNER, z: CORNER, vx: 0, vz: 0, aim: Math.PI / 4 - 0.35, state: 'title' }, view: { height: 2.15, pitchDeg: 9, lookY: 0.76, shift: 0.2 } };

function openStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // 瀏覽器設定為封鎖時，連讀取都會丟出例外
  }
}

// 載入失敗的原因，顯示給玩家看。reason 對應 strings.js 的 loadError.*
const failure = (reason, cause, params) => Object.assign(new Error(reason, { cause }), { payload: { reason, ...params } });

// 下載一個模型，report(收到的位元組數)
async function download({ url, size }, report, signal) {
  const offline = (error) => {
    throw failure('offline', error);
  };
  const response = await fetch(url, { signal }).catch(offline);
  if (!response.ok) throw failure('http', null, { status: response.status });
  const bytes = new Uint8Array(size);
  let received = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read().catch(offline);
    if (done) break;
    if (received + value.length > size) throw failure('damaged');
    bytes.set(value, received);
    received += value.length;
    report(value.length);
  }
  if (received !== size) throw failure('damaged');
  return bytes.buffer;
}

// 同時下載全部的模型並建好，report 為整體的百分比。任何一個失敗（或被 stop 中斷）就全部取消，之後可以重來
async function loadCharacters(files, report, stop) {
  const total = files.reduce((sum, { size }) => sum + size, 0);
  const cancel = new AbortController();
  stop?.addEventListener('abort', () => cancel.abort());
  const made = [];
  let received = 0;
  const progress = (more) => {
    if (cancel.signal.aborted) return;
    received += more;
    report(Math.floor((received / total) * 100));
  };
  const loads = files.map(async (file) => {
    const bytes = await download(file, progress, cancel.signal);
    const mesh = await (async () => createCharacterMesh(decodeChar(bytes)))().catch((error) => {
      throw failure('damaged', error);
    });
    made.push(mesh);
    return mesh;
  });
  try {
    return await Promise.all(loads);
  } catch (error) {
    cancel.abort();
    await Promise.allSettled(loads);
    for (const mesh of made) mesh.dispose();
    throw error;
  }
}

// tools 為是否顯示測試按鈕
export function createApp({ canvas, ui, tools = false }) {
  const save = createSave(openStorage());
  const i18n = createI18n(save.data.language ?? pickLanguage(navigator.languages));
  const flow = createFlow();
  const audio = createAudio(() => new AudioContext({ latencyHint: 'interactive' }));
  audio.setVolume(save.data.volume);
  audio.setMusicVolume(save.data.music);
  const download = (url) => fetch(url).then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.status))));
  const sounds = {}; // 名稱 → 準備好的 Promise
  for (const [name, url] of Object.entries(__SOUNDS__))
    sounds[name] = audio.load(name, download(url));
  const touchView = createTouchView(ui);
  const cutinView = createCutinView(ui, { i18n }); // 在 HUD 下面，動畫中仍能按暫停
  const hud = createHud(ui, { i18n, tools });
  const lesson = createTutorialView(ui, { i18n, onNext: () => teach(() => tutorial.next()), onSkip: () => teach(finishTutorial), onCheck: () => audio.play('select') });
  // WebGL 中斷期間不能進入戰鬥，否則遊戲會在沒有畫面時進行
  let lost = false;
  const send = (action) => {
    if (action === 'choose' && fetching) return; // 還沒下載完
    if (!lost || !STARTS.has(action)) flow.send(action);
  };
  // 先換畫面再播放：進入暫停會停掉所有聲音，按鈕的音效要留著
  let picked = null; // 選定角色或武器之後，等動畫演完才送出的操作
  const press = (action) => {
    if (picked) return;
    if (action === 'choose' || action === 'depart') return pick(action);
    send(action);
    audio.play('select');
  };
  function pick(action) {
    if (fetching || (lost && STARTS.has(action))) return;
    picked = action;
    onShow().confirm();
    orbit.enabled = false;
    screens.lock(true);
    audio.play('select');
  }
  function finishPick(done) {
    if (!done || !picked) return;
    const action = picked;
    unlock();
    send(action);
  }
  function unlock() {
    picked = null;
    darken(0);
    screens.lock(false);
    orbit.enabled = flow.screen === 'weapons' || flow.screen === 'characters';
  }
  const shade = document.createElement('div'); // 進入地圖前的淡出
  shade.className = 'shade';
  const darken = (amount) => (shade.style.opacity = amount);
  darken(0);
  const fullscreen = createFullscreen();
  let picture = '';
  const turn = createTurn({ wanted: save.data.turn === 'on', onPortrait: () => flow.send('pause') });
  function onTurn() {
    save.update({ turn: 'on' }); // 下次直向開啟時直接轉好
    turn.use();
  }
  const screens = createScreens(ui, { i18n, save, send: press, onSetting: applySetting, fullscreen, thumbnail: () => picture, onTurn });
  ui.append(shade);

  let stage;
  try {
    stage = createStage(canvas);
  } catch (error) {
    console.warn(error);
    flow.onChange(({ screen, payload }) => screens.show(screen, payload));
    flow.send('failed', 'noWebgl');
    return { flow, i18n };
  }
  stage.shake.scale = SHAKES[save.data.shake];
  stage.setResolution(RESOLUTIONS[save.data.resolution]);
  stage.setShadow(save.data.shadow === 'on');

  const set = createSet(stage.renderer, { room: () => screens.room() });
  const preview = createPreview(set);
  const showcase = createShowcase(set);
  const choosing = (screen) => screen === 'characters' || screen === 'weapons';
  // 展示武器或角色時，拖曳轉動的是畫面上的那一個
  const onShow = () => (flow.screen === 'characters' ? showcase : preview);
  const orbit = createOrbitInput(canvas, { rotate: (...by) => onShow().rotate(...by), zoom: (by) => onShow().zoom(by) });
  const marker = createMarker();
  const effects = createEffects(stage);
  const smoke = createSmoke(stage.scene);
  const hitStop = createHitStop();
  stage.scene.add(createField().group, marker.group, marker.beacon);
  const trails = { saber: createTrail(stage.scene, COLORS.ayumu), bat: createTrail(stage.scene, COLORS.ayumu, { strength: 0.85 }) };
  const models = new Map(); // 已下載的玩家角色，越後面越近用過
  let character = null; // 場上的角色。選單上選的是 save.data.character
  let ghosts = null;
  let zombies = null;
  let hero = null;
  let power = null; // 大招的特效與動畫，出擊時才準備
  let cutin = null;
  let impact = 0; // 黑白畫面還要多久
  let game = null;
  let titleTime = 0;
  let inLevel = false;
  let weapon = save.data.weapon; // 這一關使用的武器。選單上正在看的是 save.data.weapon

  const input = createInput({ canvas, getView: stage.view, getPlayer: () => game.player });
  input.enabled = false;

  function applySetting(key, value) {
    // 設定裡的選項不發出聲音
    if (key === 'character') {
      audio.play('select');
      choose(value);
      return;
    }
    if (key === 'fullscreen') {
      if (flow.screen === 'title') audio.play('select');
      fullscreen.set(value === 'on');
      return;
    }
    save.update({ [key]: value });
    if (key === 'language') i18n.set(value);
    if (key === 'volume') audio.setVolume(value);
    if (key === 'music') audio.setMusicVolume(value);
    if (key === 'weapon') {
      audio.play('select');
      preview.show(value, COLORS[save.data.character]);
    }
    if (key === 'shake') stage.shake.scale = SHAKES[value];
    if (key === 'resolution') stage.setResolution(RESOLUTIONS[value]);
    if (key === 'shadow') {
      stage.setShadow(value === 'on');
      zombies.warm(() => stage.render()); // 現在就重新編譯，回到戰鬥時才不會卡一下
    }
  }

  // ---- 玩家角色 ----

  const remember = (id, mesh) => {
    models.delete(id);
    models.set(id, mesh);
    // 場上與選好的那兩位不能丟掉
    for (const old of [...models.keys()]) {
      if (models.size <= KEEP) break;
      if (old === character || old === save.data.character || old === id) continue;
      models.get(old).dispose();
      models.delete(old);
    }
  };

  const paleOf = (color) => `#${new Color(color).lerp(new Color('#ffffff'), 0.45).getHexString()}`;
  const GOLD = '#ffc02e'; // 巨大球棒的刀光

  // 換上場的角色：模型、殘影與所有代表色
  function cast(id) {
    if (character === id) return;
    ghosts?.dispose();
    power?.dispose();
    cutin?.dispose();
    hero?.dispose();
    power = cutin = null;
    character = id;
    const mesh = models.get(id).clone();
    mesh.group.children[0].castShadow = true;
    const color = COLORS[id];
    hero = createHero(mesh, { color });
    stage.scene.add(hero.group);
    ghosts = createGhosts(stage.scene, mesh, color, stage.camera.getWorldDirection(new Vector3()));
    // 光劍用代表色，球棒是偏白的風切
    trails.saber.setColor(color);
    trails.bat.setColor(paleOf(color));
    effects.setColor(color);
    marker.setColor(color);
  }

  // 出擊前先畫過一次，發動大招的那一刻才不會卡住
  function rehearse() {
    if (power) return;
    const color = COLORS[character];
    power = createPowerEffects({ scene: stage.scene, camera: stage.camera, id: character, color, mesh: models.get(character) });
    power.warm(() => stage.render());
    cutin = createCutin(stage.renderer, models.get(character), { id: character, color });
    cutin.warm();
  }

  // 選角色：沒下載過的先下載，完成後才算選定；途中可以改選別位
  let fetching = null; // { id, stop }
  function display() {
    const id = save.data.character;
    showcase.show(id, models.get(id), { color: COLORS[id], weapon: save.data.weapon });
  }
  function forget() {
    fetching?.stop.abort();
    fetching = null;
    screens.picking(null);
  }
  async function choose(id) {
    if (fetching?.id === id) return;
    forget();
    if (!models.has(id)) {
      const mine = (fetching = { id, stop: new AbortController() });
      const report = (percent) => fetching === mine && screens.picking({ id, percent });
      report(0);
      try {
        const [mesh] = await loadCharacters([__MODELS__.heroes[id]], report, mine.stop.signal);
        if (fetching !== mine) return mesh.dispose();
        remember(id, mesh);
      } catch (error) {
        if (fetching !== mine) return;
        console.warn(error);
        fetching = null;
        screens.picking({ id, reason: error.payload ?? { reason: 'damaged' } });
        return;
      }
      fetching = null;
    }
    save.update({ character: id });
    remember(id, models.get(id));
    screens.picking(null);
    if (flow.screen === 'characters') display();
  }

  // ---- 關卡 ----

  // 規則發生的事 → 畫面。hero 更新之後才呼叫，槍口的位置才是這一格的
  const show = {
    shot({ hand, weapon: by }) {
      const { feel } = WEAPONS[by];
      hitStop.renew(feel.stop);
      stage.shake.kick(feel.shake);
      if (by === 'shotgun') pumpIn = PUMP.from; // 彈殼等到拉滑套時才彈出
      else effects.shell(hero.muzzle(hand), game.player.aim, feel.shell);
    },
    blast({ heading }) {
      const muzzle = hero.muzzle('R');
      effects.blast({ x: game.player.x, y: muzzle.y, z: game.player.z }, heading);
      smoke.cough(muzzle, heading);
    },
    swing({ step, weapon: by }) {
      hitStop.renew(FEEL.meleeStop[step - 1]);
      trails[by].begin();
    },
    hit({ x, z, step, weapon: by, power: special }) {
      const at = { x, y: WEAPON.muzzleHeight, z };
      if (special && !step && game.held === 'minigun') return effects.spark(at, 0.8); // 打得太密，不停頓
      if (special && !step) return hitStop.hit(0.03); // 特效由大招自己負責
      effects.spark(at, step === 3 ? 1.5 : 1);
      hitStop.hit(step ? FEEL.meleeStop[step - 1] : WEAPONS[weapon].feel.stop);
      if (!step) return;
      stage.shake.kick(FEEL.shakeMelee[by][step - 1]);
      if (by === 'saber') effects.slash(at, step === 3 ? 1.5 : 1);
      else effects.ring(at, step === 3 ? '#ffffff' : '#ffd9e2', step === 3 ? 1.7 : 1);
    },
    appear: ({ x, z }) => smoke.hint({ x, y: 0.1, z }),
    poof: ({ x, z }) => smoke.puff({ x, y: 0.25, z }, 1.25),
    wall: ({ x, z }) => effects.spark({ x, y: WEAPON.muzzleHeight, z }, 0.5),
    hurt() {
      hero.hurt();
      stage.shake.kick(FEEL.shakeHurt);
    },
    power({ id }) {
      if (!game.power) return; // 同一格內就過關或倒下，大招已經取消
      cutin.start();
      cutinView.show(id, COLORS[id]);
      for (const trail of Object.values(trails)) trail.reset();
    },
    release() {
      if (game.power?.armed) {
        const { id, big } = POWERS[character].arm;
        hero.equip(id, big);
        trails.bat.setColor(GOLD);
      }
      hitStop.renew(IMPACT.stop);
      hitStop.hit(IMPACT.stop);
      stage.shake.kick(IMPACT.shake);
      if (save.data.impact === 'on') flash(IMPACT.seconds);
    },
    burst() {
      hitStop.renew(IMPACT.stop);
      hitStop.hit(IMPACT.stop);
      stage.shake.kick(IMPACT.shake);
    },
    powerEnd() {
      hero.equip(weapon);
      trails.bat.setColor(paleOf(COLORS[character]));
    },
    heart: () => stage.shake.kick(0.06),
    clear: () => save.update({ cleared: [...new Set([...save.data.cleared, LEVEL])] }), // 馬上存，不等畫面跳出
    stage({ stage: level }) {
      hud.announce(level);
      stage.shake.kick(0.12);
    },
    clearShown: () => flow.send('clearShown'),
    down: record, // 馬上存，不等畫面跳出
    downShown: () => flow.send('downShown'),
  };

  // 試煉的成績。用過測試按鈕的不算紀錄
  let aided = false;
  let result = null;
  function record() {
    const { done, stage: level } = game.progress;
    const fresh = !aided && done > save.data.best;
    if (fresh) save.update({ best: done });
    result = { done, stage: level, best: save.data.best, fresh };
  }

  function flash(seconds) {
    impact = seconds;
    document.documentElement.classList.toggle('impact', impact > 0);
  }
  const scene = () => ({ view: game.power, hero, player: game.player, zombies: game.zombies });

  function endCutin() {
    cutin?.stop();
    cutinView.hide();
  }

  function clearEffects() {
    endCutin();
    flash(0);
    hud.announce();
    power?.reset();
    pumpIn = Infinity;
    sinceWisp = 0;
    effects.reset();
    hitStop.reset();
    ghosts.reset();
    zombies.reset();
    smoke.reset();
    for (const trail of Object.values(trails)) trail.reset();
  }

  function startLevel(training = false) {
    game = createGame({ character, weapon, training });
    tutorial = training ? createTutorial({ weapon }) : null;
    if (training) lesson.open();
    markTutorial();
    aided = false;
    result = null;
    rehearse();
    clearEffects();
    hero.equip(weapon);
    hero.reset();
    stage.look();
    stage.snap(game.player);
    inLevel = true;
  }

  function showTitle() {
    inLevel = false;
    tutorial = null;
    markTutorial();
    cast(save.data.character);
    hero.equip('pistol'); // 標題的姿勢是為雙槍設計的
    hero.reset();
    clearEffects();
    marker.group.visible = marker.beacon.visible = false;
    stage.look(TITLE.view);
    stage.snap(TITLE.hero);
  }

  // ---- 操作教學：在真正的戰鬥裡教，只是還沒有殭屍 ----

  let tutorial = null;
  const markTutorial = () => document.documentElement.toggleAttribute('data-teaching', tutorial !== null);

  // 換到下一步時的準備與結束
  function advanceTutorial(change) {
    const before = tutorial.step;
    change();
    if (!tutorial || tutorial.step === before) return;
    if (tutorial.finished) return finishTutorial();
    if (tutorial.step === 'power') {
      game.charge = CHARGE.full;
      audio.play('charged');
    }
    if (tutorial.step === 'weapon') game.endPower(); // 說明的是自己的武器，璃奈與米雅要先收起大招的武器
  }
  // 按了教學的按鈕
  function teach(change) {
    if (!tutorial) return;
    audio.play('select');
    advanceTutorial(change);
    showTutorial();
  }
  function finishTutorial() {
    if (lesson.never) save.update({ tutorial: 'off' });
    tutorial = null;
    markTutorial();
    game.begin();
    hero.equip(weapon);
    power.reset();
  }

  // 要教的東西在畫面上的位置
  const PAD = 5;
  const around = (selector, round = 10) => () => {
    const { left, top, width, height } = rectOf(document.querySelector(selector));
    return { x: left - PAD, y: top - PAD, width: width + 2 * PAD, height: height + 2 * PAD, round };
  };
  const stick = (side) => () => {
    const { left, top } = rectOf(document.querySelector(`.stick[data-side=${side}]`));
    const r = TOUCH.radius + PAD;
    return { x: left - r, y: top - r, width: 2 * r, height: 2 * r, round: r };
  };
  const spot = new Vector3();
  function body() {
    const { clientWidth, clientHeight } = canvas;
    spot.set(game.player.x, 0.72, game.player.z).project(stage.camera);
    const r = (1.02 / CAMERA.viewHeight) * clientHeight;
    return { x: ((spot.x + 1) / 2) * clientWidth - r, y: ((1 - spot.y) / 2) * clientHeight - r, width: 2 * r, height: 2 * r, round: r };
  }
  const SHOWN = {
    move: { desktop: [body], touch: [body, stick('move')] },
    aim: { desktop: [body], touch: [body, stick('aim')] },
    health: { desktop: [around('.hp')], touch: [around('.hp')] },
    power: { desktop: [around('.charge')], touch: [around('.charge .sp'), around('.super', 40)] },
    effect: { desktop: [], touch: [] }, // 說明大招的效果，沒有特定的位置
    weapon: { desktop: [around('.gauge')], touch: [around('.gauge')] },
    pause: { desktop: [around('.tools [data-action=pause]')], touch: [around('.tools [data-action=pause]')] },
  };
  function showTutorial() {
    const { state, cast } = game?.player ?? {};
    if (!tutorial || flow.screen !== 'playing' || state !== 'active' || cast || cutin?.active) return lesson.hide();
    lesson.show(tutorial, { mode: input.mode, weapon, character }, SHOWN[tutorial.step][input.mode].map((find) => find()));
  }

  const SOUND = new Set(['hurt', 'down', 'clear', 'overheat', 'poof', 'charged', 'stage', 'burst']);
  const NAMED = { heart: 'heartPop', pop: 'bubblePop', swipe: 'claw' };
  const SHOT = { pistol: 'shot', shotgun: 'shotgunShot', smg: 'smgShot', minigun: 'smgShot', rifle: 'rifleShot' };
  const soundsOf = ({ type, step, id, hand, weapon: by }) => {
    if (type === 'shot') return by === 'minigun' && hand === 'L' ? [] : [SHOT[by]]; // 機槍兩手輪流，只響一半
    if (type === 'swing') return step === 3 ? [`${by}Swing`, 'finisher'] : [`${by}Swing`];
    if (type === 'hit') return [step ? `${by}Hit` : 'zombieHit'];
    if (type === 'release') return [`power_${id}`];
    if (NAMED[type]) return [NAMED[type]];
    return SOUND.has(type) ? [type] : [];
  };

  // 第三擊旋身時每隔一段時間留下一個殘影
  const GHOST_EVERY = 0.05;
  let sinceGhost = 0;
  function strike(dt) {
    if (!hero.cutting) return;
    trails[game.held].sample(hero.blade());
    sinceGhost += dt;
    if (game.held !== 'saber' || game.player.swing?.step !== 3 || game.player.swing.time > 0.26 || sinceGhost < GHOST_EVERY) return;
    sinceGhost = 0;
    ghosts.drop();
  }

  // 霰彈槍開火後拉滑套；衝鋒槍過熱時槍口冒煙，直到冷卻完
  const WISP_EVERY = 0.07;
  let pumpIn = Infinity;
  let sinceWisp = 0;
  function handle(dt) {
    pumpIn -= dt;
    if (pumpIn <= 0) {
      pumpIn = Infinity;
      audio.play('pump');
      effects.shell(hero.muzzle('R'), game.player.aim, WEAPONS.shotgun.feel.shell);
    }
    sinceWisp += dt;
    if (!game.status.overheated || sinceWisp < WISP_EVERY) return;
    sinceWisp = 0;
    smoke.wisp(hero.muzzle('R'));
  }

  // 推進一格：規則、角色、特效都在同一格更新，按下去的下一個畫面就看得到結果
  function step(dt, sample) {
    if (impact > 0) flash(impact - dt); // 在新的事件之前倒數，再慢的裝置也至少看得到一格
    const events = game.step(dt, sample);
    for (const { type, hand } of events) if (type === 'shot') hero.kick(hand);
    // 同一格打中很多個時，同樣的聲音只播一次
    for (const name of new Set(events.flatMap(soundsOf))) audio.play(name);
    hero.update(game.player, dt, hitStop.lag);
    for (const { type, enemy, heading } of events) if (type === 'hit') zombies.hit(enemy, heading);
    zombies.sync(game.zombies, dt, hitStop.lag);
    for (const event of events) {
      show[event.type]?.(event);
      power.on(event, scene());
    }
    effects.sync(game.bullets, hero.muzzle, WEAPONS[game.held].feel?.tracer);
    strike(dt);
    handle(dt);
    const paced = hitStop.update(dt);
    for (const trail of Object.values(trails)) trail.update(paced);
    ghosts.update(paced);
    effects.update(paced, dt);
    power.update(paced, scene());
    smoke.update(paced);
    marker.update(game.player, game.status);
    marker.locate(game.player, game.zombies, stage.camera.quaternion, dt);
    if (game.player.cast) marker.group.visible = false;
    showStatus();
    stage.follow(game.player, dt);
    if (tutorial && game.player.state === 'active') advanceTutorial(() => tutorial.update(dt, { player: game.player, events, busy: Boolean(cutin.active || game.player.cast) }));
    showTutorial();
  }

  function showStatus() {
    hud.update(game);
    touchView.charge(game.power ? 1 : game.charge / CHARGE.full, !game.power && game.charge >= CHARGE.full && game.player.state === 'active');
  }

  // 大招的動畫。遊戲停著，再按一次大招可以跳過
  function perform(dt) {
    lesson.hide();
    if (flow.screen === 'playing') {
      cutin.update(dt);
      if (input.sample().power) cutin.skip();
    }
    if (!cutin.active) {
      endCutin();
      if (character === 'shioriko') audio.play('wind'); // 接著開始旋轉
      return;
    }
    touchView.charge(1, cutin.time > cutin.timing.skip); // 按 ★ 也可以跳過
    cutinView.update(cutin.time);
    cutin.render();
  }

  let last = null;
  function frame(now) {
    const dt = last === null ? 0 : Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    if (choosing(flow.screen)) {
      const done = [showcase.update(dt), preview.update(dt)];
      darken(preview.shade);
      if (preview.shade > 0) audio.music(null, 1); // 跟著畫面一起淡出
      finishPick(done.includes(true));
      if (!choosing(flow.screen)) return; // 進入戰鬥，下一格再畫
      set.update(dt);
      if (flow.screen === 'weapons' && !set.sliding) showcase.clear(); // 已經滑出畫面
      set.render(flow.screen === 'weapons' ? preview.scale : 1);
      return;
    }
    if (inLevel && cutin?.active) return perform(dt);
    if (flow.screen === 'playing') step(dt, input.sample());
    else if (!inLevel) hero.update({ ...TITLE.hero, stateTime: (titleTime += dt) }, dt);
    touchView.update(input.sticks);
    stage.render(flow.screen === 'playing' ? dt : 0);
  }

  // ---- 流程 ----

  async function load() {
    try {
      const id = save.data.character;
      const [mesh, ...others] = await loadCharacters([__MODELS__.heroes[id], ...__MODELS__.zombies], screens.progress);
      remember(id, mesh);
      cast(id);
      zombies = createZombieViews(stage.scene, others, { sees: stage.sees });
      startLevel();
      zombies.warm(() => stage.render());
      // 選關畫面的縮圖：殭屍正在靠近
      for (let i = 0; i < 100; i++) step(1 / 30, { move: { x: 0, z: 0 }, aim: Math.PI / 4, presses: 0, auto: false });
      picture = stage.snapshot(480, 270);
      await Promise.race([sounds.select, new Promise((done) => setTimeout(done, 2000))]); // 按鈕的聲音準備好才能點，網路太慢就不等
      for (const [name, url] of Object.entries(__MUSIC__)) audio.loadMusic(name, download(url)); // 角色下載完才開始，不拖慢載入
      flow.send('loaded');
      stage.renderer.setAnimationLoop(frame);
    } catch (error) {
      console.warn(error);
      flow.send('failed', error.payload);
    }
  }

  const showMode = () => {
    document.documentElement.dataset.mode = input.mode;
    touchView.setVisible(flow.screen === 'playing' && input.mode === 'touch');
  };
  const pause = () => flow.send('pause');

  const MUSIC = { title: 'menu', levels: 'menu', credits: 'menu', characters: 'select', weapons: 'select' }; // 其他畫面沒有音樂
  flow.onChange(({ screen, from, action, payload }) => {
    if (action === 'retryLoad') load();
    if (screen !== 'settings') audio.music(MUSIC[screen] ?? null); // 設定沿用開啟它的畫面
    // 中途離開或重來也算成績
    if (inLevel && ((from === 'paused' && ['restart', 'toLevels'].includes(action)) || action === 'depart')) record();
    if (from === 'characters') forget();
    if (choosing(screen)) set.go(screen, choosing(from));
    else showcase.clear();
    if (screen === 'characters') display();
    if (action === 'depart') {
      weapon = save.data.weapon;
      cast(save.data.character);
    }
    // 教學途中重新開始就從頭教起；教完之後再來一次不會再出現
    if (action === 'depart') startLevel(save.data.tutorial === 'on');
    if (action === 'restart') startLevel(tutorial !== null && from === 'paused');
    if (screen === 'weapons') preview.show(save.data.weapon, COLORS[save.data.character]);
    unlock();
    if (action === 'keepPlaying') game.resume();
    if (action === 'loaded' || (screen === 'levels' && (inLevel || character !== save.data.character))) showTitle();
    if (screen === 'paused') {
      game.holdFire();
      audio.stop();
    }
    input.enabled = screen === 'playing';
    document.documentElement.dataset.screen = screen;
    if (screen !== 'playing') flash(0);
    hud.setVisible(inLevel && screen !== 'weapons' && screen !== 'characters', screen === 'playing');
    cutinView.setVisible(inLevel && screen === 'playing' && Boolean(cutin?.active));
    if (game) showStatus();
    showTutorial();
    showMode();
    screens.show(screen, screen === 'downed' ? result : payload);
    if (screen === 'playing' && turn.covered) pause();
  });
  input.onMode(showMode);
  input.onPause(pause);
  hud.onPause(() => press('pause'));
  hud.onHurt(() => game.hurt());
  hud.onKnockOut(() => game.knockOut());
  hud.onFill(() => {
    if (game.power || game.charge >= CHARGE.full) return;
    aided = true;
    game.charge = CHARGE.full;
    audio.play('charged');
  });
  hud.onSkip(() => {
    aided = true;
    game.skipTo(game.progress.done + 100);
  });
  touchView.onSuper(() => input.pressPower());
  // 恢復由 three.js 處理
  const setLost = (value) => {
    lost = value;
    document.documentElement.classList.toggle('lost', value);
  };
  canvas.addEventListener('webglcontextlost', () => {
    setLost(true);
    pause();
  });
  canvas.addEventListener('webglcontextrestored', () => setLost(false));
  addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || event.repeat || picked) return;
    const action = escapeAction(flow.screen);
    if (action) send(action);
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? audio.suspend() : audio.resume()));
  // 啟用聲音必須在玩家的操作當下。系統中斷（來電等）之後也由下一次操作恢復
  for (const type of ['pointerdown', 'pointerup', 'keydown'])
    addEventListener(type, () => {
      audio.unlock();
      audio.resume();
    }, { capture: true });
  showMode();
  load();

  return {
    // 測試用：直接跳到教學的某一步
    teachFrom(step) {
      tutorial = createTutorial({ weapon });
      advanceTutorial(() => tutorial.jump(step));
      showTutorial();
    },
    get tutorial() {
      return tutorial;
    },
    flow, i18n, save, stage, input, marker, effects, smoke, audio, step, set, preview, showcase, choose,
    get character() {
      return character;
    },
    get models() {
      return [...models.keys()];
    },
    get power() {
      return power;
    },
    get cutin() {
      return cutin;
    },
    get weapon() {
      return weapon;
    },
    get trail() {
      return trails[weapon];
    },
    get ghosts() {
      return ghosts;
    },
    get zombies() {
      return zombies;
    },
    get hero() {
      return hero;
    },
    get game() {
      return game;
    },
  };
}
