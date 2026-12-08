# 從海面看 Coal Harbour，駕駛視角改版對照

前一版為 `de9bd73`。遊戲前後畫面固定了相機座標、朝向、視角、畫面尺寸、日照與畫質。地面實拍與遊戲從相近街口朝同一棟住宅取景。

## 橫向駕駛

上方長列收合後，原先被選單蓋住的海岸可以直接看見。點頁首的「探索模式」可以切換交通工具。

![同一滑行機位下的手機橫向介面，左為前一版，右為本次改版](compare-touch.jpg)

## 浮筒入水與轉彎

兩版從相同初始狀態開始，以同樣的油門和轉向輸入滑行。觀察機尾左右的白沫如何從浮筒出發，進入彎道後兩側如何分開。[觀看 4.8 秒同步前後影片](compare-taxi-motion.mp4)

## 八棟住宅的海上輪廓

從海面上方 6.5 公尺往南看，圖中標出 Three、Two、One Harbour Green 及 Carina。沿岸的 Callisto、1650 Bayshore Drive，以及再往內街的 Cardero 和 The Melville 也各有針對輪廓與立面所做的細節。[建築照片及模型資料來源](../../HARBOUR_SOURCES.md)

![上下為同機位前後圖，標出前三棟 Harbour Green 及 Carina](coal-harbour-from-the-water.jpg)

沿 Thurlow 街口往上看，Two Harbour Green 的陽台底、頂層退台和較低的玻璃裙樓可以分別辨認。遊戲中的板厚、出挑距離及色澤依實拍估算。

![左為實拍，中為前一版，右為改版後的 Two Harbour Green](two-harbour-green-photo-and-game.jpg)

左圖攝影為 Klazu 的〈Two Harbour Green〉，依 CC BY-SA 4.0 提供。照片經等比例縮放並與遊戲畫面並排，照片部分沿用相同授權。[照片與作者](https://commons.wikimedia.org/wiki/File:Two_Harbour_Green.jpg) · [授權全文](https://creativecommons.org/licenses/by-sa/4.0/)

## 手機版測試條件

Chrome 在 844 × 390 觸控視窗完成飛機加油門、船舶操舵、汽車拖放與搖桿行駛，並測過切到直向和回總覽。兩版在相同的平衡畫質、相機位置及 16.11 m/s 滑行狀態，用 WebGL GPU 計時器交錯測了 20 對畫面。舊／新中位數為 32.76／32.77 ms，P95 為 33.20／33.19 ms，每幀繪製呼叫為 757／759 次。測試機是 Mac 的 Radeon Pro 560X；這組數據用來比較改版成本，實體手機的幀率取決於機型與散熱狀態。
