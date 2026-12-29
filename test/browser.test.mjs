// 以正式打包的頁面測試鍵盤與滑鼠操作。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, countShots, open, pause, play, playerOf, skip, title } from './open-game.mjs';

test('頁面能開啟且沒有錯誤，也沒有對外請求', { skip }, async (t) => {
  const { errors, requests, origin } = await open(t);
  await new Promise((done) => setTimeout(done, 500));
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('data:')), []);
});

test('按住 D 時角色往畫面右方跑，速度是每秒 3 單位', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await page.keyboard.down('KeyD');
  await pause(300);
  const [from, start] = await page.evaluate(() => [{ ...window.__app.game.player }, performance.now()]);
  await pause(800);
  const [to, end] = await page.evaluate(() => [{ ...window.__app.game.player }, performance.now()]);
  const speed = Math.hypot(to.x - from.x, to.z - from.z) / ((end - start) / 1000);
  assert.ok(Math.abs(speed - 3) < 0.25, `${speed}`);
  assert.ok(to.x > from.x && to.z < from.z);
  assert.deepEqual(errors, []);
});

test('按住 W 時切換視窗再繼續，角色會停下', { skip }, async (t) => {
  const { page } = await play(t);
  await page.keyboard.down('KeyW');
  await pause(200);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.evaluate(() => window.__app.flow.send('resume'));
  await pause(300);
  const { vx, vz } = await playerOf(page);
  assert.equal(Math.hypot(vx, vz), 0);
});

test('打開頁面後的第一次點擊，播的就是音效檔', { skip }, async (t) => {
  const { page, errors } = await title(t);
  await page.evaluate(() => {
    window.__heard = [];
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop) window.__heard.push(this.buffer.duration); // 不算背景音樂
      return start.apply(this, args);
    };
  });
  await click(page, 'start');
  await page.waitForFunction(() => window.__heard.length > 0);
  const { heard, file } = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(({ name }) => name.includes('main_menu_select')).name;
    const bytes = await (await fetch(url)).arrayBuffer();
    return { heard: window.__heard, file: (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes)).duration };
  });
  assert.equal(heard.length, 1);
  assert.ok(Math.abs(heard[0] - file) < 0.01, `${heard[0]} ${file}`);
  assert.deepEqual(errors, []);
});

test('第一次點擊後聲音啟用；暫停與繼續的按鈕都有完整的音效；切到背景才停止', { skip }, async (t) => {
  const { page, errors } = await title(t);
  const state = () => page.evaluate(() => window.__app.audio.state);
  assert.notEqual(await state(), 'running');
  await click(page, 'start');
  await page.waitForFunction(() => window.__app.audio.state === 'running');
  await click(page, 'play');
  await click(page, 'choose');
  await click(page, 'depart');
  await pause(1300); // 等前一個按鈕的聲音播完
  await page.evaluate(() => {
    window.__ended = 0;
    window.__stopped = 0;
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      this.addEventListener('ended', () => window.__ended++);
      return start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      window.__stopped++;
      return stop.apply(this, args);
    };
  });
  await click(page, 'pause');
  await pause(1300);
  assert.deepEqual(await page.evaluate(() => [window.__ended, window.__stopped]), [1, 0]);
  await click(page, 'resume');
  await pause(1300);
  assert.deepEqual(await page.evaluate(() => [window.__ended, window.__stopped]), [2, 0]);
  const hide = (hidden) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  await page.waitForFunction(() => window.__app.audio.state === 'suspended');
  await hide(false);
  await page.waitForFunction(() => window.__app.audio.state === 'running');
  assert.deepEqual(errors, []);
});

test('瀏覽器不支援 canvas 濾鏡時（Safari），地板的窗光邊緣仍是柔和的', { skip }, async (t) => {
  const { page } = await title(t, {
    prepare: (page) => page.evaluateOnNewDocument(() => Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', { get: () => 'none', set() {} })),
  });
  const steepest = await page.evaluate(() => {
    let most = -1;
    window.__app.stage.scene.traverse(({ material }) => {
      if (!material?.transparent || !material.map) return;
      const { image } = material.map;
      const { data } = image.getContext('2d').getImageData(0, 256, image.width, 1);
      for (let x = 60; x < image.width - 1; x++) most = Math.max(most, Math.abs(data[x * 4 + 3] - data[x * 4 + 7]));
    });
    return most;
  });
  assert.ok(steepest > 0 && steepest <= 14, `相鄰兩點的透明度差 ${steepest}`);
});

test('戰鬥中的繪製次數不超過 130，重新開始後不增加', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await page.mouse.move(900, 300);
  await page.keyboard.down('KeyA');
  let most = 0;
  for (let i = 0; i < 12; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await pause(60);
    most = Math.max(most, await page.evaluate(() => window.__app.stage.renderer.info.render.calls));
  }
  assert.ok(most > 5 && most <= 130, `${most}`);
  const memory = () => page.evaluate(() => { const { geometries, textures } = window.__app.stage.renderer.info.memory; return [geometries, textures]; });
  const before = await memory();
  for (let i = 0; i < 3; i++) await page.evaluate(() => ['pause', 'restart'].forEach((action) => window.__app.flow.send(action)));
  await pause(200);
  const after = await memory();
  assert.equal(after[0], before[0]);
  assert.ok(after[1] <= before[1] + 14, `${before} → ${after}`); // 同一位同時出現多隻時才多一份骨架
  assert.deepEqual(errors, []);
});

test('衝鋒槍按住連射；暫停或在視窗外放開後不會自己再射', { skip }, async (t) => {
  const { page } = await play(t, { weapon: 'smg' });
  await countShots(page);
  const shots = () => page.evaluate(() => window.__shots);
  await page.mouse.move(900, 300);
  await page.mouse.down();
  await pause(1000);
  const fired = await shots();
  assert.ok(fired >= 8 && fired <= 13, `${fired}`);
  await page.evaluate(() => ['pause', 'resume'].forEach((action) => __app.flow.send(action)));
  const before = await shots();
  await pause(300);
  assert.equal(await shots(), before);
  await page.mouse.up();
  // 放開的通知遺失（在視窗外放開）：滑鼠回來移動時就停止
  await page.mouse.down();
  await pause(200);
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', buttons: 0, button: -1, clientX: 800, clientY: 300 })));
  const after = await shots();
  assert.ok(after > before);
  await pause(300);
  assert.equal(await shots(), after);
});

test('按住滑鼠或空白鍵，步槍也會一直連發，和觸控一樣；放開就停', { skip }, async (t) => {
  const { page } = await play(t, { weapon: 'rifle' });
  await countShots(page);
  const shots = () => page.evaluate(() => window.__shots);
  await page.mouse.move(900, 300);
  for (const [down, up] of [[() => page.mouse.down(), () => page.mouse.up()], [() => page.keyboard.down('Space'), () => page.keyboard.up('Space')]]) {
    const before = await shots();
    await down();
    await pause(1600);
    await up();
    await pause(400); // 已經開始的三連發會打完
    const after = await shots();
    assert.ok(after - before >= 6, `${after - before}`);
    await pause(500);
    assert.equal(await shots(), after);
  }
});

test('光劍三擊：畫面上有刀光與殘影；途中重新開始並換成雙槍，不留下任何東西', { skip }, async (t) => {
  const { page, errors } = await play(t, { weapon: 'saber' });
  await page.mouse.move(900, 300);
  const seen = { trail: 0, ghosts: 0 };
  for (let i = 0; i < 50 && !seen.ghosts; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await pause(30);
    const now = await page.evaluate(() => ({ trail: __app.trail.edge().length, ghosts: __app.ghosts.alive() }));
    for (const key of Object.keys(seen)) seen[key] = Math.max(seen[key], now[key]);
  }
  assert.ok(seen.trail > 5 && seen.ghosts > 0, JSON.stringify(seen));
  const left = await page.evaluate(() => {
    const { flow, save, trail } = __app; // 光劍的刀光
    ['pause', 'changeWeapon'].forEach((action) => flow.send(action));
    save.update({ weapon: 'pistol' });
    flow.send('depart');
    return { trail: trail.edge().length, ghosts: __app.ghosts.alive(), guns: Object.keys(__app.hero.guns).sort(), swing: __app.game.player.swing };
  });
  assert.deepEqual(left, { trail: 0, ghosts: 0, guns: ['L', 'R'], swing: null });
  assert.deepEqual(errors, []);
});

test('按著右鍵時，左鍵每一下都打出一發', { skip }, async (t) => {
  const { page } = await play(t);
  await countShots(page);
  await page.mouse.move(900, 300);
  await page.mouse.down({ button: 'right' });
  for (let i = 0; i < 4; i++) {
    await page.mouse.down();
    await pause(40);
    await page.mouse.up();
    await pause(140);
  }
  await pause(400); // 手槍每秒最多 4 發，最後一發會晚一點才射出
  assert.equal(await page.evaluate(() => window.__shots), 4);
});

test('殭屍倒地途中重新開始：沒有殘留的煙與殭屍', { skip }, async (t) => {
  const { page, errors } = await play(t, { weapon: 'saber' });
  const left = await page.evaluate(() => {
    const { flow, step } = window.__app;
    const still = { move: { x: 0, z: 0 }, aim: null, presses: 0, auto: false };
    const near = window.__app.game.zombies.slice(0, 3);
    near.forEach((zombie, i) => Object.assign(zombie, { x: (i - 1) * 0.7, z: 1.1, state: 'walk' }));
    step(1 / 60, { ...still, aim: 0, presses: 1 });
    let smoked = 0;
    for (let i = 0; i < 50; i++) {
      step(1 / 60, still);
      smoked = Math.max(smoked, window.__app.smoke.alive());
    }
    const seen = () => window.__app.stage.scene.children.filter(({ visible, children }) => visible && children[0]?.isSkinnedMesh).length;
    ['pause', 'restart'].forEach((action) => flow.send(action));
    return { smoked: smoked > 0, smoke: window.__app.smoke.alive(), dying: window.__app.game.zombies.length, seen: seen() };
  });
  assert.deepEqual(left, { smoked: true, smoke: 0, dying: 0, seen: 1 }); // 只剩步夢
  assert.deepEqual(errors, []);
});

test('衝鋒槍過熱時槍口冒白煙，冷卻完停止；霰彈槍開火後拉滑套、彈出彈殼', { skip }, async (t) => {
  const { page, errors } = await play(t, { weapon: 'smg' });
  const seen = await page.evaluate(() => {
    const { flow, save, step, stage } = window.__app;
    stage.renderer.setAnimationLoop(null);
    const input = { move: { x: 0, z: 0 }, aim: 0, presses: 0, auto: false };
    // 只數槍口冒的煙；殭屍出現時的煙不算
    let wisps = 0;
    const { smoke } = window.__app;
    const { wisp } = smoke;
    smoke.wisp = (at) => {
      wisps++;
      wisp(at);
    };
    const run = (seconds, more) => {
      wisps = 0;
      for (let i = 0; i < seconds * 60; i++) {
        window.__app.game.zombies.length = 0;
        step(1 / 60, { ...input, ...more });
      }
      return wisps;
    };
    const firing = run(2.2, { auto: true });
    run(1.2, { auto: true });
    const hot = [window.__app.game.status.overheated, run(1)];
    run(3);
    const cool = [window.__app.game.status.overheated, run(1)];
    ['pause', 'changeWeapon'].forEach((action) => flow.send(action));
    save.update({ weapon: 'shotgun' });
    flow.send('depart');
    run(1);
    const played = [];
    const { audio } = window.__app;
    audio.play = (name) => played.push(name);
    step(1 / 60, { ...input, presses: 1 });
    const first = [...played];
    run(0.8);
    return { firing, hot, cool, first, later: played.slice(first.length) };
  });
  assert.equal(seen.firing, 0);
  assert.ok(seen.hot[0] && seen.hot[1] > 2, JSON.stringify(seen));
  assert.deepEqual(seen.cool, [false, 0]);
  assert.deepEqual(seen.first, ['shotgunShot']);
  assert.deepEqual(seen.later, ['pump']);
  assert.deepEqual(errors, []);
});

test('試煉最後一階（120 隻）：全部不超過 170 次繪製', { skip }, async (t) => {
  const { page, errors } = await play(t);
  const { none, most, count } = await page.evaluate(() => {
    const { stage, step, zombies } = window.__app;
    stage.renderer.setAnimationLoop(null);
    const still = { move: { x: 0, z: 0 }, aim: null, presses: 0, auto: false };
    const calls = () => {
      stage.render();
      return stage.renderer.info.render.calls;
    };
    const { game } = window.__app;
    game.skipTo(1000);
    for (let i = 0; i < 60 * 8; i++) {
      game.player.hp = 100;
      step(1 / 60, still); // 等到補滿、淡入完
    }
    const count = game.zombies.length;
    const most = calls();
    zombies.reset();
    return { none: calls(), most, count };
  });
  assert.equal(count, 120);
  assert.ok(most > none);
  assert.ok(most <= 170, `${most}`);
  assert.deepEqual(errors, []);
});

test('殭屍出現時冒一點白煙', { skip }, async (t) => {
  const { page } = await play(t);
  const puffs = await page.evaluate(() => {
    const { stage, step, smoke, game } = window.__app;
    stage.renderer.setAnimationLoop(null);
    smoke.reset();
    const still = { move: { x: 0, z: 0 }, aim: null, presses: 0, auto: false };
    for (const before = game.zombies.length; game.zombies.length === before; ) step(1 / 60, still);
    return smoke.alive();
  });
  assert.ok(puffs > 0 && puffs < 10, `${puffs}`);
});
