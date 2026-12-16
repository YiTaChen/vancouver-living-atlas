# Vancouver Living Atlas 功能相依與載入時機

此文件與 `tools/feature-dependencies.mjs` 一起維護。下表保留早期分支的實測資料，最新分區預算及重現指令見[動態載入驗收](continuous-district-streaming.md)。路徑未標前綴時皆在 `lib/city/`。程式匯入、網路取得、CPU 建模、GPU 初次繪製、玩家取得控制權是五件事。調整任何一項，都要量到玩家實際輸入回應。

## 先找要改的節點

在專案根目錄執行 `node tools/feature-dependencies.mjs .cache/features.json`。每個節點有正向 edges 和反向 consumers，含原始檔與行號。先看反向依賴，接著對照下表的執行順序。static 是語法上的靜態匯入，type 在編譯後消失，dynamic 是動態匯入，worker 是獨立工作執行緒。requests 只收集直接 fetch 表達式，貼圖、GLTF 和包裝函式另查瀏覽器網路紀錄。原始檔大小不等於傳輸量。圖中也包含 QA、條件分支及共用檔，切勿將子圖大小相加當作節省量。

```sh
node tools/feature-dependencies.mjs
node -e "const g=require('./.cache/feature-dependencies.json'); console.log(g.modules.find(m=>m.file==='lib/city/placement.ts').consumers)"
```

## 首個全景沿用標準介面

桌機的頁首、景點清單、模式列、城市筆記、視角工具、小地圖和底欄共用 `app/page.tsx` 的正式元件。從首張可操作地圖到完整場景都保留這些 DOM 節點。手機沿用觸控配置。桌機和手機共用一列模式選擇，選好模式後只在放置提示中顯示該模式的建議出發地。獨立保留的 `components/compact-overview.tsx` 與對應 CSS 不在預設入口匯入。

- `overview` 期間可使用鏡頭、語言、圖層、時間和小地圖。小地圖從首景包讀取簡化輪廓，主場景準備好後在原畫布切換完整地圖。
- 需要正式控制器的入口由 `requestVisit` 先對準地點，啟動鄰近街區。進室內、尋找列車、港口載具、步行任務與光學實驗在正式控制器接手後執行。地點、模式、捷徑及取消動作會取代待執行項目。不得在載入時隱藏整套介面。
- 全景保留天際線與稀疏樹冠，底欄顯示目前掛載的建築和樹木數量。地圖靜止時按需繪製，近景或移動模式約每 50 ms 更新海面。尚無連續幀樣本時 FPS 顯示破折號。
- 用 `tools/check-opening-interface.mjs` 延後公園資料回應，在這段期間實際操作桌機與手機控制項，檢查切換後的目的地及同一組 DOM 節點。驗收首屏時要在 `data-city-preview` 仍存在時截圖。

## 全景與地理分區如何交接

1. HTML 預取帶雜湊的全景。相機、OrbitControls 與 WebGL 先接到同一塊 canvas，首幀不依賴 17 份來源、路網或站體。先呼叫一次 draw，再由 React 移除開場遮罩。優先驗收第一個受信任的輸入有改變實際 WebGL 矩陣。
2. 全景和局部地圖共用 `tools/startup-vertices.mjs` 與 `startup-vertices.ts` 的頂點編解碼。建置時逐一比對還原後的量化座標與三角形順序。全景期間使用的 600 公尺分區與正式道路區塊各自獨立。
3. `StartupQueue` 提供四個背景名額。全景送出後才讀原始資料，摘要通過才取精確幾何。建築與地表各有一個 worker。道路背景佇列有兩個消費者，取下一件前依出發點或相機焦點重排。解碼失敗沿用已驗證的資料在本地重算。精確道路仍須完整組合，以固定順序交給跨區橋梁與碰撞。
4. `StartupOverview.focus` 把使用者選定的分區交給 `StartupQueue.prioritize`。暫停派發新背景工作和後續 CPU 階段。已發出的共用請求、正在跑的同步程式和 worker 可繼續。主區畫出或失敗後恢復背景，等待下一幀最多 100 ms。前景保留時間上限為 1.2 秒，慢速請求可以繼續下載。
5. 手勢活躍時不設強制截止時間。首次呈現後先保留 1.1 秒給操作。放開手勢後保留 1.5 秒給下一次拖曳或滾輪。這些時間只限制耗時的建模任務，鏡頭會立刻更新。改選模式或景點時為後續操作保留 850 ms。開始移動後的 900 ms、持續按鍵、拖曳或觸控仍優先。橋梁、匝道、植被、地標、店面與交通透過 `startup-steps.ts` 在子步驟之間檢查經過時間。8 ms 是讓出執行權的檢查值，單一步驟與首次 GPU 繪製仍可花更久。離線建置與幾何稽核同步跑完相同的產生器。
6. `startup-models.ts` 先保留選定站體的原始資料。`skytrain-travel.ts` 取出後仍須驗證與對齊路線，模型只供一個引擎使用。若資料未到、逾時或下載失敗，正常站體管線可以自行取得。各站的 station 標記表示站體已接入，乘客控制另外驗收。

| 觸發 | 在全景期間就能進行 | 完整城市負責 |
|---|---|---|
| 選單切換 19 個近景 | 共用鏡頭立即切換到景點原定距離。當地地形、地標、樹群、道路與建築分批套用正式材質，沿用城市光照與海面 | 街面裝飾、跨區通行高度、室內與遮擋 |
| Waterfront Station | 同一包包含紅磚外牆、柱子、屋頂和連通道。分區畫出後才預抓 Waterfront 站體 | 車站開口、室內、電扶梯、搭車與列車服務 |
| SkyTrain 或 Central Library | 分區先繪製 Main Street–Science World 站體外觀並預抓正式站體，選取圖書館則預抓室內模組 | 路線座標或圖書館入口與室內互動 |
| 旋轉、平移、縮放 | 每次鏡頭改變都判斷焦點，切區當幀調度。轉向時更新可見鄰區，岩石與近樹依距離和畫質選級 | 補齊遠景、店面與街道設施 |
| 步行、開車、船、水上飛機、直升機 | 按下立即準備控制器。可拖放、二次選點或另按建議地點。所選位置決定 600 公尺分區 | 交接現在的位置、朝向、速度、鏡頭距離或飛行狀態，補齊交通和互動 |
| 回到全景、改選或銷毀引擎 | 取消過期分區，避免舊回應覆蓋新目標。城市接手時釋放預覽幾何 | 保留原始相機與控制器 |

### 相機和角色的地圖優先權

- `startup-focus.ts` 以 OrbitControls 的注視點為中心。初始遠景只需全景包。在距離縮至 4,200 公尺內，或中心離開開場位置至少 300 公尺時，找 850 公尺以內最近的格心。沒有涵蓋的外海沿用全景。景點、小地圖和角色落點直接指定目的地，移動中的角色跨格時更新。拖曳或觸控持續期間仍可換區。近景沿用正式鏡頭的縮放及俯仰範圍。
- `tools/startup-districts.mjs` 產生 66 個 600 × 600 公尺的 `detail` 包。超過 480 KiB 的壓縮包切為每段最多 192 KiB，逐段及整包檢查 SHA-256，失敗時優先沿用已驗證的片段。使用 `saveGeometry` 保留精確道路、步道、車站外殼和建築主體的頂點屬性，建置時逐一回讀。大型建築依所屬分區整棟切換。只有可行走表面參與高度取樣，排除垂直路緣、屋頂與站體。
- `tools/startup-regions.mjs` 產生對應的 66 個 `region` 包。保存線性原色、法線、表面參數、地形、岸線、地標、花園和每棵樹的座標、高度與原始種子。Siwash Rock 直接呼叫正式的 `SiwashRockDetail`，按鏡頭與畫質選級。大型地標交給同一組背景工作執行緒生成完整模型，格線不切斷白帆。
- `startup-lighting.ts` 在第一次選區或操作旅行模式時，按需建立並沿用城市海面與後製。每次局部繪製只在同步呼叫中借用天空、日月、光源、環境貼圖及海水，結束時復原場景與相機。相容模式沿用原本的直接繪製路徑。區域陰影依畫質、距離及裝置能力啟用。旅行控制器不再添加第二套光源。
- `startup-forest.ts` 與 `detailed-trees.ts` 共用近樹模型和貼圖，將分區選取與城市碰撞所需的樹木索引分開。交接時將已預熱的模型移回正式植被群組。平衡畫質維持遠景樹型，高畫質及極致畫質的近樹範圍分別為 170 和 450 公尺。
- 樹木貼圖先共用首層 WebP，依可見樹高在繪圖緩衝區的投影分別請求原尺寸樹葉和樹皮，約在 384 和 768 像素時升級。移動後已載入的原圖可跨區沿用。城市貼圖在主區首次繪製後升級，失敗時保留可用內容並重試。
- 前景並行讀取地形和街區，傳輸有進展時重設閒置逾時。兩層各自快取最多 20 區。地形與具備可用材質的街道一起畫出後，才放掉上一批畫面。依視錐、投影面積、注視點及相機方向選取最多 16 區。省流量模式只處理選取區域。
- 當前可見區載完後，用移動速度、最近下載和解碼時間推估下一批資料。步行預測 100–200 公尺、開車 300–600 公尺、船隻 400–800 公尺、兩種飛行模式 1–2 公里。選取或換向時取消已失效的預測。
- 最靠近相機的四個街區可補載正式建築的屋頂設備、女兒牆、窗框與雨棚。只在建築主體已經掛載時顯示。相容模式略過這層。夜間沿用城市光照，站體外觀與通行控制分開處理。
- 進度條表示整座城市的建置進度。用 `atlas.region-usable`、`atlas.region-ready`、`atlas.view-ready` 區分首層材質、主區目前視距所需的材質與地標，以及預算範圍內的可見分區。另有 `atlas.architecture-rendered` 和 `atlas.startup-station-rendered` 量測建築部件與站體外觀第一次實際繪製。
- `tools/check-regional-render.mjs` 固定 15:00，攔住公園資料，先損壞 Brockton 的分區包並驗證重試，再比對 Siwash Rock 放行前後的 1280 × 800 畫面。加上 `--early` 攔住所有全城原始地圖資料，`--coast-first` 直接測試首個海岸視角。海浪持續移動，另檢查岩柱內部和畫面上方四分之一的 RGB 平均絕對差，門檻分別為 5 與 12（0 至 255）。
- `check-camera-regions.mjs` 扣住全城公園檔與 Siwash Rock 的兩個分區請求，改選 Brockton Point Lighthouse 後檢查取消、畫面、回訪快取和按住右鍵平移，最後放行全城資料並驗收交接。加上 `--limited` 會關閉瀏覽器快取並模擬 20 Mbps 下行及 35 ms 延遲。加上 `--minimap` 則改用右下角地圖點選相同兩格。`--early` 在全景可操作時就點選，扣住全城地形與建物檔，驗證無需等共用資料和四份捷徑。另以錯誤的 Downtown 地形檔驗證道路獨立顯示，再點同區只重試失敗的地形。

### 四份捷徑分區的啟動條件

全景可操作是硬條件。請維持下列先後關係，避免將捷徑檔加到 HTML 的 preload、首景 Promise、初始模組靜態匯入或首幀繪製相依。使用者不必先動滑鼠。

1. `StartupOverview` 裝好輸入事件並送出全景，`app/page.tsx` 提交含操作面板的畫面並移除開場遮罩。連續兩次動畫幀檢查頁面在前景、畫布已掛載且尺寸正常，並以 `elementFromPoint` 確認地圖能收到指標。第二次檢查通過才觸發 `CityEngine.overviewInteractive()`。背景頁籤及遮住操作面的載入層均不能提前放行。
2. `StartupShortcuts.start` 只預約一個背景名額。預載須同時等候 `atlas.overview-interactive` 與 `StartupInputs.shared` 的建物及地形完成。水域、道路、飛行的共用索引仍可在首景送出後讀取。共用索引與這四包用途不同。啟用 Save-Data 時跳過自動預載，點選仍可取用。
3. 閒置時逐包低優先讀取，檢查雜湊與解壓，最多保留四份原始分區。直到真的選擇目的地、移動過界或近距離觀察，才建立幾何、碰撞取樣及繪製。最近三份幾何快取另計。正式場景接手或開場中止時釋放。
4. 點選地名立即要求對應控制器與目的地，操作面已開放時不必等共用地形下載完才請求分區。若按下發生在第二次畫面檢查之前，只保留最新目標。點相同區塊共用傳輸或快取，點其他區塊則取消過時的預測。切換後暫緩 320 ms 才繼續補缺，前景任務尚在進行時繼續等待。已送出的共用下載、動態匯入、正在跑的同步工作無法一概搶斷。可選分區逾時為 4 秒，失敗保留低精度地圖，後續明確選擇可重試。
5. 極早點選火箭或 Tesla 先下載對應程式。4 秒後仍未到達則放開背景佇列，避免卡住完整城市。實際載具仍須完整世界的地表、道路或建築。改選景點、其他功能、取消或 Escape 都會撤銷原意圖。正式世界接手後，行進中可從頂部地標選單直接到 20 個視角，手機為地圖釘。Tesla 正在建立正式控制器的短暫期間保留原有進入保護。

| 自動順序 | 捷徑 | 分區中心 x, z（公尺） | 此版分區 | 壓縮位元組 |
|---|---|---|---|---:|
| 1 | Gastown 步行與 Harbour Road 直升機 | 1200, 0 | detail-14 | 484,523 |
| 2 | Robson 開車 | 600, 0 | detail-10 | 607,653 |
| 3 | Coal Harbour 搭船 | 0, −1200 | detail-47 | 86,624 |
| 4 | Coal Harbour 水上飛機 | 600, −600 | detail-21 | 88,650 |

四份道路捷徑包合計 1,267,450 位元組，不含 HTTP 標頭。使用者手動搶先或中途放棄可能改變總傳輸量。分區中心僅供預判。步行及直升機共區，兩個港區出發點分屬不同區。Waterfront 也可重用 detail-14，站內模型另有獨立請求。更改出生點、橋面合法性、地圖座標系或分區格線時，請對照實際落點修改 `startup-shortcuts.ts` 的 centres，並重跑五個捷徑。執行時依 manifest 座標找檔案，避免綁定會變動的內容雜湊。

### 從第一次按下到完整世界

自選落點入口為 `app/page.tsx` 的 `chooseOpening`，對應模式的建議地名則由 `shortcut` 直接呼叫 `CityEngine.suggestedTrip`。程式透過 `CityEngine.prioritizeTrip` 到 `StartupOverview.trip` 及 `StartupTravel.select`。按鈕使用 pointerdown，以涵蓋尚未放手的拖曳，鍵盤啟動則使用 click。圖示下的 Gastown、Robson 等地名只提供捷徑，按下圖示不會自行出發。首次按下不需要知道最後目的地。

| 行為 | 需要的資料與工作 | 可以稍後完成 |
|---|---|---|
| 全景可旋轉時 | HTML 預取全景。提交後才啟動共用的 buildings 和 terrain。啟動三份旅程資料的低優先背景請求 | 任意一包尚未到達都能操作鏡頭 |
| 船 | 共用來源、travel-shore，建立 WaterWorld、船控制器與陸水判斷 | 不等 street 或 air。港區航線、背景交通、詳細碼頭之後接手 |
| 步行、汽車 | 船使用的共用地理資料，另加 travel-streets 的路網、橋面和建議街段 | 不等 air、正式交通、行人或完整城市地表校正 |
| 水上飛機、直升機 | 上述兩組及 travel-air 的建築高度、橋體體積。依所選機型檢查放置 | 地標在首景共用繪製批次，飛行碰撞另分為 40 公尺的小組。正式世界另有精確幾何 |
| 游標與放下 | 有效預覽停留 100 ms 就優先取分區。放下立即採所選區域，移動跨區重排。早於下載的放下保留原始畫面位置與鏡頭 | 陸地或水面先可用。路面抵達後用當地三角形建索引，排除站體外殼。海面上可能沒有道路分區 |
| 閒置與交接 | 可操作後 1.15 秒若近 600 ms 無輸入且未在選點或旅程中，嘗試預建臨時地面操控器。地面校正前仍保留一次檢查。正在選點時保留該手勢直到放下或取消。移動中使用原本的導航、船或飛行邏輯 | 完整場景接手後釋放臨時角色、事件、相機、地表和 GPU 資源。設定中的畫質檔位仍由玩家決定 |

`tools/startup-launch.mjs` 於建置時產生資料。flightBuildingVolumes 與原始輪廓都先去掉封閉尾點。只有完全一致者可改存原始資料索引，幾何處理後有差異的多邊形必須保留。建物與地形下載及解析共用一次，摘要不符不能套索引。若臨時包失效，等正式控制器重驗已選位置。禁止在失敗後把任意位置替換成建議地點。

`startup-inputs.ts` 對每份資料只保留一個進行中的 Promise。選擇可以繞過尚未開始的背景項目。已在傳送中的共用資料可收完，取消只淘汰過時的使用意圖。分區採最近一次請求優先。主執行緒只能在檢查點讓出時間，不能打斷已開始的一次 GPU 提交。長時間按鍵時，分區仍能補圖，昂貴的全城工作會等到放手。

`SkyTrainWorldTravel.prepareOpenings` 先把開口數為零的材質掛到城市，在第一輪編譯後再用著色器的 uniform更新各站開口。`buildPathSteps` 每段路線之間讓瀏覽器繪製，七站逐一移交。Waterfront 的門洞裁切先排除不相交的三角形，命中的面保留原插值演算法。站體完成不代表所有樓層、遊戲功能或列車都已可操作。

### 量測定義

- `atlas.overview-submitted` 表示送出首景，`atlas.overview-interactive` 通過操作面檢查。比較 Resource Timing 的分區 startTime，並獨立確認真實拖曳改變 WebGL 矩陣。
- `atlas.shortcut.<mode>` 到 `atlas.playable.<mode>` 是點地名處理器到第一個可玩畫面提交。分開看即點和預載後的數據。`shortcut-prefetch`、`promote`、`join`、`cached`、`hit`、`cancel` 依序用於記錄預測、主動讀取、共用進行中請求、快取完成、快取命中和中止。另用 `atlas.select-view.<id>` 到 `atlas.view-rendered.<id>` 觀察景點鏡頭切換。

- `atlas.arm.<mode>` 是使用者按下模式，`atlas.armed.<mode>` 是選點可判斷。經過這段時間仍可能正在拖曳。
- 用最後一次可信 pointerup 與 `atlas.playable.<mode>` 之差判斷落點到第一個送出的可玩畫面。用 `atlas.moved.<mode>`、經緯度或飛行動力確認實際操控。光看 React 狀態不能驗證移動。
- `atlas.detail-rendered.<mode>` 代表當地預覽分區，`atlas.handoff.<mode>` 代表控制器轉移，`atlas.city-submitted` 代表首次完整城市送出。前兩項可能早於 SkyTrain 各站。
- `check-opening-placement.mjs` 以一般滑鼠或觸控從非捷徑位置出發。除 late 外刻意扣住 parks，switch 額外扣住飛行資料。carry 放行後比對座標。late 於全景顯示後等待 12 秒。此測例假設限速時全景仍存在。

### 回歸檢查

以本機正式建置伺服器為例。執行畫面測量時請避免同時開多個瀏覽器測例。比較時分開列出首景資源、全功能就緒、靜止後的長幀和操作中的最大間隔。

```sh
mkdir -p .cache/stream
node --test tests/startup-stream.test.mjs tests/startup-focus.test.mjs
node tools/check-camera-regions.mjs http://127.0.0.1:34802/ .cache/stream/regions --limited
ATLAS_REGION_ARTIFACTS="$PWD/../coast" ATLAS_REGION_QUALITY=high node tools/check-regional-render.mjs http://127.0.0.1:34802/ --early --coast-first
node tools/check-opening-interface.mjs http://127.0.0.1:34802/ .cache/stream/interface
node tools/check-overview-motion.mjs http://127.0.0.1:34802/ .cache/stream/motion.json
node tools/check-overview-pauses.mjs http://127.0.0.1:34802/ .cache/stream/pauses.json
node tools/check-overview-priority.mjs http://127.0.0.1:34802/ .cache/stream/priority
node tools/check-shortcut-priority.mjs http://127.0.0.1:34802/ .cache/stream/shortcuts
node tools/check-opening-placement.mjs http://127.0.0.1:34802/ .cache/stream/placement
```

第一個瀏覽器測例使用 20 Mbps、35 ms、冷快取，透過真實滑鼠事件記錄每幀第一個 modelViewMatrix。這些數字量到瀏覽器提交，無法得知螢幕實際亮起的時間。第二個測例記錄 15 組移入、按下與第一段拖動的往返時間。第三個測例啟用 Save-Data 隔離預載，刻意扣住 GIS 與前景請求，驗證暫停、恢復、改選、損壞退路、最近三區回訪與站體重用。第四個測例依序驗證隱藏畫布、可見但被遮罩擋住、冷點、五捷徑共用四包、阻塞飛行改選船及 Science World、攔截選用模組再改選、手機與桌面交接、火箭選單及 Tesla 交接後前往 Waterfront。冷點和預載後的桌面測例使用完整請求流程。其他測例暫扣 parks 以控制交接時機。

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
| 地面校正，harmonize-ground.ts、startup-cache.ts | 土地、岸線、原路面及地表物件順序 | 建置時計算，顯示全景後才解碼、替換。每次建置做 531 個網格逐位元回讀檢查 | 細分至街廓前需把相接面一起驗證，完成後才能交給地標腳點、步行和落點 |
| 公園樹木與住宅庭院，environment.ts、residential-ground.ts | 路面範圍、地形、步道、水域、建築 | 預算樹位、通行淨空與庭院網格，近景樹仍按距離細化 | 樹幹碰撞、地形及來源編號保留，樹冠與花草可排後 |
| 地標與建築細節，landmarks.ts、landmark-worker-service.ts、facade-details.ts、architecture-details.ts | 校正後基座、品質、距離、對象仍存活 | 中階先建，近景另排程和 GPU 準備 | 拆入口、克隆材質與可見裝飾。Camera 和 FlightWorld 仍讀中階實體 |
| 街景、商店、屋頂、路燈，streetfronts.ts、night-street-lighting.ts | sidewalk、WaterWorld、建築輪廓、道路及燈源 | 屋頂已有排程，夜間地區遮罩預算 | 先保留門口接近點和行人通路，招牌、家具及屋頂細節可按路段排程 |
| 天色、天氣、陰影、畫質，atmosphere.ts、sky-effects.ts、engine.ts | 時間、品質、相機、環境貼圖、HDR 能力 | 首景獨立著色。完整畫面省掉重複離屏預熱，保留程式編譯 | 環境與特效按所選模式啟用。避免任意增減可見光源數，會使整套場景重編譯 |
| 路面落點與拖放，placement.ts | 地面、可辨識橋面、路網、WaterWorld、導航 | 首次按下就啟動 MapPlacement。建議地點需要另按捷徑 | 火箭仍依賴正式的 groundMeshes。不要用全景代理做室內與月台定位 |
| 步行、人物、座椅，navigation.ts、citizen.ts、city-interactions.ts | 地面索引、障礙物、人物及相機 | 先用簡化角色與所選區域的路面，可移動。正式場景完成後接手 | 座椅、門與樓梯保留完整互動條件。交接前後比對地理座標 |
| 開車與車輛狀態，navigation.ts、vehicle-impact-world.ts、vehicle-condition.ts | 道路、橋、交通、動態障礙、攝影機 | 一般車和共用車損邏輯仍在城市層 | 可按選車載入車內裝飾；市區車流及行人不能跟著玩家的 Drive 按鈕延後 |
| Tesla，tesla-controller.ts、tesla-city-world.ts | 玩家選 Tesla、共用車體環境、道路和屋頂高度 | 正式版點選後才 import，原有 preparing 畫面和 localOnly 進入流程保留 | 切勿把一般車共用的 TeslaWorld 一起移走。QA 直接呼叫控制器，會提前準備 |
| 船與玩家航行，boat-controller.ts、water-world.ts | 可航水域、岸線、碼頭及障礙 | 船控制器隨 StreetNavigation 建立 | 船體、浪花及駕駛艙可於選船準備。水域與港區碰撞同時供步行、飛行和落點判斷 |
| 港區、渡輪、航線、背景水上飛機，harbour.ts | 三份 harbour 資料、WaterWorld、建築輪廓 | 公共交通屬於地圖場景 | 可先顯示遠景船與航跡，靠近後換細模。切勿等玩家按 Boat 才運行渡輪 |
| 飛行，flight-controller.ts、flight-world.ts | 海陸支撐、橋面、建築及地標 | 全景時以選擇的機型驗證落點。海上須有起飛空間，陸上要靠合適道路。捷徑可另選 | 機艙、細部幾何和地標碰撞以正式世界為準，切換不得重設飛行動力 |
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

世界模式的列車載入車廂後，先由 `captureLights` 隱藏車內獨立燈光，沿用城市已有的四盞共用燈，再以 `prepareScenePrograms(train.group)` 只編譯新車廂，目標場景仍為全城。完成前使用外部列車模型，禁止提早上車。獨立站體與換乘流程若會改變可見燈光，仍須走原本的全場景準備。回歸時從 Waterfront 入口步行後切回全景，再從廣場進圖書館，檢查 WebGL 警告與控制列遮擋。地形或建物產生器新增讓出點時，離線建模與測試也需完整跑完迭代器，避免只執行第一段。

## 組建與退路

- Node 版本見 package.json。執行 `npm ci`、`npm run build:firebase`，此命令只建置和檢查，不發布。一般 `npm run build` 也會重建資料。開發模式先 `npm run build:city` 再 `ATLAS_BAKED=1 npm run dev`。更改來源或產生器後要重新執行兩步。不要提交生成的二進位檔。
- `?startup=classic` 關閉預算讀取及全景交接，仍包含程式優化，不能當作原始碼基準。HTML 仍可能預取首景檔。缺少解壓或安全摘要能力時也回原始資料路徑。檔案不存在、摘要不符或逾時要回退；真正缺必要 GIS 的情況仍應顯示重試。
- 首景版本由固定名稱的 HTML 引用帶內容雜湊的檔案，主程式另帶資料摘要。部署需一併送出對應的檔案、靜態頁面和 CSP。確認 immutable 規則只用於帶版本的資料。清理舊快取前留意仍在使用舊頁面的分頁。
- 每輪記錄兩個門檻。先量可輸入的相機畫面，再量完整旅程。自動化等全工具時須確認 `.loading-overlay` 和 `[data-city-preview]` 都已消失。
- 冷啟動與回訪使用 `node tools/benchmark-city.mjs http://127.0.0.1:34802/ .cache/run.ndjson 10`。檔案會附加，換新版本請換檔名。實際操作用 `node tools/check-startup-interactions.mjs http://127.0.0.1:34802/ .cache/travel` 及 `node tools/check-optional-modes.mjs http://127.0.0.1:34802/ .cache/optional`，網址換成本機正式建置伺服器。腳本使用 Chrome 和 Playwright，手機為模擬。QA 建置會先準備兩個可選控制器，所以按需匯入驗收要用正式版。
- 下一步先量冷啟動完成後接續的站體和近景工作，尤其是點擊後等候的長幀，再拆分跨區道路相依。現有讓出時間的檢查點保護持續拖曳，尚無法中斷單個同步工廠，也沒有按地區卸載已投入使用的碰撞資料。
