// 載入素材、主迴圈，並把規則、畫面與輸入接起來。
import { createHero } from './anim/hero.js';
import { decodeChar } from './char-format.js';
import { FEEL, MAX_FRAME } from './config.js';
import { createInput } from './input/input.js';
import { createCharacterMesh } from './render/character.js';
import { createEffects, createHitStop } from './render/effects.js';
import { createField } from './render/field.js';
import { createMarker } from './render/marker.js';
import { createStage } from './render/stage.js';
import { createTargetView } from './render/target.js';
import { createGame } from './sim/game.js';
import { createTouchView } from './ui/touch-view.js';

export async function createApp({ canvas, ui }) {
  const stage = createStage(canvas);
  const response = await fetch(__MODEL__);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const mesh = await createCharacterMesh(decodeChar(await response.arrayBuffer()));
  mesh.group.children[0].castShadow = true;
  const hero = createHero(mesh);

  const game = createGame();
  const { player } = game;
  const targets = game.targets.map(createTargetView);
  const marker = createMarker();
  const effects = createEffects(stage);
  const hitStop = createHitStop();
  stage.scene.add(createField().group, hero.group, marker.group, ...targets.map(({ group }) => group));

  // 規則發生的事 → 畫面。hero 更新之後才呼叫，槍口的位置才是這一格的
  const show = {
    shot({ hand }) {
      effects.shell(hero.muzzle(hand), player.aim);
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
  };

  const input = createInput({ canvas, getView: stage.view, getPlayer: () => player });
  const touchView = createTouchView(ui);
  const showMode = (mode) => {
    document.documentElement.dataset.mode = mode;
    touchView.setVisible(mode === 'touch');
  };
  input.onMode(showMode);
  showMode(input.mode);
  stage.snap(player);

  let last = null;
  // 取輸入、推進規則、繪製都在同一格完成，按下去的下一個畫面就看得到結果
  stage.renderer.setAnimationLoop((now) => {
    const dt = last === null ? 0 : Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    const events = game.step(dt, input.sample());
    for (const { type, hand } of events) if (type === 'shot') hero.kick(hand);
    hero.update(player, dt);
    for (const event of events) show[event.type]?.(event);
    effects.sync(game.bullets, hero.muzzle);
    const paced = hitStop.take(dt);
    for (const target of targets) target.update(paced);
    effects.update(paced);
    marker.update(player);
    touchView.update(input.sticks);
    stage.follow(player, dt);
    stage.render(dt);
  });

  return { stage, hero, input, game, effects };
}
