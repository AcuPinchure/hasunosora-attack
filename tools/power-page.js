// 大招總表的頁面，只由 tools/sheet.mjs 開啟，不會部署。用真正的規則與畫面，由左到右是發動後的秒數。
import { createHero } from '../src/anim/hero.js';
import { decodeChar } from '../src/char-format.js';
import { CHARGE, COLORS, MAX_STEP, POWERS } from '../src/config.js';
import { createCharacterMesh } from '../src/render/character.js';
import { createField } from '../src/render/field.js';
import { createPowerEffects } from '../src/render/powers/index.js';
import { createStage } from '../src/render/stage.js';
import { createZombieViews } from '../src/render/zombie-view.js';
import { createGame } from '../src/sim/game.js';

const STILL = { move: { x: 0, z: 0 }, aim: null, presses: 0, held: false, auto: false };

window.drawPowers = async (heroes, zombies, { times, width = 480, height = 300, aimDeg = 95, crowd = 16, view, move } = {}) => {
  const load = async (url) => createCharacterMesh(decodeChar(await (await fetch(url)).arrayBuffer()));
  const canvas = Object.assign(document.createElement('canvas'), { style: `width:${width}px;height:${height}px;display:block` });
  document.body.append(canvas);
  const stage = createStage(canvas);
  stage.scene.add(createField().group);
  if (view) stage.look(view);
  const views = createZombieViews(stage.scene, await Promise.all(zombies.map(load)));
  const columns = times?.length ?? 6;
  const sheet = Object.assign(document.createElement('canvas'), { width: width * columns, height: height * heroes.length });
  const paper = sheet.getContext('2d');
  const notes = [];
  for (const [row, { id, url }] of heroes.entries()) {
    const spec = POWERS[id];
    const main = spec.to ?? spec.from ?? spec.leap[1];
    const end = spec.seconds ? spec.from + spec.seconds : main;
    const when = times ?? (spec.seconds ? [spec.from * 0.7, spec.from + 0.12, spec.from + 0.6, (spec.from + end) / 2, end + 0.06, end + 0.4] : [(spec.from ?? spec.leap[0]) * 0.7, ((spec.from ?? spec.leap[0]) + main) / 2, main + 0.03, main + 0.12, main + 0.3, main + 0.7]);
    const mesh = await load(url);
    mesh.group.children[0].castShadow = true;
    const hero = createHero(mesh, { color: COLORS[id] });
    stage.scene.add(hero.group);
    const effects = createPowerEffects({ scene: stage.scene, camera: stage.camera, id, color: COLORS[id] });
    effects.warm(() => stage.render());
    views.reset();
    const spots = Array.from({ length: crowd }, (_, i) => ({ x: Math.sin(i * 2.4) * (1.6 + i * 0.27), z: Math.cos(i * 2.4) * (1.6 + i * 0.27) }));
    let first = true;
    const wave = { restart() {}, step: () => (first ? ((first = false), spots) : []) };
    const game = createGame({ character: id, wave, random: Math.random });
    const now = () => ({ view: game.power, hero, player: game.player, zombies: game.zombies });
    const step = (input) => {
      const events = game.step(MAX_STEP, input);
      hero.update(game.player, MAX_STEP);
      for (const { type, enemy, heading } of events) if (type === 'hit') views.hit(enemy, heading);
      views.sync(game.zombies, MAX_STEP, 0);
      for (const event of events) effects.on(event, now());
      effects.update(MAX_STEP, now());
      stage.follow(game.player, MAX_STEP);
    };
    for (let i = 0; i < 50; i++) step({ ...STILL, aim: (aimDeg * Math.PI) / 180 });
    stage.snap(game.player);
    game.charge = CHARGE.full;
    step({ ...STILL, aim: (aimDeg * Math.PI) / 180, power: true });
    let t = MAX_STEP;
    let calls = 0;
    for (const [column, at] of when.entries()) {
      for (; t < at; t += MAX_STEP) step({ ...STILL, move: move ?? STILL.move });
      stage.renderer.info.autoReset = true;
      stage.render();
      calls = Math.max(calls, stage.renderer.info.render.calls);
      paper.drawImage(canvas, column * width, row * height, width, height);
      paper.font = '600 14px sans-serif';
      paper.fillStyle = '#1b2a55';
      paper.fillText(`${id} ${at.toFixed(2)}s`, column * width + 8, row * height + 18);
    }
    notes.push(`${id}: ${calls} draws`);
    effects.dispose();
    mesh.dispose();
  }
  return { url: sheet.toDataURL('image/jpeg', 0.9), notes };
};
