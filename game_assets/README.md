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
├── sound/                  選單的音效（選用）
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

把選單的音效放在 `sound/main_menu_select.mp3`，再執行 `npm run build`。沒有這個檔案也能玩，會改用程式合成的聲音。

遊戲只讀取這一個檔案，其他音效都由 `src/audio.js` 即時合成。
