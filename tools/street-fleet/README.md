# Atlas 車輛外觀

街車由 12 款可收藏車與 Harbour Unit 警車組成。車庫和駕駛共用同一份實體車身和可旋轉的四個輪組。車庫用軟體光柵化顯示棚燈、地板反射和玻璃後的座椅輪廓。遊戲使用當下的天空與街道光照。各款車仍共用 Classic 座艙與駕駛碰撞外框。

## 修改模型

- 修改 `lib/city/street-car-specs.ts` 的車身尺寸或車色。已收藏車保留玩家原本取得的顏色。
- 車身中心保持在原點。`axle` 是半軸距，`axleOffset` 是兩軸中點相對車身中心的縱向偏移，正值朝向車頭。`track` 是單側輪心到車輛中線的距離。改動這些值時，請一併檢查輪拱高度、門縫、前後懸與轉向空間，並重烘陰影。
- 在 `lib/city/assets` 內，`street-shell.ts` 定義鈑件曲線和輪拱，`street-canopy.ts` 定義車窗與頂篷，`street-fascia.ts` 定義前後燈組和保桿，`street-trim.ts` 定義門縫、配件與塗裝，`street-wheel.ts` 定義輪組。
- 遊戲採用公尺、+Y 朝上、+Z 朝前。Blender 的座標轉換為 (x, -z, y)。每個 Collection 含一個車身與四顆輪胎，輪胎共用該車型的單一幾何資料。Blender 檔是可編輯的輸出，直接修改它不會回寫遊戲的 TypeScript 模型。
- 原本的 Classic、Roadster 和 Tesla 使用各自的模型與控制器。外觀調整位於 `assets/original-car-finish.ts`，三者不屬於收藏車匯出檔。

## 重建 Blender 資料

在專案根目錄以 Blender 4.5 LTS 和專案支援的 Node 版本執行。第一步會重建共用倒角。若只改造型，可從擷取網格開始。保留已追蹤的兩個 JSON，擷取時會跳過舊的陰影資料。

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/street-fleet/bevel.py
node tools/street-fleet/capture.mjs work/fleet
blender --background --factory-startup --python-exit-code 1 --python tools/street-fleet/bake.py -- work/fleet work/Atlas-Fleet.blend
node --test tests/street-proportions.test.mjs tests/vehicle-grounding.test.mjs tests/fleet-exterior-finish.test.mjs tests/street-fleet.test.mjs tests/close-traffic.test.mjs tests/original-car-finish.test.mjs tests/curb-patrol.test.mjs
```

`bake.py` 用車身和四輪共同建立 BVH，再以每個頂點 20 條短射線估算局部環境遮蔽。以 4 位元量化及游程編碼產生 `street-shadow.json`。改變座標或頂點順序時需要重新烘焙。遊戲不會載入 Blender 工程檔。

## 效能與驗收

高細節車型含四輪約 4.1 萬至 5.3 萬個三角形。車流依最後的攝影機位置與視野選擇 14 公尺內最近的三輛車。背景執行緒一次建立一款，最多快取六款。未備妥前顯示原本的近距離層級。缺乏模組 Worker 的環境使用同步備援，首次接近可能停頓。

重新建置後，請到 Robson 步行接近車輛，確認前後輪會隨行駛旋轉。開啟車庫旋轉模型，確認門縫、前後燈組、原車色和輪圈。切回駕駛後，驗證第三人稱、車損復原與車款切換。
