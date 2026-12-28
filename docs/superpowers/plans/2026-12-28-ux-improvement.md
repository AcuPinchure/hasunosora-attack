# 介面與操作體驗改善 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成設計文件的八項介面與操作改善。

**Architecture:** 規則（`src/sim`）只多一個「教學中」狀態與屬性計算；教學的進度是不碰 DOM 的狀態機，畫面另外疊在 HUD 上。輪廓由武器幾何投影成 2D 圖，當作 CSS mask 填色。

**Tech Stack:** three.js 0.188、原生 JS／CSS、esbuild、node:test、puppeteer-core。

**Spec:** `docs/superpowers/specs/2026-12-28-ux-improvement-design.md`

## Global Constraints

- 只用 `main_menu_select.mp3`；程式不讀 `ref/`；素材與 `dist/` 不進 git。
- 不改武器與殭屍的數值、大招動畫與施放中的表情。
- 日、英、繁中的 key 與參數相同；改 `strings.js` 後執行 `node tools/font.mjs`，字型小於 120 KB。
- 最小畫面為橫向 568×320 觸控。遮罩為 `#2d4379`、不透明度約 0.45。
- 註解用繁體中文，風格與現有程式一致。
- 測試分成不需瀏覽器與需要瀏覽器的兩組，同時執行。

## Review Focus

1. 手指從按鈕上開始拖曳捲動：清單會捲，按鈕不會被按下（Task 1）。
2. 沒有音效檔、下載或解碼失敗：改播合成音，沒有錯誤（Task 2）。
3. 選定動畫中連點、按 Esc、WebGL 中斷：只換一次頁，或留在原頁且可以再按（Task 3）。
4. 教學途中暫停、重新開始、離開，包括大招進行中：回到同一步或從頭開始，不留下遮罩（Task 7）。
5. 教學途中由鍵盤換成觸控：文字與挖空跟著換，進度保留（Task 7）。

---

### Task 1: 關卡排版與捲動

**Files:** Modify `src/ui/screens.js`、`src/style.css`；Test `test/screens.test.mjs`

- [ ] 測試「關卡：上排三關、下排試煉」：三張 `[data-level]` 的 top 相同，`trial` 的 top 大於它們的 bottom，左右邊界與上排對齊（誤差 1px）。
- [ ] 測試「568×320 觸控：每一頁都捲得到最上與最下」：標題、關卡、設定、製作名單、暫停、倒下，捲到底後最後一顆按鈕完整在畫面內，捲到頂後第一個元素也是；選角、選武器的「返回」「下一步」不必捲就在畫面內。
- [ ] 測試「從按鈕上拖曳會捲動而不會按下」：以 CDP 觸控事件在選角名單拖曳，`scrollTop` 增加，角色不變。
- [ ] 確認測試失敗，實作：`.screen` 用 `overflow-y: auto` 與 `place-items: safe center`；`.rack`、`.about` 為 `overflow-y: auto; min-height: 0; touch-action: pan-y; overscroll-behavior: contain`。換畫面時回到頂端，同一頁重畫時保留捲動位置。
- [ ] 測試通過，提交。

### Task 2: 選單音效

**Files:** Modify `tools/build.mjs`、`src/audio.js`、`src/app.js`、`game_assets/README.md`；Test `test/audio.test.mjs`、`test/touch.test.mjs`

**Interfaces:** Produces `audio.load(name: string, bytes: Promise<ArrayBuffer>)`：解鎖後解碼，成功就取代同名的聲音；`SOUNDS.select` 為後備的合成音（與 `button` 相同），取代 `button`。建置常數 `__SOUNDS__: { select?: string }` 為網址。

- [ ] 單元測試：`load` 成功後 `play('select')` 用解碼的 buffer；下載或解碼被拒絕時播放合成音且沒有未處理的錯誤；解鎖前後呼叫 `load` 都有效。
- [ ] 瀏覽器測試：標題、關卡、角色、武器、暫停鈕各播一次 `select`；設定裡每一種選項都不播放任何聲音；設定的「返回」播放一次。
- [ ] 複製 mp3 到 `game_assets/sound/`；`build()` 以 sha256 前 8 碼命名放進 `dist/assets/`，沒有檔案時 `__SOUNDS__` 為 `{}`。確認 `deploy/pack.sh` 會帶上。
- [ ] `applySetting` 只有 `character`、`weapon` 與標題上的 `fullscreen` 播放。測試通過，提交。

### Task 3: 選定的動畫

**Files:** Create `src/render/confirm.js`；Modify `src/render/preview.js`、`src/render/showcase.js`、`src/app.js`、`src/ui/screens.js`、`src/anim/face.js`；Test `test/confirm.test.mjs`、`test/preview.test.mjs`、`test/characters.test.mjs`

**Interfaces:** Produces `createConfirm()` → `{ start(), reset(), active, angle, update(dt): boolean }`，`angle` 由 0 到 2π，`update` 只在滿 1.0 秒的那一次回傳 true。`preview` 與 `showcase` 各有 `confirm()`、`confirming`，`update(dt)` 回傳是否剛完成。`screens.lock(on: boolean)`。`FACES.smile`、`FACES.grin` 為展示用的表情。

- [ ] 單元測試：0.25 秒時轉了一半，0.5 秒為 2π，0.99 秒未完成，1.0 秒完成一次，之後為 false；大步 `dt` 也只完成一次。武器轉完後方向與開始時相同。
- [ ] 瀏覽器測試：按「下一步」後 0.7 秒仍在選角頁、約 1 秒後進入選武器；其間連點與 Esc 沒有作用；`stage` 中斷時出擊留在原頁，恢復後可再出擊；換人時 `cast` 一直是 null。
- [ ] 實作，截圖調整 🙂 與 😄，測試通過，提交。

### Task 4: 武器屬性

**Files:** Create `src/sim/stats.js`；Modify `src/ui/screens.js`、`src/ui/strings.js`、`src/style.css`；Test `test/stats.test.mjs`、`test/screens.test.mjs`

**Interfaces:** Produces `statsOf(id)` → `{ damage, rate, knock, reach }`，每項為 `{ value, share }`，`share` 為 0..1。

- [ ] 單元測試，`value` 依設計文件第 5 節的表：傷害 34/100/34/50/100/50、攻速（四捨五入，誤差 3）240/60/342/254/60/60、擊退 0/0/0/0/0/3、距離 8/4.5/8/8/1.6/2.1；`share` 都在 0..1，衝鋒槍的攻速為 1。
- [ ] 實作：攻速以 `createWeapon` 按住 300 秒模擬，結果記住不重算。說明框為四條 `role="meter"` 與備註；`weapon.pistol.note`、`weapon.shotgun.note` 移除。
- [ ] 更新字型，測試通過，提交。

### Task 5: 戰鬥中的武器輪廓

**Files:** Create `src/ui/silhouette.js`、`src/ui/gauge.js`；Modify `src/ui/hud.js`、`src/style.css`、`src/app.js`、`src/ui/strings.js`；Test `test/gauge.test.mjs`、`test/browser.test.mjs`

**Interfaces:** Produces `silhouetteOf(id)` → `{ fill, line, aspect }`（兩張 data URL，槍口朝右）；`fillOf(status)` → `max(heat, wait)`；HUD 的 `.gauge` 元素，`dataset.weapon`、`--share`、`.hot`。

- [ ] 單元測試 `fillOf`；瀏覽器測試：衝鋒槍連射時 `--share` 與 `marker.arc.share` 相同，過熱時顯示「過熱」、冷卻完消失；六種武器的輪廓都不是空的且在暫停鈕下方；換角色時顏色跟著換；米雅大招時為 `bat`。
- [ ] 實作：把模型各網格的三角形投影到 (z, y) 畫滿成 `fill`，往外加粗成 `line`（白邊、深藍框）。不使用 WebGL。
- [ ] 截圖看六種武器，看不清楚的改手繪。測試通過，提交。

### Task 6: 戰鬥中的表情

**Files:** Modify `src/config.js`、`tools/convert.mjs`、`src/anim/face.js`、`src/anim/hero.js`；Test `test/acts.test.mjs`、`test/convert.test.mjs`、`test/hero.test.mjs`

**Interfaces:** `MORPHS.glare = '睨み'`、`MORPHS.cross = ['ＸＸ', 'XX']`；值為陣列時取第一個找得到的名稱。

- [ ] 單元測試：22 位都轉得出 `cross` 與 `glare`；`down` 一開始 `cross` 為 1 且 `blink` 為 0；受傷時 `hau` 大於 0.8、`mouthA` 與 `mouthO` 為 0，優先於攻擊；攻擊時 `angry` 為 1 且 `0 < mouthA < 0.5`；待機仍為 `smile: 0.4`；會閉眼的表情加起來不超過 1。
- [ ] 單元測試：霰彈槍每秒一發時，兩發之間 `angry` 不中斷；停火超過 `raised` 後恢復。
- [ ] 執行 `npm run convert`，截圖 12 位 × 4 種表情並調整。測試通過，提交。

### Task 7: 操作教學

**Files:** Create `src/tutorial.js`、`src/ui/tutorial-view.js`；Modify `src/sim/game.js`、`src/save.js`、`src/app.js`、`src/ui/screens.js`、`src/ui/strings.js`、`src/style.css`、`test/open-game.mjs`；Test `test/tutorial.test.mjs`、`test/tutorial-browser.test.mjs`、`test/game.test.mjs`、`test/save.test.mjs`

**Interfaces:**
- `createGame({ training = false })`；`game.training`；`game.begin()` 中止大招、集氣歸零、血量全滿並開始出殭屍。
- `createTutorial()` → `{ step, index, met, finished, update(dt, { player, events, busy }), next() }`，`step` 依序為 `move aim health power weapon pause`；`busy` 為大招動畫或施放中。
- `createTutorialView(root, { i18n, onNext, onSkip })` → `{ show({ step, index, met, mode, weapon }), place(rects), hide(), never }`，`rects` 為 `{ x, y, width, height, round }` 的陣列。
- `save.data.tutorial`：`'on' | 'off'`，預設 `'on'`。

- [ ] 規則測試：`training` 時 60 秒沒有殭屍、`hurt()` 沒有作用；`begin()` 後下一步出現 `WAVE.first` 隻，集氣 0、血量 100、大招已結束。
- [ ] 狀態機測試：走 2 單位、轉 45 度加攻擊 3 次（三連發算 1 次）才前進；近戰的 `swing` 也算；達成後 0.5 秒才換步；大招要發動過且 `busy` 結束；說明步驟只由 `next()` 前進，操作步驟不受 `next()` 影響。
- [ ] 瀏覽器測試：鍵鼠與觸控各走完整套；跳過；勾選與不勾選的存檔結果；暫停再繼續留在同一步；教學中重新開始由第一步開始；「再來一次」不出現；中途換操作方式；568×320 三語言下卡片與底部按鈕不互相重疊，也不蓋住搖桿、★ 與挖空的元素；空白鍵不會按到按鈕。
- [ ] 12 位的大招在沒有殭屍時都能完成教學，沒有錯誤。
- [ ] 實作。遮罩為一個 `fill-rule: evenodd` 的 SVG path，`pointer-events: none`。`play()` 輔助函式先存 `tutorial: 'off'`。
- [ ] 更新字型，測試通過，提交。

### Task 8: 整體確認

- [ ] README 補上教學、武器輪廓與音效檔。
- [ ] 568×320、667×375、844×390 觸控與 1280×720 桌面，截圖檢查每個畫面與每個教學步驟。
- [ ] 全部測試通過；以一位新的審查者檢查整個分支，修正問題後提交。
