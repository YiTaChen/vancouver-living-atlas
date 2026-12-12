# Vancouver Living Atlas · 城市與山海光影

Based on [Vancouver Living Atlas by YiTaChen](https://github.com/YiTaChen/vancouver-living-atlas), under [Vancouver Living Atlas Noncommercial Research and Attribution 1.0](../LICENSE).

## 在遊戲內查看

在遊戲網址末尾加上下列查詢參數，就可以從指定的環繞鏡位開始。這些連結會選擇晴天、暫停時鐘並隱藏地標標籤，保留正常操作、相機視角範圍及自動畫質。進入後可切換天氣、轉動相機或恢復時間流逝。一般入口和未知參數仍沿用首日降雪、次日放晴的規則。

| 入口 | 畫面 | 觀察位置 |
| --- | --- | --- |
| `/?skyline=dusk` | 暮色 | 觀景台斜撐、玻璃反光與暖色窗燈。窄螢幕會朝觀景台轉一些。 |
| `/?skyline=lookout` | 海港中心 | 兩層外傾玻璃、分段屋頂、欄框、混凝土與設備。 |
| `/?skyline=north` | 北岸山脈 | 市區屋頂、遠岸、背陰面積雪與森林的高低差。 |
| `/?skyline=harbour` | 煤港 | 從海面看住宅的懸挑樓板與反光。 |
| `/?skyline=night` | 入夜 | 辦公樓和住宅不同的燈色、窗內明暗及檐下燈帶。 |

## 建築與光線

海港中心觀景台採用原創 Blender 模型。以 [Destination Vancouver 的 Vancouver Lookout](https://www.destinationvancouver.com/things-to-do/vancouver-lookout) 為外觀參考，沿用既有地標定位。每個單元跨 7.5 度，48 個連結單元共 7,776 個三角形。遊戲只儲存一個單元的頂點、三角形和材質索引，在建模時合併至既有的四組材質。重建需 Blender 4.5，第二個檔案為可編輯的觀景台部分。

```sh
blender -b -t 2 -P tools/lookout/build.py -- /tmp/Harbour-Centre-Crown.blend
```

一般高樓沿用專案的建築輪廓和高度。立面演算法依樓距與退縮處配置陽台，先檢查相鄰量體，再分區合併重複的構件。以目前的建築資料跑 `tests/tower-relief.test.mjs`，1,436 筆建築分件涵蓋 667 個建築識別碼，產生 24,877 段陽台和 1,089 段檐下燈光，實例屬性共 4,924,073 bytes。顯示數量隨距離、畫質與方向變動。這些裝飾是推算的外觀，不代表每一棟的實測立面。

程式產生的 1,280 × 960 圖集含 4 間住宅、4 間辦公室和 8 間店鋪。它提供窗簾、家具、燈與招牌的視覺深度，無法走入。遊戲原有可進入的建築維持原本的功能。

街道陰影和玻璃反射共用建築高度格網。除了覆蓋率和樹冠，也記錄上層屋頂的高度和識別值。日照方向、雲層、鏡頭方向和天氣影響明暗。玻璃顯示鄰棟輪廓的近似反射，無法映出移動中的車輛等所有物體。格網每格只保留最高的屋頂，高度上限 318.75 公尺。破壞單一物件時不會重建格網。遠岸沿用原有 100 公尺高程資料並收整海岸邊緣，岩脈、林線和殘雪由材質補充。

## 效能與驗證

一般模式的 2,048² RGBA8 格網含各級縮圖約占 21.3 MiB，原本的 RG8 約 10.7 MiB。格網不需要從反射角度重畫一次場景，但會增加像素取樣工作。相容模式保留較小的雙通道格網與原本的立面細節，省去新陽台批次、窗內圖集和建築高度追蹤。

使用 Chrome WebGL、標準畫質、1,440 × 810，固定相機與場景時間，對照分支上個版本 `603bedd`。兩組畫面的雲層、粒子、車流與分批載入時序仍可能有差異。以下數字為個別畫面中渲染器回報的三角形數，不能換算為 FPS。

| 位置 | 前一版本 | 此版本 |
| --- | ---: | ---: |
| 海港中心 | 2,273,065 | 2,423,941 |
| 煤港 | 1,735,282 | 1,930,962 |
| 市中心 | 2,191,049 | 2,498,613 |
| 暮色 | 3,535,372 | 3,728,542 |

另以 390 × 844 瀏覽器視窗測試相容模式。兩種設定分別切換晴天、陰天、毛毛雨、持續降雨、大雨、海霧與降雪。此項只檢查渲染與程式錯誤，未測量手機實機的續航和幀率。

## 拍攝 First Crossing

需安裝專案指定版本的 Node、依賴套件、Chrome 和支援 libx264 的 FFmpeg。於專案根目錄開發伺服器執行下列指令。

```sh
node node_modules/.bin/vinext dev --host 127.0.0.1 --port 4236
```

另開終端機，選用尚未存在的輸出檔名。

```sh
PORT=4236 QUALITY=ultra FFMPEG=ffmpeg node tools/coastal-film/capture.mjs raw.mp4
node tools/coastal-film/score.mjs score.wav
ffmpeg -n -i raw.mp4 -i score.wav -c:v copy -c:a aac -b:a 224k -movflags +faststart study.mp4
```

攝影機軌跡在 `tools/coastal-film/views.mjs`。每段先預熱 12 格，再透過開發版遊戲逐格輸出 108 格。八段共 864 格，1,920 × 900、每秒 24 格、長 36 秒。使用晴天，停住各段的天文時間，隱藏標籤、季節裝飾及介面。交通、雲和水等動態仍由遊戲更新。成片另加淡入淡出、標題和署名，未加入外部城市影像。播放速率與遊戲即時效能無關。發布衍生作品時請保留原作者和授權聲明。
