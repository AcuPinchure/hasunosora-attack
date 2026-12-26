# 蓮之空的攻擊（Hasunosora's Attack）

LoveLive! 粉絲自製的 2.5D 網頁射擊遊戲，用電腦或手機的瀏覽器就能玩。非商用，與官方無關。

目前完成前兩個階段：上原步夢、六種武器，以及「測試場」裡由蓮之空 10 位成員扮演的殭屍，打倒 30 隻過關。大招、其他可操作的角色與正式關卡還沒有做。

沒有血腥表現：殭屍倒地後化成白煙消失。

## 操作

| | 鍵盤滑鼠 | 觸控（橫向） |
|---|---|---|
| 移動 | WASD | 左半邊拖曳 |
| 瞄準 | 滑鼠 | 右半邊拖曳，會自動連續攻擊 |
| 攻擊 | 左鍵或空白鍵 | 右半邊輕點，朝目前的面向攻擊一次 |
| 暫停 | Esc | 右上角的按鈕 |

用鍵盤時觸控按鈕會隱藏，碰一下螢幕又會出現。

跑不順時，到「設定」調低解析度，或關掉影子。觸控裝置可以從標題或設定進入全螢幕；iPhone 請用「分享」→「加入主畫面」，再從主畫面開啟。

| 武器 | 電腦的操作 | 特色 |
|---|---|---|
| 雙槍 | 按一下一發 | 左右輪流，每秒最多 4 發，三發打倒 |
| 霰彈槍 | 按一下一發 | 每秒一發，前方 45 度全部命中，近距離一發打倒 |
| 衝鋒槍 | 按住連射 | 每秒 10 發，連射 2.5 秒會過熱，要等冷卻完 |
| 突擊步槍 | 按一下三連發 | 兩發打倒 |
| 繚亂螢光棒 | 按一下揮一次 | 三段連擊，每一下都打倒；第三擊前衝旋身，之後冷卻 2 秒 |
| 球棒 | 按一下揮一次 | 兩下打倒並擊退；第三擊把前方全部打飛，之後冷卻 2 秒 |

武器在進入關卡前選擇，暫停、倒下與過關的選單也可以換。

## 第一次準備

需要 Node.js 22 以上。執行測試另外需要 Google Chrome。

1. 從[模型作者的頁面](https://www.deviantart.com/mmdblackcat/art/.%3AMMD-x-Love-Live%3A.-Rummy-Nijigasaki-DOWNLOAD-1003783615)下載模型，解壓縮到 `ref/`。同一位作者的蓮之空模型也要準備。貼圖和 `.pmd` 要放在同一層：

   ```
   ref/D-Nijigasaki/Uehara Ayumu.pmd …
   ref/D-Hasunosora/…（10 位的 .pmd 與貼圖）
   ```

   模型放在別處時，用環境變數指定，例如 `REF_DIR=/path/to/ref npm run convert`。

2. 安裝、轉檔、啟動：

   ```sh
   npm install
   npm run convert   # 11 個模型 → dist/assets/，殭屍會自動精簡，只需要做一次
   npm run dev       # 打包並啟動
   ```

3. 用瀏覽器開啟 <http://127.0.0.1:8080>。執行期間不要關掉終端機；改了程式要重新執行 `npm run dev`。

檢視六種武器與十二個代表色（開發用，不會放進正式遊戲）：`npm run weapons`，再開啟 <http://127.0.0.1:8082>。

用手機試玩時改執行 `npm run build && node tools/serve.mjs --lan`，手機連同一個 Wi-Fi，開啟畫面上列出的網址。

## 調整手感

數值都在 `src/config.js`，每一項都有說明：

| 要調整的 | 位置 |
|---|---|
| 武器的射速、傷害、射程、過熱、後座力、震動 | `WEAPONS`（槍的手感在各自的 `feel`） |
| 近戰連段的節奏與冷卻 | `MELEE`，每一擊的時間、距離與前衝在 `WEAPONS` 的 `swings` |
| 殭屍的血量、速度、攻擊 | `ZOMBIE` |
| 出現的數量與過關條件 | `WAVE` |
| 步夢的速度與血量 | `PLAYER` |

## 程式的結構

| 位置 | 內容 |
|---|---|
| `src/sim/` | 遊戲規則：移動、碰撞、攻擊、殭屍、過關。不碰畫面，可直接在 Node 測試 |
| `src/anim/` | 角色的動作與表情，全部由程式計算 |
| `src/render/` | three.js 的場景、武器、殭屍的畫面與特效 |
| `src/input/` | 鍵盤滑鼠與觸控，輸出相同格式的操作 |
| `src/ui/` | 選單、戰鬥資訊、三種語言的文字 |
| `src/flow.js`、`src/app.js` | 畫面之間的流程；把以上各部分接起來 |
| `tools/` | 轉檔、打包、字型、開發伺服器、動作總表 |

- 改了 `src/ui/strings.js` 的文字，要執行 `node tools/font.mjs` 更新內附字型。原始字型 [Huninn](https://github.com/google/fonts/tree/main/ofl/huninn) 要先放在 `ref/fonts/Huninn-Regular.ttf`。
- `node tools/sheet.mjs run out.png` 會把動作從八個方向畫成一張圖，調整動作時很方便。可用的動作：`run idle spawn hurt down cheer swing zombie`，選項寫在檔案開頭。
- `npm test` 會先打包再執行所有測試。沒有模型或 Chrome 時，相關的測試會略過並說明原因。

效能（Apple M3、CPU 降速 4 倍、844×390、像素比 2，12 隻殭屍在場，邊跑邊連續攻擊 10 秒）：每格的程式時間中位數 3.4–3.7 ms、第 95 百分位 5.6–6.2 ms，每格最多繪製 101 次。尚未在實體手機上量測。

## 部署

`dist/` 是純靜態檔案，使用相對路徑，放在任何子目錄都可以執行。

**公開之前，請先詢問模型作者。** 轉檔後的模型會隨網頁一起被下載，而作者的規則不允許重新散布未修改的模型。`ref/` 與 `dist/` 都不進 git，也請不要放到公開的 repository。

## 授權與來源

- 3D 模型：SheeplyWaltz（MMDblackcat）、Rummy。必須註明作者，不可商用，不可用於 R-18 或血腥內容，規則以下載檔內的 `0. README-Rules.txt` 為準。
- 字型：Huninn（SIL Open Font License 1.1），授權全文在 `src/assets/OFL.txt`。
- three.js（MIT）。
- LoveLive! 的角色與名稱屬於其權利人。
