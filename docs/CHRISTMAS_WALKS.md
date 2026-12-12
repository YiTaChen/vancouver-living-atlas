# 溫哥華聖誕夜景

在「環繞」模式開啟時鐘，往下捲到「聖誕街燈與裝飾」。開關預設開啟。點選「聖誕夜景」的地點會把遊戲時鐘調至 21:00，停用自動旋轉，開啟建築圖層，並保留目前天氣和時間流速。Robson 街燈也會開啟樹木圖層。想長時間停留在同一個夜晚，可關掉「讓時間流動」。

| 地點 | 觀賞重點 | 設計參考 |
| --- | --- | --- |
| 美術館北廣場 | 約 19 公尺的主樹上有白色雪花、金色樹頂星與彩色燈串。禮物底座旁有兩座暖白光麋鹿。 | [Destination Vancouver 冬季散步](https://www.destinationvancouver.com/inspirations/city/christmas-lights-in-vancouver) 與 [2024 點燈現場](https://vancouver.keizai.biz/headline/2888/) |
| Jack Poole Plaza | 六座雪頂木屋圍繞三層風車塔。從南側入口走入，靠近攤位看木雕、杯具、櫥架與燈牌。 | [市集官方介紹](https://www.vancouverchristmasmarket.com/news-media/) 與 [2024 市集報導](https://www.narcity.com/vancouver/vancouver-christmas-market-2024-starting-heres-what-to-expect) |
| Burrard 街的 St. Paul’s Hospital | 多色星框、垂直燈串與 HOPE 燈牌橫跨三段建築正面。 | [Lights of Hope 歷年裝置](https://www.pcl.com/ca/en/insights/bright-lights-bring-hope-for-the-holidays) |
| Canada Place | 帆頂在夜裡呈現紅綠交錯的光，外側步道有 15 棵小樹。賞帆時暫時保留屋頂，改看室內仍可使用原有的剖面功能。 | [2023 Canada Place 海濱實景](https://miss604.com/2023/12/5-photo-ops-at-christmas-at-canada-place/) |
| Robson Street | 金色球燈、繞柱燈串和跨街垂燈。也可以到 Gastown 的 Water Street 看紅蝴蝶結花圈，到 Yaletown 找冰晶燈。 | [Robson 商圈歷年節日活動](https://robsonstreet.ca/2021/11/christmas-in-vancouver-shop-dine-and-be-merry-onrobson/) 和 [2024 冬季購物街景](https://www.destinationvancouver.com/inspirations/city/winter-shopping-under-holiday-twinkling-lights) |

這是取材自不同年份的遊戲場景。建築位置沿用專案地圖，樹高、市集規模、燈光、街區配色和活動時間經過遊戲化調整。以上連結為視覺參考，遊戲模型、線條和光點皆由程式建立，沒有嵌入活動照片。

## 實作與驗收

- 每處場景共用一批實體幾何與一批發光點。風車葉片與端點燈共用旋轉時間和軸心。發光、燈串閃爍及地面暖光在著色器中處理。
- 每幀最多建立一個附近場景，離開範圍或關閉圖層時釋放資源。街燈和樹冠使用真實路燈和樹木位置。支架損壞後會重建相應燈串。
- 主樹、雕塑、攤位、桌子及風車塔會影響地面通行。中間走道保持暢通。觀景遊客使用行人系統剩餘名額，待在拍照處或攤位旁，沒有新增互動任務。
- 回歸測試包含花燈幾何、開關、夜間材質、資源釋放、行人數量與通行空間。可從專案根目錄執行 `node --test tests/holiday-sites.test.mjs`。
