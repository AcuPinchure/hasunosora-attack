// 載入素材、主迴圈，並把流程、規則、畫面與輸入接起來。
import { Vector3 } from 'three';
import { createHero } from './anim/hero.js';
import { createAudio } from './audio.js';
import { decodeChar } from './char-format.js';
import { ARENA, COLORS, FEEL, MAX_FRAME, PUMP, WEAPON, WEAPONS } from './config.js';
import { createFlow, escapeAction } from './flow.js';
import { createInput } from './input/input.js';
import { createCharacterMesh } from './render/character.js';
import { createEffects, createHitStop } from './render/effects.js';
import { createField } from './render/field.js';
import { createMarker } from './render/marker.js';
import { createOrbitInput, createPreview } from './render/preview.js';
import { createSmoke } from './render/smoke.js';
import { createStage } from './render/stage.js';
import { createGhosts, createTrail } from './render/trail.js';
import { createZombieViews } from './render/zombie-view.js';
import { RESOLUTIONS, SHAKES, createSave } from './save.js';
import { createGame } from './sim/game.js';
import { createFullscreen } from './ui/fullscreen.js';
import { createHud } from './ui/hud.js';
import { createI18n, pickLanguage } from './ui/i18n.js';
import { createScreens } from './ui/screens.js';
import { createTouchView } from './ui/touch-view.js';

const LEVEL = 'test';
const STARTS = new Set(['depart', 'restart', 'resume', 'keepPlaying']); // 會進入戰鬥的操作
// 標題畫面：步夢站在牆角前面，鏡頭拉近放低，人物在畫面右側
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

// 同時下載全部的模型並建好，report 為整體的百分比。任何一個失敗就全部取消，之後可以重來
async function loadCharacters(files, report) {
  const total = files.reduce((sum, { size }) => sum + size, 0);
  const cancel = new AbortController();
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

export function createApp({ canvas, ui }) {
  const save = createSave(openStorage());
  const i18n = createI18n(save.data.language ?? pickLanguage(navigator.languages));
  const flow = createFlow();
  const audio = createAudio(() => new AudioContext({ latencyHint: 'interactive' }));
  audio.setVolume(save.data.volume);
  const touchView = createTouchView(ui);
  const hud = createHud(ui, { i18n });
  // WebGL 中斷期間不能進入戰鬥，否則遊戲會在沒有畫面時進行
  let lost = false;
  const send = (action) => {
    if (!lost || !STARTS.has(action)) flow.send(action);
  };
  // 先換畫面再播放：進入暫停會停掉所有聲音，按鈕的音效要留著
  const press = (action) => {
    send(action);
    audio.play('button');
  };
  const fullscreen = createFullscreen();
  let picture = '';
  const screens = createScreens(ui, { i18n, save, send: press, onSetting: applySetting, fullscreen, thumbnail: () => picture });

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

  const preview = createPreview(stage.renderer);
  const orbit = createOrbitInput(canvas, preview);
  const marker = createMarker();
  const effects = createEffects(stage);
  const smoke = createSmoke(stage.scene);
  const hitStop = createHitStop();
  stage.scene.add(createField().group, marker.group);
  // 光劍用代表色，球棒是偏白的風切
  const trails = { saber: createTrail(stage.scene, COLORS.ayumu), bat: createTrail(stage.scene, '#f7b7c6', { strength: 0.85 }) };
  let ghosts = null;
  let zombies = null;
  let hero = null;
  let game = null;
  let titleTime = 0;
  let inLevel = false;
  let weapon = save.data.weapon; // 這一關使用的武器。選單上正在看的是 save.data.weapon

  const input = createInput({ canvas, getView: stage.view, getPlayer: () => game.player });
  input.enabled = false;

  function applySetting(key, value) {
    if (key === 'fullscreen') {
      audio.play('button');
      fullscreen.set(value === 'on');
      return;
    }
    save.update({ [key]: value });
    if (key === 'language') i18n.set(value);
    if (key === 'volume') audio.setVolume(value);
    else audio.play('button');
    if (key === 'weapon') preview.show(value, COLORS.ayumu);
    if (key === 'shake') stage.shake.scale = SHAKES[value];
    if (key === 'resolution') stage.setResolution(RESOLUTIONS[value]);
    if (key === 'shadow') {
      stage.setShadow(value === 'on');
      zombies.warm(() => stage.render()); // 現在就重新編譯，回到戰鬥時才不會卡一下
    }
  }

  // ---- 關卡 ----

  // 規則發生的事 → 畫面。hero 更新之後才呼叫，槍口的位置才是這一格的
  const show = {
    shot({ hand }) {
      const { feel } = WEAPONS[weapon];
      hitStop.renew(feel.stop);
      stage.shake.kick(feel.shake);
      if (weapon === 'shotgun') pumpIn = PUMP.from; // 彈殼等到拉滑套時才彈出
      else effects.shell(hero.muzzle(hand), game.player.aim, feel.shell);
    },
    blast({ heading }) {
      const muzzle = hero.muzzle('R');
      effects.blast({ x: game.player.x, y: muzzle.y, z: game.player.z }, heading);
      smoke.cough(muzzle, heading);
    },
    swing({ step }) {
      hitStop.renew(FEEL.meleeStop[step - 1]);
      trails[weapon].begin();
    },
    hit({ x, z, step }) {
      const at = { x, y: WEAPON.muzzleHeight, z };
      effects.spark(at, step === 3 ? 1.5 : 1);
      hitStop.hit(step ? FEEL.meleeStop[step - 1] : WEAPONS[weapon].feel.stop);
      if (!step) return;
      stage.shake.kick(FEEL.shakeMelee[weapon][step - 1]);
      if (weapon === 'saber') effects.slash(at, step === 3 ? 1.5 : 1);
      else effects.ring(at, step === 3 ? '#ffffff' : '#ffd9e2', step === 3 ? 1.7 : 1);
    },
    appear: ({ x, z }) => smoke.hint({ x, y: 0.1, z }),
    poof: ({ x, z }) => smoke.puff({ x, y: 0.25, z }, 1.25),
    wall: ({ x, z }) => effects.spark({ x, y: WEAPON.muzzleHeight, z }, 0.5),
    hurt() {
      hero.hurt();
      stage.shake.kick(FEEL.shakeHurt);
    },
    clear: () => save.update({ cleared: [...new Set([...save.data.cleared, LEVEL])] }), // 馬上存，不等畫面跳出
    clearShown: () => flow.send('clearShown'),
    downShown: () => flow.send('downShown'),
  };

  function clearEffects() {
    pumpIn = Infinity;
    sinceWisp = 0;
    effects.reset();
    hitStop.reset();
    ghosts.reset();
    zombies.reset();
    smoke.reset();
    for (const trail of Object.values(trails)) trail.reset();
  }

  function startLevel() {
    game = createGame({ weapon });
    clearEffects();
    hero.equip(weapon);
    hero.reset();
    stage.look();
    stage.snap(game.player);
    inLevel = true;
  }

  function showTitle() {
    inLevel = false;
    hero.equip('pistol'); // 標題的姿勢是為雙槍設計的
    hero.reset();
    clearEffects();
    marker.group.visible = false;
    stage.look(TITLE.view);
    stage.snap(TITLE.hero);
  }

  const SOUND = new Set(['hurt', 'down', 'clear', 'overheat', 'poof']);
  const SHOT = { pistol: ['shot', 'shell'], shotgun: ['shotgunShot'], smg: ['smgShot', 'shell'], rifle: ['rifleShot', 'shell'] };
  const soundsOf = ({ type, step }) => {
    if (type === 'shot') return SHOT[weapon];
    if (type === 'swing') return step === 3 ? [`${weapon}Swing`, 'finisher'] : [`${weapon}Swing`];
    if (type === 'hit') return [step ? `${weapon}Hit` : 'zombieHit'];
    if (type === 'die') return ['zombieDie'];
    if (type === 'windup') return ['claw'];
    return SOUND.has(type) ? [type] : [];
  };

  // 第三擊旋身時每隔一段時間留下一個殘影
  const GHOST_EVERY = 0.05;
  let sinceGhost = 0;
  function strike(dt) {
    if (!hero.cutting) return;
    trails[weapon].sample(hero.blade());
    sinceGhost += dt;
    if (weapon !== 'saber' || game.player.swing?.step !== 3 || game.player.swing.time > 0.26 || sinceGhost < GHOST_EVERY) return;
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
      audio.play('shell');
      effects.shell(hero.muzzle('R'), game.player.aim, WEAPONS.shotgun.feel.shell);
    }
    sinceWisp += dt;
    if (!game.status.overheated || sinceWisp < WISP_EVERY) return;
    sinceWisp = 0;
    smoke.wisp(hero.muzzle('R'));
  }

  // 推進一格：規則、角色、特效都在同一格更新，按下去的下一個畫面就看得到結果
  function step(dt, sample) {
    const events = game.step(dt, sample);
    for (const { type, hand } of events) if (type === 'shot') hero.kick(hand);
    // 同一格打中很多個時，同樣的聲音只播一次
    for (const name of new Set(events.flatMap(soundsOf))) audio.play(name);
    hero.update(game.player, dt, hitStop.lag);
    for (const { type, enemy, heading } of events) if (type === 'hit') zombies.hit(enemy, heading);
    zombies.sync(game.zombies, dt, hitStop.lag);
    for (const event of events) show[event.type]?.(event);
    effects.sync(game.bullets, hero.muzzle, WEAPONS[weapon].feel?.tracer);
    strike(dt);
    handle(dt);
    const paced = hitStop.update(dt);
    trails[weapon]?.update(paced);
    ghosts.update(paced);
    effects.update(paced, dt);
    smoke.update(paced);
    marker.update(game.player, game.status);
    hud.update(game);
    stage.follow(game.player, dt);
  }

  let last = null;
  function frame(now) {
    const dt = last === null ? 0 : Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    if (flow.screen === 'weapons') {
      preview.update(dt);
      preview.render();
      return;
    }
    if (flow.screen === 'playing') step(dt, input.sample());
    else if (!inLevel) hero.update({ ...TITLE.hero, stateTime: (titleTime += dt) }, dt);
    touchView.update(input.sticks);
    stage.render(flow.screen === 'playing' ? dt : 0);
  }

  // ---- 流程 ----

  async function load() {
    try {
      const [mesh, ...models] = await loadCharacters([__MODELS__.ayumu, ...__MODELS__.zombies], screens.progress);
      mesh.group.children[0].castShadow = true;
      hero = createHero(mesh);
      stage.scene.add(hero.group);
      ghosts = createGhosts(stage.scene, mesh, COLORS.ayumu, stage.camera.getWorldDirection(new Vector3()));
      zombies = createZombieViews(stage.scene, models);
      startLevel();
      zombies.warm(() => stage.render());
      // 選關畫面的縮圖：殭屍正在靠近
      for (let i = 0; i < 100; i++) step(1 / 30, { move: { x: 0, z: 0 }, aim: Math.PI / 4, presses: 0, held: false, auto: false });
      picture = stage.snapshot(480, 270);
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
  const portrait = matchMedia('(orientation: portrait) and (pointer: coarse)');
  const pause = () => flow.send('pause');

  flow.onChange(({ screen, action, payload }) => {
    if (action === 'retryLoad') load();
    if (action === 'depart') weapon = save.data.weapon;
    if (action === 'depart' || action === 'restart') startLevel();
    if (screen === 'weapons') preview.show(save.data.weapon, COLORS.ayumu);
    orbit.enabled = screen === 'weapons';
    if (action === 'keepPlaying') game.resume();
    if (action === 'loaded' || (inLevel && screen === 'levels')) showTitle();
    if (screen === 'paused') {
      game.holdFire();
      audio.stop();
    }
    input.enabled = screen === 'playing';
    document.documentElement.dataset.screen = screen;
    hud.setVisible(inLevel && screen !== 'weapons', screen === 'playing');
    if (game) hud.update(game);
    showMode();
    screens.show(screen, payload);
    if (screen === 'playing' && portrait.matches) pause();
  });
  input.onMode(showMode);
  input.onPause(pause);
  hud.onPause(() => press('pause'));
  hud.onHurt(() => game.hurt());
  hud.onKnockOut(() => game.knockOut());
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
  portrait.addEventListener('change', () => portrait.matches && pause());
  addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || event.repeat) return;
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
    flow, i18n, save, stage, input, effects, smoke, audio, step, preview,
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
