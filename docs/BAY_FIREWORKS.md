# English Bay 煙火編排室

## 在城市觀賞

切換至「環繞」，點右側時鐘，在時間面板往下捲到「煙火節目」。選一場節目或「載入編排」，再按「前往 English Bay 看煙火」。鏡頭會移到海灣，遊戲時間會設成 22:00，節目從頭開始。這個動作會取代正在進行的場次。可隱藏介面觀賞。畫面含連續閃光。

| 節目 | 值得留意的段落 |
| --- | --- |
| 海灣協奏 | 26 秒左右的愛心、49 秒左右的彩色對稱花束和金色扇面 |
| 鳳凰天幕 | 藍粉雙色交替掃過海面，約 50 秒時三層煙火同時展開 |
| 金色潮汐 | 約 48 秒開始，金錦冠疊上五顆垂柳，長尾逐漸暗下來 |
| 隨機組合 | 每次重新安排花型、位置、配色和收尾，長度介於 42 至 65 秒 |

三套指定節目各 54 秒。同一版本中重播同一套會保留時間、位置與軌跡。遊戲的天氣、視角與曝光仍會影響觀感。夜間自動事件沿用原本規則，每晚 20:30 到翌日 05:30 有一次抽選，機率 72%，候場 4 至 28 秒。開場後按前景遊玩秒數進行，暫停遊戲時鐘或調到隔天早上都會繼續，分頁隱藏時暫停。

## English Bay 煙火駁船

[2025 年的現場報導](https://dailyhive.com/vancouver/celebration-of-light-vancouver-fireworks-2025-yukon-photos-videos)記錄了 English Bay 海上的煙火駁船。遊戲造型參考 [VocalEye 2016 年的登船紀錄](https://www.vocaleye.ca/tour-fireworks-barge/)，將兩段平底駁船首尾相接，合計約長 122 公尺、寬 15 公尺。船艙、燈光與甲板配置為遊戲設計，沒有逐年還原現場。

駁船會一直停在海灣。白天可駕船從兩端繞行，夜裡可看見甲板工作燈和水面的碎光。試播「鳳凰天幕」時，約第 40 秒可看到光束沿著船身依次升起，第 49 至 50 秒可看到整排扇形與高空花球同時展開。

遊戲與離線編排室共用[駁船模型](../lib/city/bay-barge.ts)、[甲板座標](../lib/city/bay-stage.ts)及[光影效果](../lib/city/bay-stage-view.ts)。預設、隨機與匯入的節目都使用甲板上的九個煙火起點。高空花式保留編排指定的空中位置，低空花式從船上向外展開。甲板閃光、煙霧與模擬水面反光會隨播放進度同步更新，舊版節目檔可直接使用。

## 自訂順序

1. 用啟用 WebGL 2 的瀏覽器開啟 English-Bay-Studio.html。離線編排室使用遊戲的煙火程式和獨立繪製的海岸背景，僅提供視覺預覽。可拖曳時間軸，或用左右鍵跳轉兩秒。
2. 在「單獨預覽」點任一花式。切到「自訂順序」後，在圖鑑依次點選要播放的花式，最多 14 段，允許重複。拖曳或用方向鍵排序，點一下移除，也可打亂順序。
3. 按「播放組合」，系統會依目前順序循環播放，每段會變化位置和數量。按「儲存目前節目」會匯出播放中的內容，修改順序後請先播放再儲存。指定節目與隨機節目也能儲存。
4. 在編排室或遊戲時間面板選「載入編排」，選取剛才存下的 JSON。在遊戲內再按觀賞按鈕。檔案只在本機讀取。

## 花式與編排程式

| 視覺特徵 | 圖鑑名稱及識別碼 |
| --- | --- |
| 空中花球 | 牡丹 `peony`、菊花 `chrysanthemum`、雙層花冠 `diadem` |
| 下垂與長尾 | 垂柳 `willow`、金錦冠 `brocade`、棕櫚 `palm`、馬尾 `horsetail` |
| 輪廓與變化 | 光環 `ring`、愛心 `heart`、閃星 `strobe`、十字分裂 `crossette` |
| 甲板上方 | 扇形 `fan`、彗星 `comet`、地湧花束 `mine` |

使用專案指定的 Node 版本並安裝依賴後，在儲存庫根目錄執行下列指令。獨立預覽檔不需要啟動遊戲伺服器。

```sh
node tools/bay-studio/build.mjs ./English-Bay-Studio.html
node --test tests/winter-streets.test.mjs tests/firework-programmes.test.mjs tests/bay-fireworks.test.mjs tests/barge-*.test.mjs tests/harbour.test.mjs
```

- [city-events-state.ts](../lib/city/city-events-state.ts) 管理夜間排程、重播與檔案驗證。版本 1 的 JSON 上限為 16 KiB。必填欄位包括 `version`、`programme`、`duration`、`palette`、`order`、`seed` 和 `effects`。其中 `order` 為 14 個識別碼各一次的排列，`effects` 可重複，空陣列沿用指定或隨機節目。儲存的種子可以重現目前版本的編排，檔案不包含影片或完整時間軸。
- [bay-score.ts](../lib/city/bay-score.ts) 將節目轉成帶時間、位置、色彩和尺寸的動畫指令。日後參照新影片時，可先按段落記錄低空、中央與遠端花式，再組合單點、整排、弧形、左右追逐等畫面。要疊合多個高度、精確控制每個時點，可在這個檔案新增段落。編排室則提供依序排列。
- [bay-sparks.ts](../lib/city/bay-sparks.ts) 將各花式獨立成函式。新增花式時，也要同步更新識別碼清單、圖鑑、檔案相容性和測試。
- [bay-fireworks.ts](../lib/city/bay-fireworks.ts) 以一組 Three.js Points 和共用著色器畫出軌跡、煙霧與海面碎光。每幀只更新時間及活動範圍。海面使用模擬反光，回放不需要逐幀重算軌跡。

## 影像參考

[2025 長岡「鳳凰」約 1 分 48 秒](https://www.youtube.com/watch?v=0aaYtL4XIlI&t=108s) 的寬幅構圖和上下層節奏啟發了「鳳凰天幕」。溫哥華場次參考 [2024 English Bay 葡萄牙隊影片](https://www.youtube.com/watch?v=k4roO4QwXw0) 與 [Adam Baird 的同場攝影](https://adambaird.ca/honda-celebration-of-light-portugal/)，用來設計暖金色、粉色和海面倒影。節目為重新編寫的動畫，未收錄原影片、照片、音樂或現場音效。
