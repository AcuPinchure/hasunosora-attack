# Hasunosora's Attack 第二階段：武器與殭屍 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 玩家在展示場景選一種武器，進測試場打倒 30 隻會追人的殭屍；光劍與球棒的三段連擊要帥氣。

**Architecture:** 沿用第一階段：`src/sim/` 是純規則、吐出事件；`src/render/`、`src/anim/`、聲音與介面讀狀態、回應事件；`src/app.js` 接起來。武器分成三層：節奏（`sim/weapon.js`）、命中（`sim/attack.js`）、演出（`render/weapons.js`、`anim/`）。殭屍由轉檔工具產生精簡模型，每隻是共用幾何的複本。

**Tech Stack:** 原生 JavaScript（ES modules）、three.js 0.188.0、esbuild、`node --test`、puppeteer-core、pngjs；新增開發相依 `meshoptimizer`（減少三角形，只在轉檔時使用，安裝時固定版本）。

**Spec:** `docs/superpowers/specs/2026-12-25-phase-2-weapons-zombies-design.md`

## Global Constraints

- 第一階段計畫的 Global Constraints 全部有效：純前端、不對外請求、`src/sim/` 不可 import three.js 或碰 DOM、數值放 `src/config.js`、註解用繁體中文、`ref/`、`dist/` 與模型不進 git、缺 `ref/` 或 Chrome 時測試略過而非失敗。
- 沒有血液、傷口或嚇人的臉。任何動作從遊戲鏡頭都看不到裙底。
- 按下攻擊的同一格就要看到動作或閃光。
- 介面文字三種語言都要有；改字後執行 `node tools/font.mjs`。
- 武器代號固定為 `pistol shotgun smg rifle saber bat`，順序也以此為準。
- 模型座標慣例：握把在原點，槍管或刀身朝 +Z，上方為 +Y，單位為場景單位。
- 三個 **STOP** 任務必須等使用者同意才能繼續。

## Review Focus

1. **按住滑鼠左鍵時暫停、切換視窗，或在視窗外放開**：回來後衝鋒槍不可自己連射（Task 5）。
2. **幀率很低時的第三擊前衝**：不可穿牆，路上的殭屍不可漏打（Task 5）。
3. **揮刀途中、殭屍倒地途中按重新開始或換武器**：新的一局不留下刀光、煙、殘影或舊武器（Task 8、12）。
4. **被殭屍擠到牆角**：步夢與殭屍都不可被推出場外，仍可擠出去（Task 10）。
5. **展示武器時手機雙指縮放、放開其中一指**：不可跳動，也不觸發網頁縮放（Task 2）。

## 檔案結構

```
src/config.js            COLORS、WEAPONS、MELEE、ZOMBIE、WAVE（取代 WEAPON 的射速與 TARGET）
src/sim/weapon.js        六種武器的節奏：射速、三連發、過熱、連段、預先輸入（重寫）
src/sim/attack.js        子彈、扇形、揮擊的命中判定（由 game.js 移出並擴充）
src/sim/zombies.js       殭屍的追擊、包圍、攻擊、受擊、死亡
src/sim/wave.js          何時、在哪裡補殭屍
src/render/weapons.js    六種武器的模型（取代 pistol.js）
src/render/preview.js    武器展示場景
src/render/trail.js      劍光與殘影
src/render/smoke.js      白煙
src/render/zombie-view.js 殭屍模型的複本與回收（取代 target.js）
src/anim/hold.js         每種武器的待機與射擊手臂姿勢
src/anim/melee.js        光劍與球棒的揮擊姿勢
src/anim/zombie.js       殭屍的走路、攻擊、受擊、倒地姿勢
tools/simplify.mjs       合併貼圖、減少三角形與骨頭
tools/weapons.mjs、weapons-page.js  開發用：檢視武器與換色
```

---

### Task 1: 代表色與六種武器的模型

**Files:** Create `src/render/weapons.js`、`test/weapons-model.test.mjs`；Modify `src/config.js`、`src/anim/hero.js`；Delete `src/render/pistol.js`

**Interfaces:**
- Produces:
  - `COLORS`：角色代號 → 色碼，12 個，值照設計文件第 6 節（代號 `ayumu setsuna ai kasumi shizuku rina kanata emma karin shioriko mia lanzhu`）
  - `WEAPON_IDS`：上述順序的陣列
  - `createWeaponModel(id, color) → { group, muzzle, flash, blade, grip, setColor(color), dispose() }`。`muzzle`、`flash` 只有槍才有，其餘為 `null`；`blade` 只有近戰才有，為 `{ from, to }` 兩個 `Object3D`（刀身的根部與末端）；`grip` 為 `{ right: Object3D, left: Object3D | null }`，`left` 是雙手握時左手的位置

- [ ] **Step 1: 寫失敗的測試**

```js
for (const id of WEAPON_IDS) {
  test(`${id}：依慣例擺放，數值正常，三角形不超過 4000`, …)   // 邊界的 z 長度 > x、y；原點在邊界內；無 NaN
  test(`${id}：換成任何代表色，主色跟著變，其他顏色不變`, …)  // 12 色各建一次，收集頂點色與材質色：恰有對應色出現，白與深色部分相同
}
test('長度比例：手槍 < 衝鋒槍 < 霰彈槍、步槍；光劍、球棒介於 0.8 與 1.15', …)
test('光劍的劍身發光：中心接近白色，外圍為代表色', …)  // 光暈材質 color === 代表色且 toneMapped=false，劍芯亮度 > 0.9
```

- [ ] **Step 2:** `node --test test/weapons-model.test.mjs` → FAIL（找不到 `weapons.js`）
- [ ] **Step 3:** 實作六種模型。要有看近的細節：滑套溝紋、扳機、準星、彈匣、護木、光劍的按鈕與金屬環、球棒的握把纏帶與棒頭圖案。主色取自 `color`，底色白與深灰。手槍沿用現有造型並加細節。光劍依參考圖：白色短柄、細長劍身、兩層光暈。
- [ ] **Step 4:** `hero.js` 改用 `createWeaponModel('pistol', COLORS.ayumu)`，行為不變。跑全部測試 → PASS
- [ ] **Step 5:** 用 `tools/sheet.mjs` 同樣的作法臨時畫出六種武器的側面與斜面，親眼看過，修到輪廓一看就認得
- [ ] **Step 6:** Commit `feat: six weapon models tinted by the character colour`

### Task 2: 選擇武器的展示場景

**Files:** Create `src/render/preview.js`、`test/preview.test.mjs`；Modify `src/flow.js`、`src/save.js`、`src/ui/screens.js`、`src/ui/strings.js`、`src/style.css`、`src/app.js`、`test/open-game.mjs`、`test/flow.test.mjs`、`test/save.test.mjs`、`test/screens.test.mjs`

**Interfaces:**
- Consumes: `createWeaponModel`、`WEAPON_IDS`、`COLORS`
- Produces:
  - `createPreview(renderer) → { show(id, color), update(dt), render(), rotate(dx, dy), zoom(factor), resize(), reset() }`：自己的場景與透視鏡頭，和遊戲共用 `renderer`
  - `createOrbitInput(element, preview) → { enabled, reset() }`：拖曳、滾輪、雙指
  - flow：`levels --play--> weapons --depart--> playing`；`paused`、`downed`、`cleared` 收 `changeWeapon` → `weapons`；`weapons --back-->` 回到開啟它的畫面（同 `settings` 的 `opener`）
  - `save.data.weapon`：預設 `'pistol'`，不認得的值回到預設
  - 字串 `weapon.<id>`、`weapon.<id>.note`、`weapons`、`depart`、`changeWeapon`；名稱照設計文件第 5 節
  - 測試輔助 `play(t, { weapon = 'pistol', ... })`

- [ ] **Step 1: 寫失敗的測試**

```js
// flow
test('選關 → 選武器 → 出發；返回回到選關', …)
test('由暫停開啟選武器，返回仍是暫停；出發才重新開始', …)
test('倒下與過關的選單都能換武器，返回回到原選單', …)
// save
test('記住武器；不認得的武器回到雙槍', …)
// preview（Node，不需 WebGL）
test('拖曳可轉到任何角度；放開 2 秒後由目前角度繼續慢慢自轉，不跳回', …)
test('縮放限制在武器仍完整、不穿過鏡頭的範圍', …)
test('雙指縮放時放開一指，角度與大小不跳動', …)
// screens（瀏覽器）
test('點六種武器：展示的模型、名稱、說明都換掉；重新載入後預選上次的武器', …)
test('選武器時拖曳不會射擊；手機雙指不縮放網頁', …)
test('從暫停進入選武器再返回：血量、位置、殭屍或靶子都沒變', …)
```

既有的「三種語言的每個畫面都放得下」加入 `weapons` 畫面。

- [ ] **Step 2:** 跑上述測試 → FAIL
- [ ] **Step 3:** 實作。左側清單、中央展示台、右下「出發」，窄螢幕時縮小清單而非捲動。說明一行，例：衝鋒槍「按住連射，連射太久會過熱」。在 `weapons` 畫面 `app.js` 只更新與繪製 preview。`depart` 才呼叫 `startLevel()`，並存下武器。這時六種武器進關卡仍以雙槍運作，Task 5 起逐一接上。
- [ ] **Step 4:** `node tools/font.mjs`，`npm run build`，分兩組跑全部測試 → PASS
- [ ] **Step 5:** 截圖 1280×720 與 844×390，六種武器都看過
- [ ] **Step 6:** Commit `feat: weapon select screen with a live 3D preview`

### Task 3: 換色檢視工具（STOP 1）

**Files:** Create `tools/weapons.mjs`、`tools/weapons-page.js`；Modify `package.json`（`"weapons": "node tools/weapons.mjs"`）、`README.md`

**Interfaces:** Consumes `createPreview`、`createOrbitInput`、`COLORS`、`WEAPON_IDS`

- [ ] **Step 1:** 工具在暫存資料夾打包一頁並以 `serve` 開在 `http://127.0.0.1:8082`：左側六種武器、下方 12 個代表色，拖曳旋轉、滾輪縮放；另有「全部並排」模式一次看六種。`PORT` 可用環境變數改。不寫入 `dist/`。
- [ ] **Step 2:** 用 `openPage` 走一遍 6 × 12 種組合，沒有錯誤訊息；存一張總覽圖親眼檢查淺色（Kasumi、Rina）在背景前仍清楚
- [ ] **Step 3:** 確認 `dist/` 裡沒有這個工具的程式。Commit `feat: weapon and colour viewer for development`
- [ ] **Step 4: STOP。** 開啟檢視頁與遊戲，把網址給使用者，請使用者看過六種武器與 12 種顏色。依意見修改模型，重跑 Task 1–2 的測試，**得到使用者同意才繼續**。

### Task 4: 武器的節奏

**Files:** Rewrite `src/sim/weapon.js`、`test/weapon.test.mjs`；Modify `src/config.js`

**Interfaces:**
- Produces:

```js
// config.js
WEAPONS = {
  pistol:  { kind: 'gun',   rate: 6,  damage: 34 },
  shotgun: { kind: 'cone',  rate: 1,  arcDeg: 45, bands: [[2.5, 100], [4.5, 50]] },
  smg:     { kind: 'gun',   rate: 10, damage: 34, holds: true, heat: { limit: 5, cooling: 2 } },
  rifle:   { kind: 'gun',   rate: 8,  damage: 50, burst: 3, rest: 0.5 },
  saber:   { kind: 'melee', … }, bat: { kind: 'melee', … },   // 揮擊的數值見 Task 5
};
MELEE = { gap: 0.5, cancel: 1, cooldown: 2, lock: 0.35 };
BUFFER = 0.5;
```

  - `createWeapon(id) → { step(dt, { presses, held, auto }), status, holdFire(), reset() }`
  - `step` 回傳動作陣列：`{ type: 'shot', hand: 'L' | 'R' }` 或 `{ type: 'swing', step: 1 | 2 | 3 }`。只有雙槍輪流用手，其他槍固定 `'R'`
  - `status = { heat: 0..1, overheated: boolean, wait: 0..1 }`，`wait` 為剩餘冷卻佔該次冷卻的比例，可以攻擊時為 0
  - `holdFire()` 清掉預先輸入；`reset()` 另外清掉三連發、連段、熱度與冷卻

- [ ] **Step 1: 寫失敗的測試**。每項都以 30、60、144 fps 執行

```js
test('雙槍：每秒最多 6 發，按住不連射', …)
test('霰彈槍：每秒 1 發', …)
test('衝鋒槍：按住每秒 10 發；連射 5 秒過熱，2.5 秒內完全不能射，之後仍按著就自動繼續', …)
test('衝鋒槍：射 2 秒停 1 秒，熱度歸零', …)
test('步槍：按一下在 0、0.125、0.25 秒各一發，下一輪最快在 0.75 秒；放開也會打完', …)
test('近戰：0、0.5、1.0 秒為第 1、2、3 擊，3.0 秒才能重新開始', …)
test('近戰：離上一擊超過 1 秒就回到第一擊，且立刻可以揮', …)
test('可攻擊前 0.5 秒內按下會在時間到時出手一次；更早按的不算；多按只記一次', …)
test('觸控拖曳（auto）：六種武器都照自己的節奏連續攻擊，近戰走完整套連段', …)
test('觸控輕點衝鋒槍只打一發', …)
test('holdFire 後預先輸入取消，熱度與冷卻保留；reset 後全部歸零', …)
```

- [ ] **Step 2:** `node --test test/weapon.test.mjs` → FAIL
- [ ] **Step 3:** 實作。沿用現有「多出不到一格的時間留給下一發」的作法，射速才不受幀率影響
- [ ] **Step 4:** 跑測試 → PASS。Commit `feat: fire rates, bursts, overheating and melee combos`

### Task 5: 命中、按住與揮擊

**Files:** Create `src/sim/attack.js`、`test/attack.test.mjs`；Modify `src/sim/game.js`、`src/sim/player.js`、`src/config.js`、`src/input/desktop.js`、`src/input/sticks.js`、`src/input/input.js`、`src/app.js`、相關測試

**Interfaces:**
- Consumes: `createWeapon`
- Produces:

```js
WEAPONS.saber.swings = [
  { damage: 100, hitAt: 0.08, reach: 1.6, arcDeg: 120 },
  { damage: 100, hitAt: 0.08, reach: 1.6, arcDeg: 120 },
  { damage: 100, hitAt: 0.12, until: 0.3, reach: 1.6, arcDeg: 360, dash: { from: 0.04, to: 0.24, distance: 1.5 } } ];
WEAPONS.bat.swings = [
  { damage: 50, hitAt: 0.12, reach: 1.6, arcDeg: 120, knock: 0.8 },
  { damage: 50, hitAt: 0.12, reach: 2.1, arcDeg: 120, knock: 0.8 },
  { damage: 100, hitAt: 0.14, until: 0.3, reach: 1.6, arcDeg: 120, launch: 3, dash: { from: 0.04, to: 0.24, distance: 1.5 } } ];
```

  - `createGame({ weapon = 'pistol', random = Math.random } = {})`；`game.weapon`（代號）、`game.status`
  - 敵人的共同形狀 `{ id, x, z, r, hp, state }`。`attack.js` 只依賴它：`createAttacks({ weapon, arena, enemies(), strike(enemy, blow), emit })`，`blow = { damage, heading, knock, launch }`；活著＝`hp > 0`
  - 輸入多一個欄位 `held`（滑鼠左鍵或空白鍵按著）；觸控為 `false`
  - `player.swing`：`null` 或 `{ step, time, heading }`，揮擊開始後保留到 0.5 秒（第三擊 0.8 秒）或下一擊開始，供動畫使用
  - 事件：`shot { hand }`、`blast { heading }`（霰彈槍）、`swing { step, heading }`、`hit { enemy, x, z, heading, killed, step }`（槍的 `step` 為 `undefined`）、`overheat`、`cooled`
  - 靶子暫時保留，改為 `hp: 100`，倒下後恢復滿血；Task 10 移除

- [ ] **Step 1: 寫失敗的測試**

```js
test('TTK：從第一下命中到血量歸零', …)
// pistol 0.333、shotgun 近 0 遠 1.0、smg 0.2、rifle 0.125、saber 0、bat 0.5，各容許 1/60 秒
test('霰彈槍：22 度內全中且不互相遮擋，23 度外與 4.5 單位外不中', …)
test('子彈打死第一個後，下一發飛向後面的', …)
test('揮擊：範圍內全部命中，每一擊每人只受傷一次；貼身的一定打得到', …)
test('前兩擊的 0.35 秒內不能移動，方向不變；之後可以走', …)
test('第三擊前衝 1.5 單位、0.2 秒；撞牆停在場內', …)
test('一格 0.1 秒時，第三擊路上的敵人仍全部命中', …)   // Review Focus 2
test('光劍第三擊打得到背後；球棒第三擊打不到背後', …)
test('球棒：1.55 單位處的敵人退 0.8 後，第二擊仍打得到', …)
test('揮擊中受傷，動作與命中不中斷；倒下則取消', …)
// input
test('按住左鍵或空白鍵 held 為 true，兩者都放開才為 false', …)
test('按住時切換視窗、暫停、在視窗外放開：held 回到 false', …)   // Review Focus 1
```

瀏覽器測試：按住左鍵 1 秒，衝鋒槍打出 10 ± 1 發、雙槍 1 發；暫停再繼續後不再射擊。

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 實作。`game.js` 的 `sweep`、子彈移到 `attack.js`。揮擊開始時面向取自當下的瞄準，0.35 秒內不更新 `player.aim`。第三擊的判定在 `hitAt`–`until` 之間每個小步都檢查，前衝經過的起點也算。
- [ ] **Step 4:** 改寫原本依賴 8 RPS、3 發倒的測試為新數值。跑全部測試 → PASS
- [ ] **Step 5:** Commit `feat: cones, swings, dashes and held fire`

### Task 6: 拿法與射擊姿勢

**Files:** Create `src/anim/hold.js`；Modify `src/anim/hero.js`、`src/anim/locomotion.js`、`src/anim/acts.js`、`src/app.js`、`tools/sheet.mjs`、`tools/sheet-page.js`、`test/hero.test.mjs`、`test/acts.test.mjs`

**Interfaces:**
- Produces:
  - `HOLDS[id] = { idle, aim }`，格式同 `setArms` 的左右兩組角度 `[left, right]`
  - `holdWeapon(bones, id, { lean, raised, swing })` 取代 `holdGuns`
  - `createHero(mesh, { color })`；`hero.equip(id)` 換武器並移除舊模型；`hero.muzzle(hand)` 對六種武器都有效（近戰回傳刀身末端）
  - `WEAPONS[id].muzzleAhead`：量測值，取代 `WEAPON.muzzleAhead`；`WEAPON.muzzleHeight` 維持 0.73，各槍的瞄準姿勢要配合它
  - `tools/sheet.mjs` 選項加 `"weapon": "<id>"`

- [ ] **Step 1: 寫失敗的測試**（六種武器各跑一次，用真實模型，缺檔時略過）

```js
test(`${id}：待機與跑步時不碰到頭髮，也不擋住臉`, …)   // 沿用雙槍現有的頭髮檢查；從鏡頭看，武器不蓋住眼睛的頂點
test(`${gun}：開火同一格槍管指向瞄準方向（誤差 < 2 度），槍口高度 0.73 ± 0.05`, …)
test(`${gun}：停火 0.8 秒後收回，過程連續`, …)
test(`${id}：雙手握的武器，左手離 grip.left 不超過 0.06；做不到的改單手並在 HOLDS 註明`, …)
test('equip 兩次後，手上只有一把新武器', …)
```

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 以第一階段搜尋角度的方法找出姿勢：長槍斜抱胸前、槍口朝上；光劍斜指地面；球棒扛在肩上；雙槍不變。後座力依武器分級，放 `WEAPONS[id].recoil`。出場、倒下、慶祝也用各武器的待機姿勢銜接。
- [ ] **Step 4:** 產生六種武器的 idle、run、spawn、down、cheer 總表，全部看過：不穿模、不擋臉
- [ ] **Step 5:** 跑全部測試 → PASS。Commit `feat: idle and firing poses for every weapon`

### Task 7: 光劍與球棒的揮擊動作

**Files:** Create `src/anim/melee.js`、`test/melee.test.mjs`；Modify `src/anim/hero.js`、`src/anim/pose.js`（`blendPose` 帶 `turn`）、`tools/sheet-page.js`

**Interfaces:**
- Consumes: `player.swing`、`createWeaponModel(...).blade`
- Produces:
  - `swing(id, step, t, { body, twist }) → Pose`，另有 `turn`：整個人相對於瞄準方向轉的角度，由 `hero.js` 加到 `group.rotation.y`
  - `hero.blade() → { from, to }`：刀身兩端目前的世界座標
  - `hero.update(player, dt, lag = 0)`：揮擊姿勢取 `swing.time - lag`，供命中停頓使用
  - `tools/sheet.mjs swing out.png '{"weapon":"saber","step":3}'`

- [ ] **Step 1: 寫失敗的測試**

```js
for (const id of ['saber', 'bat']) for (const step of [1, 2, 3]) {
  test(`${id} 第 ${step} 擊：按下後第一格刀身末端就明顯移動（> 0.05 單位）`, …)
  test(`${id} 第 ${step} 擊：hitAt 時刀身在前方，掃過的角度 ≥ 判定角度的 80%`, …)
  test(`${id} 第 ${step} 擊：由待機、跑步、上一擊接入，以及收招回待機，骨頭都不突然跳動`, …)
  test(`${id} 第 ${step} 擊：裙子從各方向都蓋得住，刀不穿過頭與身體，鞋子不陷進地板`, …)
}
test('第一擊由右上到左下，第二擊由左下到右上，第三擊整個人轉滿一圈', …)
test('全身都有參與：每一擊的腰、頭、兩腳、身體高度都有變化', …)
test('光劍與球棒的揮擊曲線不同：球棒的收尾較長、身體壓得較低', …)
```

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 實作。以關鍵姿勢加上各自的時間曲線：揮出極快（命中前的 0.08–0.14 秒走完大半圈），之後過頭一點再停住，停格約 0.15 秒。第一擊踏步沉身，第二擊順勢轉腰，第三擊旋身橫斬、滑步收招。光劍收招時手腕轉一圈劍花；球棒收在肩後，像剛打出全壘打。
- [ ] **Step 4:** 產生六張連續動作總表，逐格看輪廓。姿勢不夠誇張、看不出方向的就重調，直到單看一格也像 RPG 的招式圖
- [ ] **Step 5:** 跑全部測試 → PASS。Commit `feat: three-step combo animations for the saber and the bat`

### Task 8: 近戰特效、停頓、聲音與冷卻圓弧（STOP 2）

**Files:** Create `src/render/trail.js`、`test/trail.test.mjs`；Modify `src/render/effects.js`、`src/render/marker.js`、`src/audio.js`、`src/config.js`、`src/app.js`、`test/effects.test.mjs`、`test/audio.test.mjs`、`test/browser.test.mjs`

**Interfaces:**
- Consumes: `hero.blade()`、`game.status`、Task 5 的事件
- Produces:
  - `createTrail(scene, color) → { sample({ from, to }), update(dt), reset() }`：刀光帶。同一格內刀身轉超過 15 度時補插值，低幀率也是圓弧
  - `createGhosts(scene, mesh) → { drop(), update(dt), reset() }`：第三擊的殘影，最多 4 個，單色半透明
  - `effects.ring(at, color, strength)`：球棒的衝擊波；`effects.slash(at, heading, color)`：光劍的命中閃光
  - `createHitStop() → { hit(seconds), update(dt), lag }`：停頓時 `lag` 增加，結束後在 0.12 秒內平順追回 0；規則的時間不受影響
  - `marker.update(player, status)`：熱度或 `wait` 的圓弧，都為 0 時隱藏
  - 音效 `saberSwing saberHit batSwing batHit finisher overheat`

- [ ] **Step 1: 寫失敗的測試**

```js
test('刀光在 30 fps 時仍是平滑的圓弧，0.3 秒內消失', …)
test('停頓：lag 先增加再追回 0，不為負；期間規則照常前進，連段的時間不變', …)
test('連續命中很多次，停頓總和不超過每一擊的上限（前兩擊 0.06、第三擊 0.12 秒）', …)
test('圓弧顯示熱度與剩餘冷卻，過熱時變色', …)
test('reset 後刀光、殘影、衝擊波全部消失', …)   // Review Focus 3
test('連續揮擊 60 秒，場景物件數量不增加', …)
// 瀏覽器
test('揮到第三擊的途中按重新開始並換成雙槍：沒有刀光殘留，手上是雙槍', …)
```

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 實作並接上 `app.js`。球棒震動比光劍重；全部乘上「畫面震動」設定。
- [ ] **Step 4:** 在遊戲裡擷取兩種武器三擊的連續畫面，親眼確認劍光、停頓與殘影
- [ ] **Step 5:** 跑全部測試 → PASS。Commit `feat: blade trails, hit-stop, shockwaves and cooldown arc`
- [ ] **Step 6: STOP。** 開伺服器給使用者試玩光劍與球棒（目標仍是靶子），依意見調整，**得到同意才繼續**。

### Task 9: 精簡版殭屍模型

**Files:** Create `tools/simplify.mjs`、`test/simplify.test.mjs`；Modify `tools/convert.mjs`、`tools/build.mjs`、`tools/sheet*.js`、`package.json`、`test/convert.test.mjs`

**Interfaces:**
- Produces:
  - `HASU`：10 筆 `{ id, file }`，代號 `hime megumi kaho kosuzu ginko sayaka sachi rurino kozue tsuzuri`
  - `simplifyCharacter(char, { triangles = 5000 }) → char`：輸入與輸出都是 `encodeChar` 的資料格式
  - `npm run convert` 一次轉 11 個；打包時 `__MODELS__ = { ayumu: { url, size }, zombies: [{ id, url, size }] }` 取代 `__MODEL__`；缺任何一個時 `build` 說明缺哪個

- [ ] **Step 1: 寫失敗的測試**

```js
test('合成的小模型：超出 0..1 的 UV 合併到貼圖集後，取到的顏色不變', …)
test('手指的權重併入手腕，總和仍為 1', …)
for (const { id } of HASU) test(`${id}：≤ 5000 三角形、≤ 2 組材質、骨頭與 11 種表情齊全、高度差 < 1%`, …)
test('10 個檔案壓縮後合計 ≤ 2.5 MB', …)
```

- [ ] **Step 2:** `npm install --save-dev --save-exact meshoptimizer`；跑測試 → FAIL
- [ ] **Step 3:** 實作：貼圖合成一張（最大 1024²，重複的 UV 先展開或逐面平移），分不透明與透明兩組；手指骨頭併入手腕；以帶屬性的簡化減面，臉與眼睛的頂點鎖住，額度主要從頭髮內側、鞋子、衣服皺褶扣；表情的位移跟著對應到留下的頂點。
- [ ] **Step 4:** 畫出 10 位的原版與精簡版對照（遊戲大小與 3 倍大），逐一確認臉、髮型、制服沒有破損；有問題就調整額度。5000 做不到又不破損的，記為 ruling，上限放寬到 6500
- [ ] **Step 5:** 跑全部測試 → PASS。Commit `feat: simplified Hasunosora models`

### Task 10: 殭屍的規則與補兵

**Files:** Create `src/sim/zombies.js`、`src/sim/wave.js`、`test/zombies.test.mjs`、`test/wave.test.mjs`；Modify `src/sim/game.js`、`src/sim/player.js`、`src/sim/arena.js`、`src/config.js`、`test/game.test.mjs`、`test/player.test.mjs`

**Interfaces:**
- Produces:

```js
ZOMBIE = { hp: 100, speed: 1.2, radius: 0.3, damage: 10, reach: 0.9, arcDeg: 120, windup: 0.5, interval: 1.2,
           stagger: 0.15, appear: 0.4, fall: 0.6, vanish: 0.3, flight: 0.5 };
WAVE = { first: 6, firstDistance: 7, distance: 6, every: 0.6, most: 12, goal: 30 };
PLAYER.mercy = 0.4; PLAYER.shove = 1 / 3;
```

  - `createZombies({ arena, random, models }) → { list, add({ x, z }), step(dt, { player, hunting }), strike(zombie, blow), clear() }`
  - 殭屍 `{ id, model, seed, x, z, r, heading, hp, state, stateTime, launched }`，`state`：`appear walk attack stagger dying idle`。`dying` 滿 `fall`（打飛的再加 `flight`）後發出 `poof`，再過 `vanish` 秒移除
  - `createWave({ random }) → { step(dt, { alive, player, arena }) → [{ x, z }], restart() }`
  - 事件：`appear { id }`、`windup { id }`、`die { id, heading, launched }`、`poof { x, z }`、`hurt { from }`
  - `game.zombies`（清單）取代 `game.targets`；`game.progress = { done, total: 30 }`

- [ ] **Step 1: 寫失敗的測試**（亂數用固定種子）

```js
test('一隻殭屍走到身邊，舉手 0.5 秒後扣 10，之後每 1.2 秒一次', …)
test('舉手時跑開就不扣血；中彈會中斷舉手並頓 0.15 秒', …)
test('8 隻從同一側來，10 秒後分布的角度超過 180 度，彼此不重疊', …)
test('12 隻圍住時：受傷至少相隔 0.4 秒，滿血撐 ≥ 3.6 秒', …)
test('12 隻圍住時一直往外走，3 秒內擠出包圍', …)
test('在牆角被圍：步夢與殭屍都在場內，沒有 NaN，仍能擠出', …)   // Review Focus 4
test('沿著一隻殭屍斜走會滑過去', …)
test('血量歸零立刻不擋路、不擋子彈、不攻擊；0.6 秒後 poof，再 0.3 秒移除', …)
test('球棒打退 0.8，不會退出牆外；第三擊打飛 3 單位', …)
test('光劍不擊退', …)
test('開場 6 隻且 ≥ 7 單位；之後由場邊補，≥ 6 單位、間隔 ≥ 0.6 秒、同時 ≤ 12，倒地的不算', …)
test('10 種模型都會出現；場上有沒用到的模型時不重複', …)
test('第 30 隻倒下時過關一次，其餘同時 poof；慶祝時不受傷', …)
test('留下來練習：血量補滿，殭屍持續出現，不再過關', …)
test('步夢倒下後殭屍停在原地，之後打死的不算過關', …)
test('測試按鈕的傷害不受 0.4 秒限制', …)
```

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 實作。步夢碰到殭屍時，往殭屍方向的速度乘 `shove`，切線方向不變；殭屍再被推離步夢與彼此，最後一律限制在場內。包圍：前面被同伴擋住時往空的一側繞。刪除靶子的規則。
- [ ] **Step 4:** 跑 `src/sim` 相關測試 → PASS。這時畫面仍用靶子的程式會失敗，與 Task 12 之間的過渡由 `app.js` 暫時略過靶子
- [ ] **Step 5:** Commit `feat: zombies that hunt, surround, claw and die`

### Task 11: 殭屍的動作

**Files:** Create `src/anim/zombie.js`、`test/zombie-anim.test.mjs`；Modify `src/anim/face.js`、`tools/sheet-page.js`

**Interfaces:**
- Produces:
  - `createZombieActor(mesh) → { group, bind(zombie), update(zombie, dt), hit(heading) }`
  - `tools/sheet.mjs zombie out.png '{"model":"kaho","state":"dying"}'`，`state` 為 `walk attack stagger dying launched`

- [ ] **Step 1: 寫失敗的測試**

```js
for (const { id } of HASU) {
  test(`${id}：走路、攻擊、受擊、倒地、打飛，裙子從遊戲鏡頭都蓋得住`, …)   // 8 個朝向
  test(`${id}：倒地後身體貼地，不陷進地板也不浮空`, …)
}
test('走路時雙手前伸、著地的腳不滑動', …)
test('不同 seed 的節奏、歪頭與手的高度不同', …)
test('攻擊的手在 0.5 秒時伸到最前', …)
test('狀態切換時骨頭不突然跳動', …)
test('表情：攻擊張嘴、中彈驚訝、死亡閉眼；加總不超過 1', …)
```

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 實作，沿用 `applyPose`、`measureBody`、裙子與頭髮的計算；不使用 `sway`，以節省運算。死亡往後倒。裙子蓋不住時依序嘗試：固定裙襬、改成側倒、跪倒；採用後兩者要記為 ruling 並告訴使用者
- [ ] **Step 4:** 產生 10 位的五種動作總表，全部看過
- [ ] **Step 5:** 跑測試 → PASS。Commit `feat: zombie walk, claw, stagger and fall`

### Task 12: 殭屍進場

**Files:** Create `src/render/zombie-view.js`、`src/render/smoke.js`、`test/zombie-view.test.mjs`；Modify `src/app.js`、`src/render/character.js`、`src/ui/strings.js`、`src/ui/hud.js`、`src/audio.js`、瀏覽器與失敗處理測試；Delete `src/render/target.js`

**Interfaces:**
- Consumes: `createZombieActor`、`__MODELS__`、Task 10 的事件
- Produces:
  - `createCharacterMesh` 的複本多 `setFlash(0..1)`（閃白）；`setOpacity` 維持
  - `createZombieViews(scene, meshes) → { sync(list, dt, lag), hit(id, heading), reset(), count }`：依 `model` 重複使用複本
  - `createSmoke(scene) → { puff(at, size), update(dt), reset(), alive() }`：白色圓滾的卡通煙，實例化，最多 160 顆
  - 音效 `zombieHit zombieDie poof claw`；字串 `goal` 改為「打倒殭屍 {done} / {total}」等三種語言；製作名單的模型標註涵蓋蓮之空

- [ ] **Step 1: 寫失敗的測試**

```js
test('連續 200 隻出現又死亡：複本不超過 24 個，場景物件不再增加', …)
test('死亡：先倒地，0.6 秒時噴煙並淡出，最後回收；回收後再出現時不透明、表情與姿勢重置', …)
test('命中停頓時殭屍的畫面停住，之後追上規則的位置', …)
// 瀏覽器
test('打倒 30 隻過關，重新載入後選關顯示已過關', …)
test('殭屍倒地途中重新開始：沒有殘留的煙與殭屍', …)   // Review Focus 3
test('任何一個殭屍模型讀取失敗：顯示原因與重試，重試後成功', …)
test('載入進度涵蓋 11 個檔案，只增不減，最後 100', …)
```

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 實作。11 個檔案同時下載、進度合計。選關縮圖改拍有殭屍的畫面。把其餘用到靶子的測試改成殭屍。執行 `node tools/font.mjs`
- [ ] **Step 4:** 用六種武器各玩一段並截圖，檢查出現、包圍、受擊、打飛、白煙
- [ ] **Step 5:** 跑全部測試 → PASS。Commit `feat: zombies on the test field, vanishing in white smoke`

### Task 13: 槍的份量

**Files:** Modify `src/render/effects.js`、`src/audio.js`、`src/config.js`、`src/app.js`、`src/anim/hero.js`、`test/effects.test.mjs`、`test/audio.test.mjs`

**Interfaces:** Produces `WEAPONS[id].feel = { shake, flash, tracer, shell, recoil }`；音效 `shotgunShot smgShot rifleShot pump`；`effects.blast(at, heading)`

- [ ] **Step 1: 寫失敗的測試**

```js
test('震動、閃光、後座力：霰彈槍 > 步槍 > 雙槍 ≥ 衝鋒槍', …)
test('霰彈槍的彈丸鋪滿 45 度，飛到 4.5 單位為止', …)
test('衝鋒槍每秒 10 發持續 5 秒：聲音不超過 24 個、不爆音，特效物件不增加', …)
test('過熱時槍口冒白煙，冷卻完停止', …)
```

- [ ] **Step 2:** 跑測試 → FAIL
- [ ] **Step 3:** 實作。霰彈槍開火後有拉滑套的動作與聲音，在 1 秒間隔內完成；曳光彈帶一點代表色
- [ ] **Step 4:** 跑全部測試 → PASS。Commit `feat: give each gun its own weight`

### Task 14: 效能、文件與總檢查（STOP 3）

**Files:** Modify `README.md`、`test/browser.test.mjs`；必要時各繪製檔

- [ ] **Step 1:** 寫測試：12 隻殭屍在場時，每隻含影子的繪製 ≤ 4 次，總繪製 ≤ 130 次
- [ ] **Step 2:** 量測 12 隻在場、連續攻擊、CPU 放慢 4 倍時每格的 JS 時間，目標中位數 ≤ 6 ms、p95 ≤ 10 ms。未達成時依序：畫面外的殭屍隔格更新、快取頭髮與裙子的計算、縮小陰影貼圖
- [ ] **Step 3:** 更新 README（轉檔、`npm run weapons`、六種武器的操作、數值在哪裡改）
- [ ] **Step 4:** 逐條核對設計文件第 11 節；在新的 clone 依 README 執行一次；確認 git 裡沒有模型、`ref/`、`dist/`
- [ ] **Step 5:** 分兩組跑全部測試 → PASS。Commit `feat: performance pass and README for phase 2`
- [ ] **Step 6:** 完成整個分支的審查與修正
- [ ] **Step 7: STOP。** 開伺服器（問過再開放區域網路）給使用者在電腦與手機試玩，依意見調整。合併前先問使用者。
