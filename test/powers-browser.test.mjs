// 12 位角色各自走完一次大招。需要 Chrome 與已轉好的角色檔。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_IDS } from '../src/config.js';
import { STRINGS } from '../src/ui/strings.js';
import { play, skip } from './open-game.mjs';

// 集滿並發動，跳過動畫，再推進規則直到大招結束。回傳看到的狀況
const unleash = (page) =>
  page.evaluate(() => {
    const app = window.__app;
    const { game, step, stage } = app;
    stage.renderer.setAnimationLoop(null);
    const still = { move: { x: 0, z: 0 }, aim: 0.6, presses: 0, auto: false };
    const calls = () => {
      stage.render();
      return stage.renderer.info.render.calls;
    };
    const seen = { alive: false, most: 0, released: 0, bad: 0 };
    game.zombies.forEach((zombie, i) => Object.assign(zombie, { x: Math.sin(i * 0.5) * (1.4 + (i % 4)), z: Math.cos(i * 0.5) * (1.4 + (i % 4)), state: 'walk' }));
    for (let i = 0; i < 40; i++) step(1 / 60, still);
    game.charge = 1000;
    const { on } = app.power;
    app.power.on = (event, now) => {
      if (event.type === 'release') seen.released++;
      on(event, now);
    };
    step(1 / 60, { ...still, power: true });
    seen.cutin = app.cutin.active;
    app.cutin.stop();
    for (let i = 0; i < 60 * 12 && (game.power || i < 60 * 2.5 || app.power.alive()); i++) {
      game.player.hp = 100;
      step(1 / 60, still);
      seen.alive ||= app.power.alive();
      if (i % 10 === 0) {
        const all = calls();
        const { visible } = stage.scene.getObjectByName('power');
        stage.scene.getObjectByName('power').visible = false;
        seen.most = Math.max(seen.most, all - calls());
        stage.scene.getObjectByName('power').visible = visible;
      }
      if (![game.player.x, game.player.z, ...game.zombies.flatMap(({ x, z }) => [x, z])].every(Number.isFinite)) seen.bad++;
    }
    return { ...seen, over: game.power === null, left: app.power.alive(), cast: game.player.cast, impact: document.documentElement.classList.contains('impact') };
  });

describe('12 位角色', { concurrency: 3 }, () => {
  for (const id of CHARACTER_IDS)
    test(`${id}：選角、出擊、發動大招到結束，沒有錯誤與殘留`, { skip }, async (t) => {
      const { page, errors } = await play(t, { character: id });
      assert.equal(await page.evaluate(() => window.__app.character), id);
      const names = Object.values(STRINGS).map((strings) => strings[`name.${id}`]);
      assert.ok(names.includes(await page.$eval('.hud .name', (name) => name.textContent)));
      const { most, ...seen } = await unleash(page);
      assert.deepEqual(seen, { alive: true, released: 1, bad: 0, cutin: true, over: true, left: id === 'kanata', cast: null, impact: false });
      assert.ok(most > 0 && most <= 40, `大招多畫了 ${most} 次`);
      assert.deepEqual(errors, []);
    });
});

// 畫面更新得慢時，一格裡會連續發生好幾件事：大招結束、換回武器、又出手
describe('大招期間一直攻擊，直到換回原本的武器，遊戲不會停住', { concurrency: 3 }, () => {
  for (const [id, weapon] of [...CHARACTER_IDS.map((id) => [id, 'pistol']), ['rina', 'saber'], ['rina', 'bat'], ['mia', 'saber']])
    test(`${id} ${weapon}`, { skip }, async (t) => {
      const { page, errors } = await play(t, { character: id, weapon });
      const held = await page.evaluate(() => {
        const { stage, step, game } = window.__app;
        stage.renderer.setAnimationLoop(null);
        const input = { move: { x: 0, z: 0 }, aim: 0, presses: 0, auto: false };
        return [60, 47, 20].map((rate) => {
          game.charge = 1000;
          step(1 / rate, { ...input, power: true });
          for (let time = 0; time < 1 || (game.power && time < 15); time += 1 / rate) {
            game.player.hp = 100;
            step(1 / rate, { ...input, auto: true });
          }
          for (let i = 0; i < 20; i++) step(1 / rate, { ...input, auto: true });
          return game.power === null && game.held;
        });
      });
      assert.deepEqual(held, [weapon, weapon, weapon]);
      assert.deepEqual(errors, []);
    });
});

test('璃奈：一發動就穿著機器人裝，結束時脫下；中途重新開始也會脫下', { skip }, async (t) => {
  const { page, errors } = await play(t, { character: 'rina' });
  const seen = await page.evaluate(() => {
    const { stage, step, game, cutin, power } = window.__app;
    stage.renderer.setAnimationLoop(null);
    const still = { move: { x: 1, z: 0 }, aim: 0, presses: 0, auto: true };
    const worn = () => {
      let on = false;
      stage.scene.traverse((node) => (on ||= node.name === '璃奈板的臉' && node.visible)); // 只看裝甲本身：被打中時整個角色會閃爍
      return on;
    };
    const start = () => {
      game.charge = 1000;
      step(1 / 60, { ...still, power: true });
      cutin.stop();
      step(1 / 60, still);
      return worn();
    };
    const seen = [worn(), start()];
    for (let i = 0; i < 60 * 10 && game.power; i++) {
      game.player.hp = 100;
      if (i === 120) seen.push(worn());
      step(1 / 60, still);
    }
    seen.push(worn(), start());
    power.reset();
    return [...seen, worn()];
  });
  assert.deepEqual(seen, [false, true, true, false, true, false]);
  assert.deepEqual(errors, []);
});
