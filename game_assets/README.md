# 遊戲素材

執行遊戲之前，要先把素材放進這個資料夾。除了這份說明，其他內容都不進 git，因為模型的授權不允許未修改就重新散布。

```
game_assets/
├── models/
│   └── characters/
│       ├── D-Nijigasaki/   虹咲 12 位（可操作的角色）
│       └── D-Hasunosora/   蓮之空 10 位（殭屍）
├── fonts/
│   └── Huninn-Regular.ttf
├── sound/                  音效（選用）
├── bgm/                    背景音樂（選用）
└── README.md
```

## 必要：角色模型

少了任何一位，`npm run convert` 就會停下來。

1. 從[模型作者的頁面](https://www.deviantart.com/mmdblackcat/art/.%3AMMD-x-Love-Live%3A.-Rummy-Nijigasaki-DOWNLOAD-1003783615)下載虹咲的模型，同一位作者的蓮之空模型也要準備。
2. 解壓縮到 `models/characters/`，資料夾與檔名維持原樣，貼圖和 `.pmd` 放在同一層。

| 資料夾 | 需要的 `.pmd` |
|---|---|
| `D-Nijigasaki/` | Uehara Ayumu、Yuki Setsuna、Miyashita Ai、Nakasu Kasumi、Osaka Shizuku、Tennoji Rina、Konoe Kanata、Verde Emma、Asaka Karin、Mifune Shioriko、Taylor Mia、Zhong Lanzhu |
| `D-Hasunosora/` | Anyoji Hime、Fujishima Megumi、Hinoshita Kaho、Kachimachi Kosuzu、Momose Ginko、Murano Sayaka、Oogami Sachi、Osawa Rurino、Otomune Kozue、Yugiri Tsuzuri |

用不到的檔案（`toon*.bmp`、`Rina-Board.pmd` 與它的表情圖）可以不放。請保留 `0. README-Rules.txt`，那是作者的使用規則。

放好之後，在專案根目錄執行：

```sh
npm install
npm run convert
npm run dev
```

更換模型後，要重新執行 `npm run convert`。

## 只有改文字時需要：字型

遊戲用的字型已經放在 `src/assets/`，直接玩不需要準備。改了 `src/ui/strings.js` 的文字，才需要把 [Huninn](https://github.com/google/fonts/tree/main/ofl/huninn) 放到 `fonts/Huninn-Regular.ttf`，再執行 `node tools/font.mjs`。

## 選用：音效

把音效放進 `sound/`，再執行 `npm run build`。檔名與用途的對應在 `tools/build.mjs` 的 `SOUND_FILES`。缺少的檔案會改用 `src/audio.js` 合成的聲音，沒有任何檔案也能玩。

更換檔案後如果太大聲或太小聲，調整 `src/audio.js` 的 `LEVELS`；開頭有空白或太長，調整同一個檔案的 `CUTS`，不必修改音檔。

### 來源

`main_menu_select`、`zombie_swing`、`poof`、`game_over`、`elemental_spell_impact_wind` 由專案擁有者從 [Pixabay](https://pixabay.com/sound-effects/) 下載，適用 [Pixabay Content License](https://pixabay.com/service/license-summary/)：可以商用，不必標註作者，但不能把音檔單獨散布或販售。

其他都是 2026-12-29 從 GitHub 取得的 CC0 1.0 素材，可以商用，不必標註作者。成品經過剪輯、混音與調整音量，統一為 44.1 kHz 單聲道 MP3。

| 代號 | 音效包 | 取得的地方 |
|---|---|---|
| KS | Kenney Sci-Fi Sounds | <https://github.com/Boyquotes/kenney-sci-fi-sounds-for-godot> |
| KI | Kenney Impact Sounds | <https://github.com/Boyquotes/kenney-impact-sounds-for-godot> |
| KD | Kenney Digital Audio | <https://github.com/Boyquotes/kenney-digital-audio-for-godot> |
| KJ | Kenney Music Jingles | <https://github.com/Boyquotes/kenney-music-jingles-for-godot> |
| KR | Kenney RPG Audio | <https://github.com/Boyquotes/kenney-rpg-audio-for-godot> |
| KU | Kenney Interface Sounds | <https://github.com/Calinou/kenney-interface-sounds> |
| SK | SFX Kit（RBY Studios／Wyzowl，由程式合成，程式碼以 Claude 撰寫） | <https://github.com/RBYHNDRDS/sfx-kit>、<https://github.com/wyzowl/sfx-kit> |
| PX | PlinkFX（Maximilian Feix） | 原作 <https://github.com/maximilianfeix/plinkfx>，音檔取自 <https://github.com/Robj1925/free-sfx-library> 的 `sounds/plinkfx/` |

| 檔案 | 使用的素材 |
|---|---|
| `pistol_shot` | PX laser-1 |
| `shotgun_shot` | KS laser_large_002、PX shotgun-1 |
| `shotgun_pump` | PX reload-1 |
| `smg_shot` | PX pew-1 |
| `rifle_shot` | KS laser_small_002、laser_small_000 |
| `overheat` | PX shutdown-1、KS thruster_fire_004 |
| `light_saber_swing` | KS force_field_002、SK whoosh-medium-hard |
| `light_saber_hit` | PX zap-1、zap-3 |
| `bat_swing` | PX swing-4 |
| `bat_hit` | PX bonk-1、KI impact_wood_medium_000 |
| `combo_finisher` | KS low_frequency_explosion_001、explosion_crunch_000、SK impact-deep-hard |
| `zombie_hit` | KI impact_punch_medium_000 |
| `zombie_attack`（未使用） | KD pep_sound_2、KR knife_slice |
| `zombie_die`（未使用） | KD high_down |
| `zombie_poof`（未使用） | KS thruster_fire_002 |
| `player_hurt` | KD phaser_down_3、KI impact_punch_heavy_002 |
| `player_down`（未使用） | KJ jingles_nes_0 |
| `level_clear` | KJ jingles_steel_10、jingles_pizzi_10 |
| `trial_stage_up` | KJ jingles_nes_12 |
| `superpower_charged` | KU confirmation_002 |
| `superpower_ayumu` | SK shimmer-medium-bright、KS laser_large_002、force_field_001 |
| `superpower_setsuna` | SK whoosh-slow-hard、boom-hit-medium、KS thruster_fire_003 |
| `superpower_ai` | SK zip-out-soft、notification-success-sparkle |
| `heart_explosion` | SK pop-medium-in、shimmer-short-sparkle |
| `superpower_kasumi`（未使用） | SK impact-deep-hard、move-spring、shimmer-short-bright、tone-ding-high |
| `superpower_shizuku` | SK props-splash、whoosh-medium-medium、boom-hit-soft |
| `superpower_rina` | SK digital-power-up、digital-scramble、mechanical-lock-heavy、KD phaser_up_3 |
| `superpower_kanata` | SK tone-step-5 到 tone-step-1、pop-medium-bubble、pop-large-bubble |
| `bubble_pop` | SK pop-small-bubble |
| `superpower_emma` | SK sting-warm-short、shimmer-long-soft |
| `superpower_karin` | SK appear-materialise、digital-scan-subtle、shimmer-medium-sparkle |
| `decoy_explosion` | SK appear-burst、celebration-popper、KS low_frequency_explosion_001、KD zap_three_tone_up |
| `whirlwind`（未使用） | SK whoosh-slow-soft、reverse-whoosh-long-soft、faller-1s-soft |
| `superpower_shioriko` | SK whoosh-medium-hard、swish-hard、tone-ding-low |
| `superpower_mia`（未使用） | SK zip-in-hard、sting-bright-short、KD power_up_12 |
| `superpower_lanzhu` | SK whoosh-slow-medium、foley-fabric-slide、shimmer-long-sparkle |

## 選用：背景音樂

把音樂放進 `bgm/`，再執行 `npm run build`。檔名的對應在 `tools/build.mjs` 的 `MUSIC_FILES`，音量與循環的範圍在 `src/audio.js` 的 `TRACKS`。缺少的就不播。

| 檔案 | 播放的畫面 |
|---|---|
| `main_menu` | 標題、選關、設定、製作名單 |
| `character_select` | 選角色、選武器，到畫面淡出為止 |

由專案擁有者提供，來源與授權尚未記錄。
