// 載入素材、主迴圈，並把流程、規則、畫面與輸入接起來。
import { createHero } from './anim/hero.js';
import { createAudio } from './audio.js';
import { decodeChar } from './char-format.js';
import { ARENA, FEEL, MAX_FRAME } from './config.js';
import { createFlow, escapeAction } from './flow.js';
import { createInput } from './input/input.js';
import { createCharacterMesh } from './render/character.js';
import { createEffects, createHitStop } from './render/effects.js';
import { createField } from './render/field.js';
import { createMarker } from './render/marker.js';
import { createStage } from './render/stage.js';
import { createTargetView } from './render/target.js';
import { SHAKES, createSave } from './save.js';
import { createGame } from './sim/game.js';
import { createHud } from './ui/hud.js';
import { createI18n, pickLanguage } from './ui/i18n.js';
import { createScreens } from './ui/screens.js';
import { createTouchView } from './ui/touch-view.js';

const LEVEL = 'test';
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

// 下載模型並回報百分比
async function download({ url, size }, report) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(size);
  let received = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.set(value, received);
    received += value.length;
    report(Math.floor((received / size) * 100));
  }
  if (received !== size) throw new Error('檔案不完整');
  return bytes.buffer;
}

export function createApp({ canvas, ui }) {
  const save = createSave(openStorage());
  const i18n = createI18n(save.data.language ?? pickLanguage(navigator.languages));
  const flow = createFlow();
  const audio = createAudio(() => new AudioContext({ latencyHint: 'interactive' }));
  audio.setVolume(save.data.volume);
  const touchView = createTouchView(ui);
  const hud = createHud(ui, { i18n });
  const press = (action) => {
    audio.play('button');
    flow.send(action);
  };
  let picture = '';
  const screens = createScreens(ui, { i18n, save, send: press, onSetting: applySetting, thumbnail: () => picture });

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

  const targets = createGame().targets.map(createTargetView);
  const marker = createMarker();
  const effects = createEffects(stage);
  const hitStop = createHitStop();
  stage.scene.add(createField().group, marker.group, ...targets.map(({ group }) => group));
  let hero = null;
  let game = null;
  let titleTime = 0;
  let inLevel = false;

  const input = createInput({ canvas, getView: stage.view, getPlayer: () => game.player });
  input.enabled = false;

  function applySetting(key, value) {
    save.update({ [key]: value });
    if (key === 'language') i18n.set(value);
    if (key === 'volume') audio.setVolume(value);
    else audio.play('button');
    if (key === 'shake') stage.shake.scale = SHAKES[value];
  }

  // ---- 關卡 ----

  // 規則發生的事 → 畫面。hero 更新之後才呼叫，槍口的位置才是這一格的
  const show = {
    shot({ hand }) {
      effects.shell(hero.muzzle(hand), game.player.aim);
      stage.shake.kick(FEEL.shakeShot);
    },
    hit({ target, x, z, heading }) {
      targets[target].hit(heading);
      effects.spark({ x, y: hero.muzzle('L').y, z }, 1);
      hitStop.hit();
    },
    wall: ({ x, z }) => effects.spark({ x, y: hero.muzzle('L').y, z }, 0.5),
    hurt() {
      hero.hurt();
      stage.shake.kick(FEEL.shakeHurt);
    },
    clear: () => save.update({ cleared: [...new Set([...save.data.cleared, LEVEL])] }), // 馬上存，不等畫面跳出
    clearShown: () => flow.send('clearShown'),
    downShown: () => flow.send('downShown'),
  };

  function startLevel() {
    game = createGame();
    game.targets.forEach((target, i) => targets[i].bind(target));
    effects.reset();
    hero.reset();
    stage.look();
    stage.snap(game.player);
    inLevel = true;
  }

  function showTitle() {
    inLevel = false;
    hero.reset();
    effects.reset();
    marker.group.visible = false;
    stage.look(TITLE.view);
    stage.snap(TITLE.hero);
  }

  const SOUND = new Set(['shot', 'hit', 'targetDown', 'hurt', 'down', 'clear']);

  // 推進一格：規則、角色、特效都在同一格更新，按下去的下一個畫面就看得到結果
  function step(dt, sample) {
    const events = game.step(dt, sample);
    for (const { type, hand } of events) if (type === 'shot') hero.kick(hand);
    for (const { type } of events) if (SOUND.has(type)) audio.play(type);
    if (events.some(({ type }) => type === 'shot')) audio.play('shell');
    hero.update(game.player, dt);
    for (const event of events) show[event.type]?.(event);
    effects.sync(game.bullets, hero.muzzle);
    const paced = hitStop.take(dt);
    for (const target of targets) target.update(paced);
    effects.update(paced);
    marker.update(game.player);
    hud.update(game);
    stage.follow(game.player, dt);
  }

  let last = null;
  function frame(now) {
    const dt = last === null ? 0 : Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    if (flow.screen === 'playing') step(dt, input.sample());
    else if (!inLevel) hero.update({ ...TITLE.hero, stateTime: (titleTime += dt) }, dt);
    touchView.update(input.sticks);
    stage.render(flow.screen === 'playing' ? dt : 0);
  }

  // ---- 流程 ----

  async function load() {
    try {
      const mesh = await createCharacterMesh(decodeChar(await download(__MODEL__, screens.progress)));
      mesh.group.children[0].castShadow = true;
      hero = createHero(mesh);
      stage.scene.add(hero.group);
      startLevel();
      step(0.6, { move: { x: 0, z: 0 }, aim: Math.PI / 4, presses: 0, auto: false });
      picture = stage.snapshot(480, 270);
      flow.send('loaded');
      stage.renderer.setAnimationLoop(frame);
    } catch (error) {
      console.warn(error);
      flow.send('failed');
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
    if (action === 'play' || action === 'restart') startLevel();
    if (action === 'keepPlaying') game.resume();
    if (action === 'loaded' || (inLevel && screen === 'levels')) showTitle();
    if (screen === 'paused') {
      game.holdFire();
      audio.suspend();
    } else audio.resume();
    input.enabled = screen === 'playing';
    document.documentElement.dataset.screen = screen;
    hud.setVisible(inLevel, screen === 'playing');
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
  canvas.addEventListener('webglcontextlost', pause); // 恢復由 three.js 處理
  portrait.addEventListener('change', () => portrait.matches && pause());
  addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || event.repeat) return;
    const action = escapeAction(flow.screen);
    if (action) flow.send(action);
  });
  // 啟用聲音必須在玩家的操作當下。系統中斷（來電等）之後也由下一次操作恢復
  for (const type of ['pointerdown', 'pointerup', 'keydown'])
    addEventListener(type, () => {
      audio.unlock();
      if (flow.screen !== 'paused') audio.resume();
    }, { capture: true });
  showMode();
  load();

  return {
    flow, i18n, save, stage, input, effects, audio, step,
    get hero() {
      return hero;
    },
    get game() {
      return game;
    },
  };
}
