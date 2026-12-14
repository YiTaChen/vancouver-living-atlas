# Vancouver Living Atlas 功能相依與載入時機

此文件與 `tools/feature-dependencies.mjs` 一起維護。基準為 `8034ca59`，下表記錄 P0 分支。路徑未標前綴時皆在 `lib/city/`。程式匯入、網路取得、CPU 建模、GPU 初次繪製、玩家取得控制權是五件事。調整任何一項，都要量到玩家實際輸入回應。

## 先找要改的節點

在專案根目錄執行 `node tools/feature-dependencies.mjs .cache/features.json`。每個節點有正向 edges 和反向 consumers，含原始檔與行號。先看反向依賴，接著對照下表的執行順序。static 是語法上的靜態匯入，type 在編譯後消失，dynamic 是動態匯入，worker 是獨立工作執行緒。requests 只收集直接 fetch 表達式，貼圖、GLTF 和包裝函式另查瀏覽器網路紀錄。原始檔大小不等於傳輸量。圖中也包含 QA、條件分支及共用檔，切勿將子圖大小相加當作節省量。

```sh
node tools/feature-dependencies.mjs
node -e "const g=require('./.cache/feature-dependencies.json'); console.log(g.modules.find(m=>m.file==='lib/city/placement.ts').consumers)"
```

## 全景與地理分區如何交接

1. HTML 預取帶雜湊的全景。相機、OrbitControls 與 WebGL 先接到同一塊 canvas，首幀不依賴 17 份來源、路網或站體。先呼叫一次 draw，再由 React 移除開場遮罩。優先驗收第一個受信任的輸入有改變實際 WebGL 矩陣。
2. `tools/startup-vertices.mjs` 只為全景建立重複座標索引，逐軸、逐位元組儲存差值。`startup-vertices.ts` 還原既有三角形順序。色彩與牆面旗標由建置端寫入。每次建置都對照原始量化後座標。觀看用的 600 公尺分區與精確道路區塊是兩套資料。前者不供角色、交通、樓梯與碰撞查詢。
3. `StartupQueue` 提供四個背景名額。全景送出後才讀原始資料，摘要通過才取精確幾何。建築與地表各有一個 worker。道路背景佇列有兩個消費者，取下一件前依出發點或相機焦點重排。解碼失敗沿用已驗證的資料在本地重算。精確道路仍須完整組合，以固定順序交給跨區橋梁與碰撞。
4. `StartupOverview.focus` 收到明確選擇就取最近分區。前景請求有獨立高優先通道。排隊中的背景請求、幾何安裝與下一個 CPU 階段暫停。已出發的請求可收完，正在跑的同步程式和 worker 不會被強制中斷。細節提交下一幀後恢復，背景分頁有 100 ms 退路。切換會中止過期細節，失敗或超過四秒保留全景。最近三個分區留在記憶體供回訪，離開全景即釋放。
5. 手勢活躍時不設強制截止時間。首次呈現後先保留 1.1 秒給操作。放開手勢後保留 1.5 秒給下一次拖曳或滾輪。這些時間只限制耗時的建模任務，鏡頭會立刻更新。選擇快速出發會解除上述保留時間，真正按住滑鼠或觸控仍優先。橋梁、匝道、植被、地標、店面與交通透過 `startup-steps.ts` 在子步驟之間檢查經過時間。8 ms 是讓出執行權的檢查值，單一步驟與首次 GPU 繪製仍可花更久。離線建置與幾何稽核同步跑完相同的產生器。
6. `startup-models.ts` 先保留選定站體的原始資料。`skytrain-travel.ts` 取出後仍須驗證與對齊路線，模型只供一個引擎使用。若資料未到、逾時或下載失敗，正常站體管線可以自行取得。各站的 station 標記表示站體已接入，乘客控制另外驗收。

| 觸發 | 在全景期間就能進行 | 完整城市負責 |
|---|---|---|
| 選單切換 19 個近景 | 共用鏡頭立即切換。依實際地理目標補最近的路面、人行道、路緣與步道 | 物件材質、街面裝飾、通行高度和遮擋 |
| Waterfront Station | 同一包包含紅磚外牆、柱子、屋頂和連通道。分區畫出後才預抓 Waterfront 站體 | 車站開口、室內、電扶梯、搭車與列車服務 |
| SkyTrain 或 Central Library | 分別預抓 Main Street–Science World 站體或圖書館室內模組 | 路線座標或圖書館入口與室內互動 |
| 旋轉、平移、縮放 | 鏡頭操作後 130 ms 重新判斷。距焦點小於 1,450 公尺才補鄰近分區。拉遠恢復全景 | 遠近細節層級與完整材質 |
| 步行、開車、船、水上飛機、直升機 | 依 Gastown、Robson、Coal Harbour 或起飛目標改排地區。取消可回復地圖優先序 | 最後一次選擇經正常導航或飛行檢查後出發 |
| 回到全景、改選或銷毀引擎 | 取消過期分區且不覆蓋新目標。城市接手時釋放預覽幾何 | 保留原始相機與控制器，依設定移除全景縮放界線 |

### 回歸檢查

以本機正式建置伺服器為例。執行畫面測量時請避免同時開多個瀏覽器測例。比較時分開列出首景資源、全功能就緒、靜止後的長幀和操作中的最大間隔。

```sh
mkdir -p .cache/stream
node --test tests/startup-stream.test.mjs
node tools/check-overview-motion.mjs http://127.0.0.1:34802/ .cache/stream/motion.json
node tools/check-overview-pauses.mjs http://127.0.0.1:34802/ .cache/stream/pauses.json
node tools/check-overview-priority.mjs http://127.0.0.1:34802/ .cache/stream/priority
```

第一個瀏覽器測例使用 20 Mbps、35 ms、冷快取，透過真實滑鼠事件記錄每幀第一個 modelViewMatrix。這些數字量到瀏覽器提交，無法得知螢幕實際亮起的時間。第二個測例記錄 15 組移入、按下與第一段拖動的往返時間。第三個測例刻意扣住 GIS 與前景請求，驗證暫停、恢復、改選、損壞退路、最近三區回訪與站體重用。

## 各功能的父條件與可拆位置

「可再拆」欄是尚未執行的工作。已完成或沿用的行為放在「本版」欄。每列亦列出最早依賴和最晚須完成的使用點。

| 功能與程式入口 | 父條件和必要資料 | 本版 | 可再拆與交接界線 |
|---|---|---|---|
| 首畫面、重試、圖形相容，app/page.tsx、engine.ts | DOM、WebGL、容器尺寸、語系 | 首景獨立，保留原始建模及失敗提示 | 將相機與渲染器獨立成小入口，接手後沿用同一個 context |
| 全景與 20 個鏡頭，types.ts、startup-overview.ts | 相機、VIEWS、首景包 | 立即轉向、平移與縮放，點選時優先讀相應分區、重排精確道路 | 相鄰區塊邊界淡入與地標分層 |
| 遠景地形、海岸、沙灘，context.ts、beach-ground.ts | land、context、context-land、兩份 terrain、beach-coast、shoreline | 首景量體預算，真實地形另行載入 | 可把周邊視覺網格獨立，海陸判定和高度取樣先留給路面與航行 |
| 17 份資料，startup-data.ts、startup-cache.ts | 同一版本 manifest，來源 SHA-256 | GeoJSON 八份為 buildings、roads、parks、land、context、paths、shoreline、context-land。JSON 九份為 terrain、bridges、trees、context-terrain、railways、harbour-sites、harbour-routes、harbour-piers、beach-coast | 要延後 harbour 或 railways 下載，先把全包一致性拆成依功能驗證的摘要。不能略過摘要檢查 |
| 路網、人行道、歷史磚，road-surfaces.ts | 道路、樹木、地形、causeway 切口及來源 ID | 保留路網運算，重用分區網格，還原原始順序及材質 | 先拆道路圖和跨區鄰接，再分區啟用。樹資料也被路網讀取 |
| 橋、匝道、橋下路徑，causeway.ts、bridges.ts、causeway-meshes.ts | 高度函式、道路圖、bridges、paths | 保留多層表面和橋下淨空，重用邊界計算 | 可將固定表面、可通行段和接點共同輸出。不可只留最高橋面 |
| 建築與基座，building-bodies.ts、building.worker.ts | buildings、beach-coast、terrain、岸坡及道路取樣 | 獨立 worker，失敗或逾時回主執行緒 | 分離外牆細節與基座。來源範圍同時供遮擋、載具與場景更新使用，不能全移到火箭 |
| 地面校正，harmonize-ground.ts、startup-cache.ts | 土地、岸線、原路面及地表物件順序 | 建置時計算，顯示全景後才解碼、替換。每次建置做 288 個網格逐位元回讀檢查 | 細分至街廓前需把相接面一起驗證，完成後才能交給地標腳點、步行和落點 |
| 公園樹木與住宅庭院，environment.ts、residential-ground.ts | 路面範圍、地形、步道、水域、建築 | 預算樹位、通行淨空與庭院網格，近景樹仍按距離細化 | 樹幹碰撞、地形及來源編號保留，樹冠與花草可排後 |
| 地標與建築細節，landmarks.ts、landmark-worker-service.ts、facade-details.ts、architecture-details.ts | 校正後基座、品質、距離、對象仍存活 | 中階先建，近景另排程和 GPU 準備 | 拆入口、克隆材質與可見裝飾。Camera 和 FlightWorld 仍讀中階實體 |
| 街景、商店、屋頂、路燈，streetfronts.ts、night-street-lighting.ts | sidewalk、WaterWorld、建築輪廓、道路及燈源 | 屋頂已有排程，夜間地區遮罩預算 | 先保留門口接近點和行人通路，招牌、家具及屋頂細節可按路段排程 |
| 天色、天氣、陰影、畫質，atmosphere.ts、sky-effects.ts、engine.ts | 時間、品質、相機、環境貼圖、HDR 能力 | 首景獨立著色。完整畫面省掉重複離屏預熱，保留程式編譯 | 環境與特效按所選模式啟用。避免任意增減可見光源數，會使整套場景重編譯 |
| 路面落點、拖放、快速出發，placement.ts | walkableGroundMeshes、橋面、真實道路、WaterWorld、導航 | 主場景末段建立；預選經既有快速出發邏輯 | 快速出發可先用已驗證地點。任意點擊才需完整 raycast 代理，注意火箭放置也讀 groundMeshes |
| 步行、人物、座椅，navigation.ts、citizen.ts、city-interactions.ts | 地面索引、障礙物、人物及相機 | 地面校正後開放，角色有備援 | 先備街口和回程，接近座椅、門或樓梯才建互動細節。移動至少 5 m 再驗收 |
| 開車與車輛狀態，navigation.ts、vehicle-impact-world.ts、vehicle-condition.ts | 道路、橋、交通、動態障礙、攝影機 | 一般車和共用車損邏輯仍在城市層 | 可按選車載入車內裝飾；市區車流及行人不能跟著玩家的 Drive 按鈕延後 |
| Tesla，tesla-controller.ts、tesla-city-world.ts | 玩家選 Tesla、共用車體環境、道路和屋頂高度 | 正式版點選後才 import，原有 preparing 畫面和 localOnly 進入流程保留 | 切勿把一般車共用的 TeslaWorld 一起移走。QA 直接呼叫控制器，會提前準備 |
| 船與玩家航行，boat-controller.ts、water-world.ts | 可航水域、岸線、碼頭及障礙 | 船控制器隨 StreetNavigation 建立 | 船體、浪花及駕駛艙可於選船準備。水域與港區碰撞同時供步行、飛行和落點判斷 |
| 港區、渡輪、航線、背景水上飛機，harbour.ts | 三份 harbour 資料、WaterWorld、建築輪廓 | 公共交通屬於地圖場景 | 可先顯示遠景船與航跡，靠近後換細模。切勿等玩家按 Boat 才運行渡輪 |
| 飛行，flight-controller.ts、flight-world.ts | 海陸支撐、橋面、建築及中階地標體積 | 初始只有控制器及指示環，開始放置才建 FlightWorld，兩種機型走原有 quick 流程 | 選機型後才要專屬機艙，起飛前要具備完整支撐和航行範圍。不可共用會被其他模式改寫的實例 |
| 火箭，rocket-controller.ts、assets/rocket.ts | Rocket 選單、型號、合法選點、支撐 | 點選才下載控制器和模型程式，確認位置才生成模型，建造期間並行載入後續模組 | 保留下文的任務世代和就緒檢查。水面等特殊分支沒有一般建造時間 |
| 公車與搭車，bus-world-service.ts、bus-assets.ts、bus-visit.ts | 公車路網、車輛位置、服務資料、乘客可達性 | 城市背景交通獨立，車廂由 prepareService 或 prepare 觸發 | 車燈、低模與位置先留。接近站點或車門後載入車廂，進入前確認同一車次和門狀態 |
| 鐵路與背景列車，railway.ts | railways、地形、模擬時鐘 | 先運行背景列車，世界服務 ready 後隱藏重複 SkyTrain 車輛 | 不可在替代車輛可見前撤去舊車。保留不屬 SkyTrain 的鐵路 |
| SkyTrain 路線與各站，skytrain-world-travel.ts、skytrain-travel.ts、skytrain-stations.ts | 服務表和軌道座標並行，先寫 routeData，再並行取得七站描述 | 為原站體套用世界座標、建立路徑、開口、逐站接上場景，記錄 station 標記 | 下一步可只保留七站精簡錨點和出入口，按步行距離、觀景點與列車下一站載入裝飾。不能在室內或離站前卸載腳下地面 |
| 站內通道、電梯、閘門，skytrain-stations.ts、skytrain-construction-access.ts | 站體所有權、地面高度、路線框架、樓層及門 | 有正式室內路線的站沿用正式動線；臨時入口只供其他站 | 地板、扶梯和指標先完成，燈具與裝潢按樓層細化。Waterfront 的公共室內與車站要移交同一地點 |
| 列車與車廂，skytrain-ride-train.ts、skytrain-cabin-assets.ts | 車次、運行方向、月台、當前車門 | 詳細列車另有 load，獨立展示車廂有動態 renderer | 接近月台預熱可能到站車型。上車前確認車門、通道和座位；下車要等真實到站，別用載入完成代替 |
| Science World、Canada Place、Waterfront，interiors.ts | 中階地標外殼、門洞、地面、局部裁切平面 | PublicInteriors 建構時一起建立三處 | 可分出永遠存在的入口和外殼，接近門口再建各自的房間。Waterfront 要先確認站體替換權 |
| 中央圖書館，library-visit.ts、assets/library-interior.ts | 建築外殼、地形挖空、入口和相機 | 靠近或選中央圖書館時 prepare，內裝動態匯入 | 首景就選此處時重播準備意圖，樓層切換保留電梯門和舊樓層直到新地板已就緒 |
| 行人、街上互動與導覽，city-life/、city-interactions.ts、discovery-runtime.ts | 街廓、人行道、角色位置、可見性、當前模式 | 模擬和互動在主場景建立；任務依所選探索路線 | 可將任務文案、裝飾和提示介面依選單拆出，保留路口避讓與 F / 觸控操作權 |
| 聲音，city-soundscape.ts、city-soundscape-world.ts | 使用者啟用、頁面可見、載具和環境狀態 | 音效控制和狀態先成立，另有 setEnabled | 重型音效可等使用者手勢，需保留瀏覽器音訊解鎖與頁面暫停行為 |
| 迷你地圖、標籤、設定與語言，minimap.ts、app/page.tsx、lib/i18n | UI 語系、相機與選取狀態、地理資料 | 首景顯示簡化入口，主場景接回面板、指標和設定 | 低頻面板可與翻譯資料拆分。首景須保留失敗訊息、方向、取消和鍵盤焦點 |
| 測量與驗收，startup-qa.ts、runtime-performance.ts、tools/ | QA 編譯旗標與實際事件 | 正式版只留短標記和一般產品狀態；詳細面板限 QA 編譯 | 在正式版記錄互動，在 QA 版解釋階段。不要拿 QA 的首幀代表玩家數字 |

### 20 個鏡頭後續可以再細分的項目

| VIEWS 的 id | 優先準備 | 可延後 |
|---|---|---|
| overview、downtown | 半島、海岸、地標、主要道路 | 與相機很遠的街面和室內 |
| stanley、prospect-point、brockton-point、beaver-lake、siwash-rock | 路徑、林地、岸坡、步行高度、觀景面 | 遠端樹種、林地裝飾 |
| science、canada、waterfront、central-library | 建物入口、基座、對應室內或車站管理者 | 其他室內、樓層及陳設 |
| bcplace、lookout、marine | 對應地標中階幾何、相機和遮擋 | 屋頂、裝飾和近景細節 |
| harbour、english、falsecreek、lions | 港水、碼頭、岸線、鄰近橋面及橋下空間 | 近距離船模、玩家操控介面 |
| railway、skytrain | 列車代理、路線與鄰近站點 | 乘客艙、遠站裝飾及座位。看列車與進車站分開驗收 |

## 兩條不能省略的相依關係

### 火箭建造時段

`chooseRocket` → 讀控制器及模型程式 → 選型 → `beginPlacement` → 確認位置 → `start` 建立模型與施工架 → `retryLoad` 並行載入特效和太空環境 → 系統與建造都完成才進入 Ready。普通建造的模擬時間為 small 6 秒、large 10 秒、super-heavy 16 秒。點擊模式按鈕和實際開工之間的停留時間不固定。若資源未完成，進度在約 98% 停下，保留重試；取消、切模式或重建後過期結果不可附著到新任務。時間以模擬步進計算，不能當作牆鐘保證。

實測顯示工作移到動畫期間仍可能阻塞動畫本身。Three.js 的點光源數量會改變著色器排列。原本將亮度零的第五盞燈加入城市也會重編譯。在非步行的火箭畫面借用已存在的 transit 點光源，照搬光源位置、強度、衰減與顏色；每幀 finally 歸還。其他交通模式不得改寫正在步行或搭車使用的光源。驗收含三種型號、退出、失敗重試和光源數量。相關測試為 `tests/rocket-controller.test.mjs` 與 `tools/check-optional-modes.mjs`。

### SkyTrain 站體

兩份路線資料可同時下載。站點 JSON 的 fetchStation 回呼會立即讀取 routeData 執行 adaptSkyTrainStationFrame。若兩者在同一層 Promise.all 等待結束才賦值，會出現 Route unavailable。先設定 routeData，再並行 describe 七站，依固定順序建路徑和掛接站體。站名標記在開口與建築替換更新後發出。它不代表已經完成上車、等車、換乘或離站。驗收用 `tests/world-transit-integration.test.mjs`，包含原生步行、門、座位和轉乘邊界。

## 組建與退路

- Node 版本見 package.json。執行 `npm ci`、`npm run build:firebase`，此命令只建置和檢查，不發布。一般 `npm run build` 也會重建資料。開發模式先 `npm run build:city` 再 `ATLAS_BAKED=1 npm run dev`。更改來源或產生器後要重新執行兩步。不要提交生成的二進位檔。
- `?startup=classic` 關閉預算讀取及全景交接，仍包含程式優化，不能當作原始碼基準。HTML 仍可能預取首景檔。缺少解壓或安全摘要能力時也回原始資料路徑。檔案不存在、摘要不符或逾時要回退；真正缺必要 GIS 的情況仍應顯示重試。
- 首景版本由固定名稱的 HTML 引用帶內容雜湊的檔案，主程式另帶資料摘要。部署需一併送出對應的檔案、靜態頁面和 CSP。確認 immutable 規則只用於帶版本的資料。清理舊快取前留意仍在使用舊頁面的分頁。
- 每輪記錄兩個門檻。先量可輸入的相機畫面，再量完整旅程。自動化等全工具時須確認 `.loading-overlay` 和 `[data-city-preview]` 都已消失。
- 冷啟動與回訪使用 `node tools/benchmark-city.mjs http://127.0.0.1:34802/ .cache/run.ndjson 10`。檔案會附加，換新版本請換檔名。實際操作用 `node tools/check-startup-interactions.mjs http://127.0.0.1:34802/ .cache/travel` 及 `node tools/check-optional-modes.mjs http://127.0.0.1:34802/ .cache/optional`，網址換成本機正式建置伺服器。腳本使用 Chrome 和 Playwright，手機為模擬。QA 建置會先準備兩個可選控制器，所以按需匯入驗收要用正式版。
- 下一步先量冷啟動完成後接續的站體和近景工作，尤其是點擊後等候的長幀，再拆分跨區道路相依。現有讓出時間的檢查點保護持續拖曳，尚無法中斷單個同步工廠，也沒有按地區卸載已投入使用的碰撞資料。
