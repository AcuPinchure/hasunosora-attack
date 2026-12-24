// 載入素材、主迴圈，並把規則、畫面與輸入接起來。
import { createHero } from './anim/hero.js';
import { decodeChar } from './char-format.js';
import { ARENA } from './config.js';
import { createInput } from './input/input.js';
import { createCharacterMesh } from './render/character.js';
import { createField } from './render/field.js';
import { createStage } from './render/stage.js';
import { createArena } from './sim/arena.js';
import { createPlayer, movePlayer, splitFrame } from './sim/player.js';

export async function createApp({ canvas }) {
  const stage = createStage(canvas);
  const response = await fetch(__MODEL__);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const mesh = await createCharacterMesh(decodeChar(await response.arrayBuffer()));
  mesh.group.children[0].castShadow = true;
  const hero = createHero(mesh);
  stage.scene.add(createField().group, hero.group);

  const arena = createArena({ size: ARENA.size, blocks: [] });
  const player = createPlayer(ARENA.spawn);
  const input = createInput({ canvas, getView: stage.view, getPlayer: () => player });
  stage.snap(player);

  let last = null;
  // 取輸入、推進規則、繪製都在同一格完成，按下去的下一個畫面就看得到結果
  stage.renderer.setAnimationLoop((now) => {
    const dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    const { move, aim } = input.sample();
    if (aim !== null) player.aim = aim;
    const steps = splitFrame(dt);
    for (const step of steps) movePlayer(player, move, step, arena);
    const total = steps.reduce((sum, step) => sum + step, 0);
    hero.update(player, total);
    stage.follow(player, total);
    stage.render();
  });

  return { stage, hero, input, game: { player } };
}
