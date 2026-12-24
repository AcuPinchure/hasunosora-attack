# Hasunosora's Attack 第一階段：遊戲骨架 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出可在瀏覽器遊玩的遊戲骨架：步夢能在測試場跑動、瞄準、雙槍射擊，並具備完整的介面、三種語言、兩種操作方式與存檔。

**Architecture:** 遊戲規則（`src/sim/`）是不依賴 three.js 與 DOM 的純 JavaScript，每格吃進一份輸入、吐出事件。繪製（`src/render/`、`src/anim/`）、聲音與介面只讀取規則的狀態並回應事件。`src/app.js` 把它們接起來，畫面流程由 `src/flow.js` 的狀態機決定。

**Tech Stack:** 原生 JavaScript（ES modules）、three.js 0.188.0、esbuild 0.28.2、`node --test`、puppeteer-core 26.3.0、pngjs 7.0.0、subset-font 2.10.0、Node 22 以上。

**Spec:** `docs/superpowers/specs/2026-12-24-phase-1-game-frame-design.md`

## Global Constraints

- 純前端靜態檔案，沒有後端；執行時不向外部網域發出請求；成品用相對路徑，放在任何子目錄都能執行。
- 不出現血液或血腥效果。
- `ref/`、`dist/`、轉檔後的模型不進 git。從舊專案**複製**程式，不改動 `/Users/admin/Documents/html_projects/lively-wallpaper-3d`（以下簡稱「舊專案」）。
- 1 場景單位＝10 PMD 單位。朝向 `heading` 以弧度表示，0 為 +Z，方向向量是 `(sin h, cos h)`。
- `src/sim/` 不可 import three.js，也不可碰 DOM。
- 可調數值一律放 `src/config.js`，不寫死在別處。
- 支援最新版 Chrome、Edge、Safari、Firefox、iOS Safari、Android Chrome。目標 60 fps。
- 程式註解用繁體中文，風格同舊專案。
- `ref/` 不在 git 裡，所以在 worktree 中執行時，以環境變數 `REF_DIR=/Users/admin/Documents/html_projects/hasunosora-attack/ref` 指定位置；預設為專案的 `ref/`。
- 需要 `ref/` 或 Chrome 的測試，在缺少時略過並印出原因，不可失敗。

## Review Focus

1. **開著中文或日文輸入法時按 WASD**：仍要能移動，所以按鍵用 `event.code` 判斷（Task 4）。
2. **按住按鍵或搖桿時切換視窗、暫停**：回來後不可自己繼續跑或射擊（Task 4、7）。
3. **貼著靶子射擊**：靶子比槍口更近時，仍要打中（Task 5）。
4. **觸控被系統中斷**（來電、下拉通知）：`pointercancel` 後停止連射，也不多打一發（Task 7）。
5. **畫面卡頓或低幀率**：子彈不可穿過靶子，角色不可瞬移或穿牆（Task 2、5）。

## 檔案結構

```
tools/   pmd.mjs image.mjs convert.mjs（複製、簡化）  build.mjs serve.mjs shot.mjs sheet.mjs font.mjs
src/
  index.html  style.css  main.js   進入點
  app.js      載入、主迴圈，把各部分接起來
  flow.js     畫面流程的狀態機（純函式）
  config.js   所有可調數值　　math.js　char-format.js（複製）
  save.js     存檔　　audio.js  合成音效
  sim/        iso.js 座標換算　arena.js 碰撞　player.js　weapon.js　game.js
  input/      desktop.js 鍵盤滑鼠　sticks.js 搖桿邏輯　input.js 整合與模式切換
  anim/       pose body legs drape sway motion parts（複製）　locomotion.js　acts.js　face.js　hero.js
  render/     character.js（複製）stage.js 鏡頭與光　field.js 測試場　pistol.js　target.js　effects.js　marker.js
  ui/         strings.js　i18n.js　screens.js　hud.js　touch-view.js
  assets/     huninn-subset.woff2　huninn-chars.txt　OFL.txt
test/    與上面對應的 *.test.mjs、browser.test.mjs、fake-mesh.mjs（複製）
```

---

### Task 1: 專案基礎與步夢轉檔

**Files:**
- Create: `package.json`、`.gitignore`、`tools/convert.mjs`、`tools/build.mjs`、`tools/serve.mjs`、`tools/shot.mjs`、`src/index.html`、`src/main.js`、`src/config.js`
- 複製不改：舊專案的 `tools/pmd.mjs`、`tools/image.mjs`、`src/char-format.js`、`src/math.js`、`src/render/character.js`、`test/pmd.test.mjs`、`test/image.test.mjs`、`test/fake-mesh.mjs`
- Test: `test/convert.test.mjs`、`test/browser.test.mjs`

**Interfaces:**
- Produces:
  - `convertCharacter({ id, file }, refDir) → { bytes: Uint8Array, warnings: string[] }`；命令列寫出 `dist/assets/ayumu.<hash8>.bin`，並刪掉舊的
  - `build({ outDir }) → Promise<void>`：打包到 `dist/`，以 esbuild `define` 把 `__MODEL__` 換成模型的相對路徑
  - `serve({ root, port, host = '127.0.0.1' }) → Promise<{ origin, close() }>`
  - `openPage({ path = '', width, height, touch = false }) → Promise<{ page, errors: string[], requests: string[], close() }>`
  - `config.js` 的 `MORPHS`（和舊專案相同的 11 個）
  - npm scripts：`convert`、`build`、`dev`（打包後在 8080 啟動；`npm run dev -- --lan` 改聽 `0.0.0.0` 並印出區域網路網址，供手機試玩）、`test`

- [ ] **Step 1:** 寫 `package.json`（版本如 Tech Stack，精確鎖定）與 `.gitignore`（`.DS_Store node_modules/ dist/ ref/ .superpowers/`），執行 `npm install`，複製上列檔案。
- [ ] **Step 2: 寫會失敗的測試** `test/convert.test.mjs`

```js
test('步夢轉檔後可解碼，骨架與表情齊全', { skip: !hasRef && '沒有 ref/' }, () => {
  const { bytes, warnings } = convertCharacter(AYUMU, refDir);
  const data = decodeChar(bytes.buffer);
  assert.equal(data.indices.length / 3, 16372);
  assert.equal(data.bones.length, 121);
  assert.deepEqual(Object.keys(data.morphs), Object.keys(MORPHS));
  assert.deepEqual(warnings, []); // 貼圖大小寫不同也要找得到
});
```

- [ ] **Step 3:** 執行 `node --test test/convert.test.mjs`，預期 FAIL（找不到模組）。
- [ ] **Step 4:** 從舊專案的 `tools/convert.mjs` 改寫：留下 `convertCharacter` 與輔助函式，拿掉 manifest、多角色與頭像。
- [ ] **Step 5:** 寫 `build.mjs`、`serve.mjs`（正確的 MIME，拒絕 root 以外的路徑）、`shot.mjs`（改自舊專案，去掉 token），以及只有空白 canvas 的 `index.html`。
- [ ] **Step 6:** 寫瀏覽器測試 `頁面能開啟且沒有錯誤，也沒有對外請求`：`errors` 為空，`requests` 全部是 `origin` 開頭。
- [ ] **Step 7:** 執行 `npm run convert && npm run build && npm test`，預期全部 PASS；`git status --short` 不可列出 `ref/` 或 `dist/`。
- [ ] **Step 8:** Commit：`feat: project scaffold and Ayumu model conversion`

### Task 2: 移動規則、座標與碰撞

**Files:**
- Create: `src/sim/iso.js`、`src/sim/arena.js`、`src/sim/player.js`
- Modify: `src/config.js`
- Test: `test/iso.test.mjs`、`test/player.test.mjs`

**Interfaces:**
- Produces:
  - `keysToWorld(right, up) → { x, z }`：單位向量或零。W 為畫面正上方 `(-1,-1)/√2`，D 為畫面右方 `(1,-1)/√2`；斜向相加後正規化，剛好沿著地磚
  - `screenToWorld(x, y) → { x, z }`：搖桿用，y 向上。先把 y 除以 `sin(30°)` 再換算，畫面上看到的方向才會和手指一致
  - `pointerAim(ndc: {x,y}, view: { width, height, center: {x,y,z} }, player: {x,z}, planeY) → number | null`：以槍口高度的平面換算。距離小於 0.35 時回傳 `null`
  - `createArena({ size, blocks: [{ x, z, r }] }) → { half, blocks, resolve(x, z, r) → {x,z} }`
  - `createPlayer({ x, z, heading }) → { x, z, vx, vz, aim, hp, state, stateTime }`
  - `movePlayer(player, move: {x,z}, dt, arena)`
- `config.js` 新增：

```js
export const CAMERA = { yawDeg: 45, pitchDeg: 30, viewHeight: 7.4, lookY: 0.5, follow: 10 };
export const ARENA = { size: 30, spawn: { x: 0, z: 0, heading: Math.PI / 4 } };
export const PLAYER = { speed: 4, accelTime: 0.1, radius: 0.3, hp: 100, testDamage: 20 };
export const MAX_STEP = 1 / 60; // 一次最多計算這麼久，較長的一格會切開
export const MAX_FRAME = 0.1;   // 卡頓時最多補算這麼久
```

- [ ] **Step 1: 寫會失敗的測試**

```js
test('W 往畫面正上方，D 往畫面右方', () => {
  near(keysToWorld(0, 1), { x: -Math.SQRT1_2, z: -Math.SQRT1_2 });
  near(keysToWorld(1, 0), { x: Math.SQRT1_2, z: -Math.SQRT1_2 });
  near(keysToWorld(1, 1), { x: 0, z: -1 });
  near(keysToWorld(0, 0), { x: 0, z: 0 });
});
test('準星在畫面上的方向與瞄準一致；太近時不改變', () => { /* 把 player 前方 3 單位、槍口高度的點投影成 ndc，pointerAim 要還原同一個 heading（誤差 < 1e-6），取 16 個方向；ndc 正好在槍口時為 null */ });
test('0.1 秒到全速，放開 0.1 秒停下', () => { /* 走 0.1 秒後 |v| = 4 ± 0.01；move 為零再 0.1 秒後 |v| = 0 */ });
test('八個方向速度相同', () => { /* 每個方向走 1 秒，距離彼此相差 < 1e-6 */ });
test('斜向撞牆會沿牆滑動，不會卡住或穿過', () => { /* 停在 half - radius，沿牆方向的速度不減 */ });
test('撞到靶子會繞開；正面撞上也不重疊', () => { /* 與圓心距離恆 >= r + radius - 1e-6 */ });
test('一格長達 5 秒也不會瞬移或穿牆', () => { /* 呼叫端以 MAX_FRAME、MAX_STEP 切開；位移 <= 4 × 0.1 */ });
```

- [ ] **Step 2:** 執行 `node --test test/iso.test.mjs test/player.test.mjs`，預期 FAIL。
- [ ] **Step 3:** 實作。速度向量以 `speed / accelTime` 的固定加速度趨近目標；切開時間的 `splitFrame(dt) → number[]` 放 `player.js` 並匯出。
- [ ] **Step 4:** 再執行一次，預期 PASS。
- [ ] **Step 5:** Commit：`feat: movement, isometric mapping and collision rules`

### Task 3: 八方向步伐

風險最高的一項，在畫任何場景之前先做。

**Files:**
- 複製：舊專案 `src/anim/` 的 `pose.js body.js legs.js drape.js sway.js motion.js parts.js`，以及 `test/skirt.test.mjs`、`test/anim.test.mjs` 中與這些檔案有關的測試
- Create: `src/anim/locomotion.js`、`src/anim/hero.js`、`tools/sheet.mjs`
- Modify: `src/anim/sway.js`、`src/config.js`
- Test: `test/locomotion.test.mjs`

**Interfaces:**
- Consumes: `applyPose(mesh, pose)`、`blendPose(a, b, t)`、`measureBody(mesh)`、`foot(side, body, options)`、`setArms`、`setHead`、`setSkirt`、`createSway(mesh)`（舊專案原介面）
- Produces:
  - `createHips(aim) → { update(dt, { aim, vx, vz }) → { hips, twist, dir, speed, phase, turning } }`：`hips` 是骨盆的世界朝向、`twist = wrap(aim - hips)`、`dir` 是移動方向相對骨盆的角度
  - `cycleLength(speed) → number`、`scurry({ body, phase, speed, dir, twist }) → Pose`、`ready(t, { body, twist }) → Pose`（持槍待機、呼吸）
  - `createHero(mesh) → { group, body, update(player, dt), pose }`；`mesh.group` 的朝向是 `hips`
- `config.js` 新增：

```js
export const GAIT = {
  cycle: [0.53, 1.1],   // 一個循環（兩步）前進的距離：慢速、全速
  reach: 0.18,          // 著地的腳前後各伸多遠；duty = 2 × reach / cycle
  lift: [0.04, 0.09], maxTwist: 0.785,
  flip: [1.92, 1.22],   // 移動與瞄準相差超過 110° 改倒退，小於 70° 改回前進
  hipRate: 14,          // 骨盆轉動的最快速度（rad/s）
};
```

演算法（簽名與測試無法決定的部分）：`θ = wrap(moveHeading - aim)`。前進模式 `f = θ`，倒退模式 `f = wrap(θ - π)`；骨盆目標 `aim + clamp(f / 2, maxTwist)`，以 `hipRate` 趨近。`dir = wrap(moveHeading - hips)`。著地的腳相對骨盆往 `dir` 的反方向等速移動，騰空的腳以平滑曲線接到下一個著地點。`phase += speed × dt / cycleLength(speed)`，左右腳相差 0.5。站著時骨盆不動，`|twist|` 超過 0.6 才以小碎步轉到 `aim`。

- [ ] **Step 1: 寫會失敗的測試**

```js
test('等速跑時，著地的腳在地板上不動', () => { /* 8 個移動方向 × 8 個瞄準方向，speed 4，跑 2 個循環：腳離地 < 1 mm 的期間，世界座標的總漂移 < 0.03 */ });
test('腿不會被拉得比原本長', () => { /* 髖到腳踝目標的距離 <= (thigh + shin) × 1.03 */ });
test('扭腰不超過 45 度', () => { /* 64 種組合穩定後 |twist| <= 0.785 + 1e-6；純側跑時 dir 約 ±45 度 */ });
test('在前進與倒退的交界來回晃，不會反覆切換', () => { /* θ 在 85°–95° 之間擺動 2 秒，模式最多改變 1 次 */ });
test('瞄準突然反轉時，骨盆每秒最多轉 14 rad', () => {});
test('全速跑時頭髮仍會擺動', () => { /* 以 4 單位／秒移動 0.5 秒，至少一束 strand.swing 長度 > 0.02 */ });
```

- [ ] **Step 2:** 執行 `node --test test/locomotion.test.mjs`，預期 FAIL。
- [ ] **Step 3:** 實作 `locomotion.js` 與 `hero.js`。`hero.update` 依 `clamp01(speed / 1)` 混合 `ready` 與 `scurry`。
- [ ] **Step 4:** 改 `sway.js`：舊的 `JUMP = 3` 會把全速 4 當成瞬移而停止擺動，改為 12；`SPIN` 超過時改成限制在 ±6，而不是歸零。
- [ ] **Step 5:** 執行測試與複製來的測試，預期 PASS。
- [ ] **Step 6:** 寫 `tools/sheet.mjs`：`node tools/sheet.mjs <動作> <輸出.png>`，以遊戲鏡頭角度畫出 8 個瞄準方向 × 8 個時間點的總表。產生 `run`（移動方向固定為畫面右方）並**實際看圖**：裙子遮好、沒有穿模、腳步自然。調整 `GAIT` 到滿意為止。
- [ ] **Step 7:** Commit：`feat: eight-direction locomotion for the chibi rig`

### Task 4: 可操作的原型（鍵盤滑鼠）

**Files:**
- Create: `src/render/stage.js`、`src/render/field.js`（先只有地板與牆的簡單方塊）、`src/input/desktop.js`、`src/input/input.js`、`src/app.js`
- Modify: `src/main.js`
- Test: `test/desktop.test.mjs`、`test/browser.test.mjs`

**Interfaces:**
- Produces:
  - 每格輸入 `Input = { move: {x,z}, aim: number | null, presses: number, auto: boolean }`。`aim` 為 `null` 表示目前沒有在瞄準（只有觸控會發生）；滑鼠太靠近角色時沿用上一次的值，不可回傳 `null`
  - `createDesktop() → { key(code, down, repeat) → boolean, pointer(ndc), press(), sample({ view, player }) → Input, reset() }`，純邏輯，不碰 DOM。`key` 回傳是否為遊戲按鍵
  - `createInput({ canvas, getView, getPlayer }) → { sample() → Input, mode: 'desktop' | 'touch', onMode(fn), onPause(fn), enabled, reset() }`，負責綁定事件
  - `createStage(canvas) → { scene, camera, render(), resize(), follow(player, dt), snap(player), view() }`，`view()` 的格式同 Task 2 的 `pointerAim`
  - 網址有 `?test` 時，`window.__app` 提供 `{ game, flow, input, hero, stage, save }`，後續任務陸續補齊

- [ ] **Step 1: 寫會失敗的測試** `test/desktop.test.mjs`

```js
test('用按鍵位置判斷，開著輸入法也能移動', () => { const d = createDesktop(); d.key('KeyW', true, false); near(d.sample(ctx).move, keysToWorld(0, 1)); });
test('按住空白鍵只算一次', () => { d.key('Space', true, false); d.key('Space', true, true); assert.equal(d.sample(ctx).presses, 1); assert.equal(d.sample(ctx).presses, 0); });
test('同一格內點兩下都記得', () => { d.press(); d.press(); assert.equal(d.sample(ctx).presses, 2); });
test('A 與 D 同時按互相抵銷，放開其一立刻生效', () => {});
test('reset 之後，之前按住的鍵不再有作用', () => {});
test('滑鼠不動、角色移動時，瞄準方向會跟著更新', () => {});
test('滑鼠疊在角色身上時沿用原方向', () => {});
```

- [ ] **Step 2:** 執行，預期 FAIL；實作 `desktop.js`；再執行，預期 PASS。
- [ ] **Step 3:** 實作 `stage.js`：正交投影、`CAMERA` 的角度、`MeshToonMaterial`、一盞投影的主光、像素比上限 2。鏡頭用 `1 - exp(-follow × dt)` 趨近角色。
- [ ] **Step 4:** 實作 `input.js`：監聽 `window` 的鍵盤與 canvas 的 pointer 事件；`Space` 要 `preventDefault`；`blur` 與 `visibilitychange` 時 `reset()` 並觸發 `onPause`。
- [ ] **Step 5:** 實作 `app.js` 主迴圈：先取輸入，再推進規則，最後繪製，三者在同一格完成。
- [ ] **Step 6:** 加瀏覽器測試：`按 D 一秒，角色在畫面上往右且約前進 4 單位`、`按住 W 時觸發 blur，角色停下`。執行 `npm run build && npm test`，預期 PASS。
- [ ] **Step 7:** Commit：`feat: playable movement prototype`
- [ ] **Step 8: 使用者檢查點。** 請使用者執行 `npm run dev` 試跑，確認跑速、起停與腳步觀感。依回饋調整 `PLAYER`、`GAIT`、`CAMERA` 後才繼續 Task 6；Task 5 不受影響，可先做。

### Task 5: 射擊、靶子與過關規則

**Files:**
- Create: `src/sim/weapon.js`、`src/sim/game.js`
- Modify: `src/sim/arena.js`、`src/config.js`、`src/app.js`
- Test: `test/weapon.test.mjs`、`test/game.test.mjs`

**Interfaces:**
- Produces:
  - `createWeapon() → { step(dt, { presses, auto }) → 'L' | 'R' | null, reset() }`
  - `sweep(from, to, circle: {x,z,r}) → number | null`：線段最先碰到圓的比例 0..1；起點已在圓內時為 0
  - `createGame() → { player, targets, bullets, cleared, progress: { done, total }, step(dt, input) → Event[], hurt(), knockOut(), resume() }`
  - `targets[i] = { x, z, r, hits, state: 'up' | 'down', stateTime, done }`、`bullets[i] = { id, x, z, heading, hand, travelled }`
  - `player.state`：`'spawn' → 'active' → 'down' | 'cheer'`；`resume()` 由 `cheer` 回到 `active`
  - `Event.type`：`ready`、`shot {hand}`、`hit {target,x,z}`、`wall {x,z}`、`targetDown {target}`、`targetUp {target}`、`hurt`、`down`、`clear`、`downShown`、`clearShown`。最後兩個在動作播完時發出，介面據此跳出選單
- `config.js` 新增：

```js
export const WEAPON = { clickRate: 8, autoRate: 6, bulletSpeed: 32, muzzleHeight: 0.55, muzzleAhead: 0.5, muzzleSide: 0.12 };
export const TARGET = { hits: 3, downSeconds: 2, radius: 0.42, at: [[3.5, -1.5], [-1.5, -4], [-4, 1.5], [1.5, 4]] };
export const FACING = { hold: 0.5, turnRate: 14 };
export const ACTS = { spawn: 0.6, down: 1.5, cheer: 1.5 };
```

規則補充：
- 子彈在規則中由**角色中心**沿瞄準線掃描，貼身的靶子才打得到；畫面上則從槍口出現。
- 左右槍的子彈都在中線上計算，才會確實通過準星。
- 射速以「距離上一發的時間」計算，並把多出的時間留到下一發，實際射速才不會因幀率而變慢。
- `input.aim` 有值時立刻成為 `player.aim`；為 `null` 時先保持 `FACING.hold` 秒（射擊會重新計時），之後若在移動就以 `turnRate` 轉向移動方向，停著則不動。

- [ ] **Step 1: 寫會失敗的測試**

```js
test('按住不連射：一次按下只有一發', () => { assert.equal(shotsIn(1, { firstFrame: { presses: 1 } }), 1); });
test('每格都點，每秒 8 發，不受幀率影響', () => { for (const fps of [30, 60, 144]) { const n = countShots({ fps, seconds: 10, presses: 1 }); assert.ok(n === 80 || n === 81); } }); // 是否含第 10 秒那一發都算對
test('觸控連射每秒 6 發', () => { /* 同上，auto: true，10 秒 60 或 61 發 */ });
test('間隔內點三下只多打一發', () => { /* 第一發後的下一格 presses: 3，1 秒內總共 2 發 */ });
test('左右手輪流', () => { /* L R L R */ });
test('貼身的靶子也打得到', () => { /* 角色與靶子邊緣相距 0.01，射擊後的同一格就有 hit */ });
test('每秒只有 5 格時子彈也不會穿過靶子', () => {});
test('子彈只打中第一個碰到的靶子', () => {});
test('三發擊倒，倒下時子彈穿過、角色仍被擋住，2 秒後恢復', () => {});
test('四個靶子都倒過一次才過關，clear 只發出一次', () => { /* 同一個靶子倒兩次只算一個；resume 後再擊倒也不再 clear */ });
test('受傷五次就倒下；倒下、出場與慶祝時不能動也不能射擊', () => { /* hp 100→0；這段期間的 presses 不會留到之後才打出 */ });
test('沒有瞄準時面向跟著移動，射擊後先保持 0.5 秒', () => {});
```

- [ ] **Step 2:** 執行 `node --test test/weapon.test.mjs test/game.test.mjs`，預期 FAIL；實作；再執行，預期 PASS。
- [ ] **Step 3:** `app.js` 改由 `createGame()` 驅動，角色動作仍沿用 Task 3。執行 `npm test`，預期 PASS。
- [ ] **Step 4:** Commit：`feat: shooting, targets and level rules`

### Task 6: 雙槍、射擊畫面與命中手感

**Files:**
- Create: `src/render/pistol.js`、`src/render/target.js`、`src/render/effects.js`、`src/render/marker.js`
- Modify: `src/anim/hero.js`、`src/render/stage.js`、`src/app.js`、`src/config.js`
- Test: `test/hero.test.mjs`、`test/effects.test.mjs`、`test/browser.test.mjs`

**Interfaces:**
- Produces:
  - `createPistol() → THREE.Group`：槍管朝 +Z、上方為 +Y、握把在原點，總長約 0.3 單位；白 `#fbf3f4`、粉 `#ee7f98`、深灰 `#4a4358`，邊緣有圓角
  - `hero.kick(hand)`、`hero.muzzle(hand) → THREE.Vector3`（世界座標）
  - `createTargetView(target) → { group, update(dt), hit(heading) }`
  - `createEffects(stage) → { muzzle(at, heading), shell(at, heading), spark(at), sync(bullets, hero), update(dt) }`，物件重複使用，不在射擊時建立
  - `createMarker() → { group, update(player) }`：腳邊的小三角形與 6 段虛線
  - `stage.shake(strength)`、`stage.shakeScale`（0、0.5、1）
- `config.js` 新增：`FEEL = { hitStop: 0.04, recoil: 0.35, recoilSeconds: 0.1, flashSeconds: 0.05, shakeShot: 0.025, shakeSeconds: 0.12, tracer: 0.9 }`

槍掛在 `左手首`、`右手首` 骨頭下，槍管對齊原始姿勢中由 `ひじ` 指向 `手首` 的方向，上方對齊骨頭的 +Z，並抵銷角色 0.1 的縮放。舉槍的手臂角度為 `setArms(bones, [-1.5, 0, -0.93, 0, 0])`（已在草圖中用真實模型驗證）。

- [ ] **Step 1: 寫會失敗的測試**

```js
test('舉槍時槍管指向瞄準方向', () => { /* 8 個瞄準 × 8 個移動方向：槍管世界方向與 aim 的夾角 < 6 度，上方與 +Y 的夾角 < 15 度 */ });
test('後座力 0.1 秒內回到原位，另一隻手不受影響', () => {});
test('射擊的同一格就看得到槍口閃光與子彈', () => { /* 送出 presses: 1 後只推進一格，flash.visible 且有一條可見的曳光彈 */ });
test('子彈由槍口出現，前進 1 單位內收到中線', () => {});
test('命中停頓只凍結靶子與特效', () => { /* 停頓期間 player 位置照常前進 */ });
test('連射 60 秒，場景的物件數量不增加', () => {});
test('震動設為關時鏡頭完全不動', () => {});
```

- [ ] **Step 2:** 執行，預期 FAIL；實作；再執行，預期 PASS。
- [ ] **Step 3:** 靶子：中彈時沿子彈方向搖晃，倒下約 0.25 秒，立起約 0.35 秒；火花為白與橘黃色的星形，不可使用紅色噴濺。
- [ ] **Step 4:** 用 `openPage` 截圖站立射擊、側跑射擊、命中、靶子倒下四張並**實際看圖**，確認槍的大小與握姿、標記清楚、沒有穿模。
- [ ] **Step 5:** Commit：`feat: dual pistols, bullets and hit feedback`

### Task 7: 觸控操作與模式切換

**Files:**
- Create: `src/input/sticks.js`、`src/ui/touch-view.js`
- Modify: `src/input/input.js`、`src/style.css`、`src/config.js`
- Test: `test/sticks.test.mjs`、`test/browser.test.mjs`

**Interfaces:**
- Produces:
  - `createSticks({ radius, deadZone }) → { down(id, side: 'move' | 'aim', x, y), move(id, x, y), up(id), cancel(id), sample() → Input, reset(), view }`，`view = { move: Stick | null, aim: Stick | null }`，`Stick = { baseX, baseY, x, y }`（CSS px，y 向下）
  - `createTouchView(root) → { update(view), setVisible(boolean), superButton }`
- `config.js` 新增：`TOUCH = { radius: 56, deadZone: 0.2 }`（死區為半徑的比例）

行為：左半邊畫面任一處按下是移動、右半邊是瞄準，搖桿中心移到按下的位置，放開後回到固定位置。大招鈕與暫停鈕的範圍不算。每側只認第一根手指。

- [ ] **Step 1: 寫會失敗的測試**

```js
test('輕點在放開時打一發', () => { s.down(1, 'aim', 500, 300); assert.equal(s.sample().presses, 0); s.up(1); assert.equal(s.sample().presses, 1); assert.equal(s.sample().aim, null); });
test('拖出死區立刻連射，畫面方向與手指一致', () => { /* 往右拖：auto 為 true，aim = 朝畫面右方的 heading（3π/4） */ });
test('拖曳後放開不會多打一發', () => {});
test('拖回死區內停止連射', () => {});
test('系統中斷（cancel）後停止連射，也不打出一發', () => {});
test('同側第二根手指不影響第一根', () => {});
test('兩側可同時操作；手指超出半徑仍有效', () => {});
test('推多推少，移動方向都是單位長度', () => {});
```

- [ ] **Step 2:** 執行，預期 FAIL；實作；再執行，預期 PASS。
- [ ] **Step 3:** `input.js` 整合：以 `pointerType` 分辨來源。初始模式由 `(pointer: coarse)` 決定；遊戲按鍵或滑鼠按下切到 `desktop`，觸控切到 `touch`。canvas 設 `touch-action: none` 並取消 `contextmenu`；觸控後補發的滑鼠事件以 `preventDefault` 擋掉。換模式時重設原本那一種的輸入。
- [ ] **Step 4:** `touch-view.js`：半透明搖桿（樣式照草圖 A）、停用外觀的大招鈕。搖桿以 `env(safe-area-inset-*)` 避開瀏海。`desktop` 模式時整組隱藏，並在戰鬥中把 canvas 的游標設為準星 SVG（圓圈、四條線、中心點）。
- [ ] **Step 5:** 瀏覽器測試（`touch: true`）：`左右手同時操作時邊跑邊連射`、`輕點只打一發`、`按 W 後搖桿隱藏，再碰螢幕又出現`。執行 `npm run build && npm test`，預期 PASS。
- [ ] **Step 6:** Commit：`feat: twin-stick touch controls and input switching`

### Task 8: 其餘動作與表情

**Files:**
- Create: `src/anim/acts.js`、`src/anim/face.js`
- Modify: `src/anim/hero.js`、`tools/sheet.mjs`
- Test: `test/acts.test.mjs`

**Interfaces:**
- Consumes: `player.state`、`player.stateTime`、`ACTS`、事件 `hurt`
- Produces:
  - `spawn(t, ctx)`、`down(t, ctx)`、`cheer(t, ctx) → Pose`，`ctx = { body, twist }`；`t` 超過時長後停在最後的姿勢
  - `faceMorphs({ state, stateTime, firing, hurtTime, clock }) → Record<string, number>`
  - `hero.hurt()`；`hero.preview(name, t)` 供標題畫面與 `sheet.mjs` 使用

內容：
- **出場**：由 0.5 單位高輕輕落下、膝蓋緩衝、舉起雙槍。
- **受傷**：疊加的上半身後仰 0.25 秒，`troubled` 與 `mouthO`，身體以約 12 Hz 閃爍 0.4 秒；不影響腳步與瞄準。
- **倒下**：膝蓋先軟，跪坐到地板上，上半身往前垂下、閉眼。骨盆保持直立，裙子才蓋得住（趴下的姿勢以真實模型量測，從腳的方向一定會露出，因此不採用）。
- **慶祝**：放下槍，跳一下，`happy`。
- **表情**：射擊時認真（`pout` 0.2），待機微笑，固定間隔眨眼；閉眼類表情總和不超過 1。

- [ ] **Step 1: 寫會失敗的測試**

```js
test('每個動作從頭到尾連續', () => { /* 每 1/60 秒取樣，任一骨頭角度的變化 < 0.6 rad，y 的變化 < 0.08 */ });
test('倒下後全身貼近地板但不陷進去', () => { /* 最終姿勢中蒙皮後的頂點：最低點 >= -0.03，最高點 <= 0.75 */ });
test('受傷時腳步與瞄準不中斷', () => { /* 有無受傷時，feet 相同，槍管方向差 < 10 度 */ });
test('閉眼的表情加總不超過 1', () => {});
```

- [ ] **Step 2:** 執行，預期 FAIL；實作；再執行，預期 PASS。
- [ ] **Step 3:** 以 `sheet.mjs` 產生 `spawn`、`hurt`、`down`、`cheer` 的總表並**實際看圖**：8 個朝向的裙子都要遮好，手和槍不可插進地板或身體。
- [ ] **Step 4:** Commit：`feat: spawn, hurt, down and cheer acts with expressions`

### Task 9: 文字、字型與存檔

**Files:**
- Create: `src/ui/strings.js`、`src/ui/i18n.js`、`src/save.js`、`tools/font.mjs`、`src/assets/huninn-subset.woff2`、`src/assets/huninn-chars.txt`、`src/assets/OFL.txt`
- Test: `test/i18n.test.mjs`、`test/save.test.mjs`

**Interfaces:**
- Produces:
  - `STRINGS: { ja, en, 'zh-Hant' }`，三者的 key 相同
  - `createI18n(language) → { language, t(key, params), set(language), onChange(fn) }`；`pickLanguage(navigatorLanguages: string[]) → 'ja' | 'en' | 'zh-Hant'`：依序比對，`ja*` → ja、`zh*` → zh-Hant、`en*` → en，都不符合用 en
  - `createSave(storage | null) → { data, update(patch) }`，key 為 `hasunosora-attack`，預設 `{ version: 1, cleared: [], language: null, volume: 0.7, shake: 'normal' }`；`shake` 為 `'off' | 'weak' | 'normal'`，測試場的代號是 `'test'`

文案：

| key | ja | en | zh-Hant |
|---|---|---|---|
| title | 蓮ノ空の攻撃 | Hasunosora's Attack | 蓮之空的攻擊 |
| ayumu | 上原歩夢 | Ayumu Uehara | 上原步夢 |
| start | スタート | Start | 開始遊戲 |
| settings | 設定 | Settings | 設定 |
| credits | クレジット | Credits | 製作名單 |
| back | 戻る | Back | 返回 |
| levels | ステージ選択 | Select Stage | 選擇關卡 |
| level.test | 訓練場 | Test Field | 測試場 |
| level.3f / 2f / 1f | 3階 / 2階 / 1階 | 3F / 2F / 1F | 三樓 / 二樓 / 一樓 |
| playable / done / soon | プレイ可能 / クリア済み / 製作中 | Ready / Cleared / Coming soon | 可以遊玩 / 已過關 / 製作中 |
| goal | 的を倒せ {done} / {total} | Knock down targets {done} / {total} | 擊倒靶子 {done} / {total} |
| goalDone | 自由練習 | Free practice | 自由練習 |
| testHurt / testDown | テスト：ダメージ / テスト：ダウン | Test: Hurt / Test: Down | 測試：受傷 / 測試：倒下 |
| paused / resume / restart | 一時停止 / 続ける / 最初から | Paused / Resume / Restart | 暫停 / 繼續遊戲 / 重新開始 |
| cleared / keepPlaying | ステージクリア！ / 練習を続ける | Stage Clear! / Keep practicing | 過關！ / 留下來繼續練習 |
| downed / retry | ダウン… / もう一度 | Down… / Try again | 倒下了… / 再試一次 |
| language / volume / shake | 言語 / 効果音 / 画面の揺れ | Language / Sound / Screen shake | 語言 / 音效 / 畫面震動 |
| off / weak / normal | オフ / 弱 / 標準 | Off / Weak / Normal | 關 / 弱 / 標準 |
| rotate | 端末を横にしてください | Please rotate your device | 請將手機轉為橫向 |
| loading | 読み込み中 {percent}% | Loading {percent}% | 載入中 {percent}% |
| loadError / reload | 読み込みに失敗しました / 再試行 | Failed to load / Retry | 載入失敗 / 重試 |
| noWebgl | このブラウザでは 3D を表示できません | This browser cannot display 3D | 這個瀏覽器無法顯示 3D 畫面 |
| credit.model | 3Dモデル：SheeplyWaltz（MMDblackcat）、Rummy | 3D model: SheeplyWaltz (MMDblackcat), Rummy | 3D 模型：SheeplyWaltz（MMDblackcat）、Rummy |
| credit.source | 配布元 | Model source | 模型來源 |
| credit.fan | 非営利のファン作品です。公式とは関係ありません。 | A non-commercial fan work, not affiliated with the official franchise. | 非商用的粉絲作品，與官方無關。 |
| credit.libs | three.js（MIT）、Huninn フォント（OFL 1.1） | three.js (MIT), Huninn font (OFL 1.1) | three.js（MIT）、Huninn 粉圓字型（OFL 1.1） |

語言按鈕固定顯示 `日本語`、`English`、`繁體中文`，不翻譯。

- [ ] **Step 1: 寫會失敗的測試**：三種語言的 key 與 `{參數}` 完全相同；`pickLanguage(['fr', 'zh-TW']) === 'zh-Hant'`、`pickLanguage(['ko']) === 'en'`；`STRINGS` 與語言按鈕的每個字都在 `huninn-chars.txt`；存檔可還原；內容是壞掉的 JSON、`volume: 'x'`、未知的 `shake` 時，只有壞掉的欄位回到預設值；`storage` 為 `null` 或 `setItem` 丟出例外時仍可使用。
- [ ] **Step 2:** 執行 `node --test test/i18n.test.mjs test/save.test.mjs`，預期 FAIL；實作三個模組。
- [ ] **Step 3:** 寫 `tools/font.mjs`：從 `$REF_DIR/fonts/Huninn-Regular.ttf` 以 `subset-font` 取出 `STRINGS`、語言按鈕與 ASCII 可見字元，輸出 woff2 與 `huninn-chars.txt`；缺字時報錯。字型與 `OFL.txt` 取自 `https://github.com/google/fonts/tree/main/ofl/huninn`，已確認授權為 OFL 1.1、沒有保留字型名稱，並涵蓋檢查過的中日文介面用字。
- [ ] **Step 4:** 執行 `node tools/font.mjs && npm test`，預期 PASS，woff2 小於 120 KB。
- [ ] **Step 5:** Commit：`feat: three languages, bundled rounded font and saved progress`

### Task 10: 畫面與流程

**Files:**
- Create: `src/flow.js`、`src/ui/screens.js`、`src/ui/hud.js`
- Modify: `src/app.js`、`src/style.css`、`src/index.html`
- Test: `test/flow.test.mjs`、`test/browser.test.mjs`

**Interfaces:**
- Produces:
  - `createFlow() → { screen, send(action, payload), onChange(fn) }`
  - `screen`：`loading | error | title | levels | settings | credits | playing | paused | cleared | downed`
  - `action`：`loaded, failed, retryLoad, start, openSettings, openCredits, back, play, pause, resume, restart, toLevels, clearShown, downShown, keepPlaying`
  - `createScreens(root, { i18n, save, send })`、`createHud(root, { i18n }) → { update(game), onPause, onHurt, onKnockOut }`

轉換規則：`settings` 的 `back` 回到開啟它的畫面（`title` 或 `paused`）；`levels` 與 `credits` 的 `back` 回到 `title`；`pause` 只在 `playing` 有效；`Esc` 在 `playing` 送 `pause`、在 `paused` 送 `resume`、在 `settings`、`levels`、`credits` 送 `back`。不合法的動作不改變狀態。

- [ ] **Step 1:** 寫 `flow.test.mjs`：上述每條規則一個測試，另加 `clearShown 與 downShown 在 paused 時不會跳出畫面`。執行，預期 FAIL；實作；再執行，預期 PASS。
- [ ] **Step 2:** 做出各畫面，樣式照草圖 `visual-style.html` 的 A 與 `screens-a.html`：白底、`#2d4379` 框、`#f58a4b` 主按鈕、圓角、Huninn 字型。使用真正的 `<button>` 與 `<input type="range">`，可用鍵盤操作。
- [ ] **Step 3:** 接上 `app.js`：只有 `playing` 會推進遊戲與取輸入，其他畫面規則完全停住；標題用 `hero.preview` 顯示近景；`clear` 事件發出時就存檔，不等畫面跳出；`restart` 重建 `createGame()`，不重新載入模型；離開 `playing` 時 `input.reset()`。
- [ ] **Step 4:** 進入 `playing` 時移除按鈕的焦點，空白鍵才不會再次觸發按鈕。戰鬥中的按鈕點擊不可傳到 canvas。
- [ ] **Step 5:** 手機直向時暫停並蓋上轉向提示（`(orientation: portrait) and (pointer: coarse)`）；轉回橫向後停在暫停選單。
- [ ] **Step 6:** 瀏覽器測試：
  - `標題 → 選關 → 擊倒四靶 → 過關 → 重新載入後選關顯示已過關`
  - `測試：受傷按五次後倒下，再試一次回到滿血與 0 / 4`
  - `Esc 暫停期間位置與靶子時間不變，按住 W 暫停再繼續不會自己跑`
  - `點測試按鈕與暫停鈕不會射擊`
  - `三種語言 × 844×390 與 1280×720，每個按鈕的 scrollWidth <= clientWidth`
  - `製作名單有來源連結`，網址與設計文件第 3 節完全相同，且帶 `rel="noopener"`
- [ ] **Step 7:** 執行 `npm run build && npm test`，預期 PASS。截下每個畫面並**實際看圖**，與草圖比對。
- [ ] **Step 8:** Commit：`feat: screens, HUD and game flow`

### Task 11: 音效

**Files:**
- Create: `src/audio.js`
- Modify: `src/app.js`
- Test: `test/audio.test.mjs`、`test/browser.test.mjs`

**Interfaces:**
- Produces: `createAudio(makeContext) → { unlock(), play(name), setVolume(0..1), suspend(), resume() }`
- `name`：`shot`、`shell`、`hit`、`targetDown`、`hurt`、`down`、`clear`、`button`

- [ ] **Step 1: 寫會失敗的測試**（用假的 AudioContext）：`unlock 之前 play 不丟出例外也不排隊`；`每秒 8 發持續 10 秒，同時存在的聲音不超過 24 個`；`音量 0 時主音量為 0`；`沒有 AudioContext 時全部無作用`。
- [ ] **Step 2:** 執行，預期 FAIL；實作。啟動時用噪音與振盪器把每種聲音預先算成 AudioBuffer，播放時只建立來源節點；`shot` 每次音高隨機變化 ±6%，連射才不單調。槍聲要短而清脆（約 0.12 秒）。
- [ ] **Step 3:** 第一次 `pointerdown` 或 `keydown` 時 `unlock()`；依事件播放；暫停時 `suspend()`。瀏覽器測試：`第一次點擊後 AudioContext 為 running`。
- [ ] **Step 4:** 執行 `npm run build && npm test`，預期 PASS。
- [ ] **Step 5:** Commit：`feat: synthesized sound effects`

### Task 12: 測試場的正式美術

**Files:**
- Modify: `src/render/field.js`、`src/render/stage.js`、`src/render/target.js`
- Test: `test/browser.test.mjs`

**Interfaces:**
- Consumes: `ARENA`、`TARGET`
- Produces: `createField() → { group, dispose() }`

- [ ] **Step 1:** 對照 `ref/3f_walkway.jpg`、`ref/1f_walkway.png` 製作：粉彩方格地磚（柔和反光、接縫）、遠側兩面牆（下段淡藍、中段綠、上段灰藍、深藍踢腳線）、橘色與黃色的門（門框、把手、圓窗）、公佈欄與指示牌、近側矮緣。貼圖用 canvas 產生，不使用參考圖的像素。招牌若有文字只用數字。
- [ ] **Step 2:** 地板不可過亮：槍口閃光、曳光彈與瞄準標記在每種地磚顏色上都要清楚。
- [ ] **Step 3:** 合併靜態幾何。瀏覽器測試：`戰鬥中 renderer.info.render.calls <= 80`。
- [ ] **Step 4:** 在四個角落與中央截圖並**實際看圖**：角色靠近任何一面牆時都不被擋住，場地外沒有破圖。
- [ ] **Step 5:** Commit：`feat: school-themed test field`

### Task 13: 錯誤處理、效能與交付

**Files:**
- Create: `README.md`
- Modify: `src/app.js`、`src/ui/screens.js`
- Test: `test/browser.test.mjs`

- [ ] **Step 1: 寫會失敗的瀏覽器測試**
  - `模型讀取失敗時顯示原因與重試，重試成功後進入標題`（第一次請求中止）
  - `載入時進度會增加`
  - `WebGL 無法使用時顯示 noWebgl 文字`（以 `?test` 頁面覆寫 `getContext` 回傳 `null`）
  - `WebGL 中斷後自動暫停，恢復後可以繼續`（`WEBGL_lose_context`）
  - `localStorage 無法使用時仍可過關`
  - `放在子目錄 /games/ha/ 也能執行`
- [ ] **Step 2:** 執行，預期 FAIL；實作；再執行，預期 PASS。
- [ ] **Step 3:** 量測效能：以 844×390、像素比 2、CPU 降速 4 倍，連射並跑動 20 秒，記錄每格的 JavaScript 時間中位數與第 95 百分位，目標 95% 低於 8 ms。超過時先減少姿勢計算的重複工作與陰影解析度。數字寫進 README。
- [ ] **Step 4:** README（繁體中文）：需求、素材準備（`ref/` 的位置與模型來源連結、字型）、`convert`／`build`／`dev`／`test`、數值調整（指向 `config.js`）、模型與字型授權，以及「公開部署前先詢問模型作者」。
- [ ] **Step 5:** 從乾淨的 clone 照 README 執行一遍（`REF_DIR` 指向原本的 `ref/`），確認可以遊玩、`npm test` 全部通過。
- [ ] **Step 6:** Commit：`feat: failure handling, performance pass and README`
- [ ] **Step 7: 使用者試玩與手感調整。** 請使用者在電腦和手機上試玩，對照設計文件第 12 節逐項確認。預留一輪調整 `PLAYER`、`GAIT`、`WEAPON`、`FEEL`、`TOUCH`、`CAMERA`，改完重跑測試再 commit：`tune: game feel from playtest`。
