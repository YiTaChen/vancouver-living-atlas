import type { VisualQuality } from './quality';
import type { ClockState } from './clock';
import type { BusVisitSnapshot } from './bus-visit';
import type { SkyTrainTravelSnapshot } from './skytrain-travel-types';
export type Coord = [number, number];
export interface Feature {
  type?: string;
  geometry: { type: string; coordinates: any };
  properties: Record<string, any>;
}
export interface FeatureCollection {
  features: Feature[];
}
export interface TerrainData {
  [key: string]: any;
}
export interface SceneStats {
  busVisit?: BusVisitSnapshot;
  skyTrainTravel?: SkyTrainTravelSnapshot;
  effectiveQuality?: VisualQuality;
  autoQuality?: {
    resolutionScale: number;
    targetFps: number;
    reason: string;
    frameMs: number | null;
    p95Ms: number | null;
    changes: number;
  };
  clock?: ClockState;
  renderWidth?: number;
  renderHeight?: number;
  buildings: number;
  trees: number;
  roads: number;
  fps: number;
  elevation: number;
  distance: number;
  speed?: number;
  trafficStop?: string;
  heading?: number;
  lon?: number;
  lat?: number;
}
export interface Settings {
  trees: boolean;
  buildings: boolean;
  labels: boolean;
  traffic: boolean;
  trains: boolean;
  harbour: boolean;
  terrain: boolean;
  autoRotate: boolean;
  quality: VisualQuality;
  /** User preference is independent of the renderer's effective quality tier.
   * Older callers without this field keep their selected manual preset. */
  qualityMode?: 'auto' | 'manual';
  mode: 'orbit' | 'walk' | 'drive' | 'boat' | 'flight' | 'tesla' | 'rocket';
}
export interface Viewpoint {
  id: string;
  name: string;
  zh: string;
  coord: Coord;
  distance: number;
  targetHeight?: number;
  /** Smaller sites show their map label once the user zooms into the neighbourhood. */
  labelRange?: number;
  /** Minimum visible width in metres at the target when framing a narrow screen. */
  framingWidth?: number;
  azimuth: number;
  elevation: number;
  description: string;
  tag: string;
}
export const VIEWS: Viewpoint[] = [
  {
    id: 'overview',
    name: 'The peninsula',
    zh: '溫哥華全景',
    coord: [-123.13, 49.2885],
    distance: 8700,
    azimuth: 0.68,
    elevation: 0.83,
    tag: '全景',
    description: '從城市天際線到史丹利公園，沿著海岸探索整座半島。',
  },
  {
    id: 'downtown',
    name: 'Downtown',
    zh: '市中心',
    coord: [-123.1205, 49.2824],
    distance: 1800,
    azimuth: 0.55,
    elevation: 0.8,
    tag: '城市',
    description: '高樓與街廓沿著半島展開，西端住宅區逐漸升向市中心的高地。',
  },
  {
    id: 'stanley',
    name: 'Stanley Park',
    zh: '史丹利公園',
    coord: [-123.145, 49.302],
    distance: 2700,
    azimuth: 0.7,
    elevation: 0.86,
    tag: '自然',
    description: '森林、海堤與北側高地。公園的地勢以市政府等高線重建。',
  },
  {
    id: 'science',
    name: 'Science World',
    zh: '科學世界',
    coord: [-123.1032, 49.2734],
    distance: 450,
    azimuth: 0.8,
    elevation: 0.6,
    tag: '地標',
    description: '福溪東端的銀色測地穹頂，是 1986 年世界博覽會留給城市的地標。',
  },
  {
    id: 'canada',
    name: 'Canada Place',
    zh: '加拿大廣場',
    coord: [-123.1114, 49.2888],
    distance: 750,
    azimuth: 2.4,
    elevation: 0.64,
    tag: '海港',
    description:
      '五座白色帆頂面向 Burrard Inlet，港灣、遊輪碼頭與市中心在這裡相遇。',
  },
  {
    id: 'waterfront',
    name: 'Waterfront Station',
    zh: 'Waterfront 海濱車站',
    coord: [-123.11182, 49.28571],
    distance: 350,
    targetHeight: 12,
    azimuth: 2.4,
    elevation: 0.62,
    tag: '地標',
    description: '歷史車站大廳與通往 SeaBus 碼頭的海濱通道。',
  },
  {
    id: 'bcplace',
    name: 'BC Place',
    zh: '卑詩體育館',
    coord: [-123.1120067, 49.2766985],
    distance: 680,
    azimuth: 0.8,
    elevation: 0.78,
    tag: '地標',
    description: '張索、鋼桅與可開合屋頂圍繞球場。',
  },
  {
    id: 'lookout',
    name: 'Harbour Centre',
    zh: '海港中心',
    coord: [-123.1120903, 49.2847656],
    distance: 390,
    targetHeight: 75,
    azimuth: 2.5,
    elevation: 0.56,
    tag: '地標',
    description: '層疊展望台俯瞰港灣與城市。',
  },
  {
    id: 'marine',
    name: 'Marine Building',
    zh: '海洋大廈',
    coord: [-123.117146, 49.287449],
    distance: 186,
    targetHeight: 48,
    azimuth: 0.2,
    elevation: 0.476,
    tag: '地標',
    description: '裝飾藝術風格的退台、垂直線條與雕飾塔冠。',
  },
  {
    id: 'central-library',
    name: 'Central Library',
    zh: '溫哥華中央圖書館',
    coord: [-123.11563, 49.27967],
    distance: 224,
    targetHeight: 20,
    labelRange: 1300,
    azimuth: -0.84,
    elevation: 0.51,
    tag: '地標',
    description: '從 Robson Street 廣場穿過玻璃長廊，走進閱覽室，沿樓梯登上屋頂花園。',
  },
  {
    id: 'fairmont-hotel',
    name: 'Fairmont Hotel Vancouver',
    zh: '費爾蒙溫哥華飯店',
    coord: [-123.1209972, 49.283815],
    distance: 207,
    framingWidth: 60,
    targetHeight: 54,
    labelRange: 1104,
    azimuth: 3.043,
    elevation: 0.7,
    tag: '地標',
    description: '從西喬治亞街抬頭，可以看見逐層退縮的石砌側翼和陡峭的銅屋頂。',
  },
  {
    id: 'art-gallery',
    name: 'Vancouver Art Gallery',
    zh: '溫哥華美術館',
    coord: [-123.1204275, 49.2829196],
    distance: 145,
    framingWidth: 70,
    targetHeight: 12,
    labelRange: 840,
    azimuth: 1.88,
    elevation: 0.55,
    tag: '地標',
    description: '站在西喬治亞街廣場，可正面看見舊省法院的大石柱與中央圓頂。',
  },
  {
    id: 'holy-rosary',
    name: 'Holy Rosary Cathedral',
    zh: '聖玫瑰主教座堂',
    coord: [-123.114551, 49.281919],
    distance: 132,
    framingWidth: 39,
    targetHeight: 34,
    labelRange: 696,
    azimuth: 2.48,
    elevation: 0.49,
    tag: '地標',
    description: '沿 Dunsmuir 街可看見高低不同的雙塔與尖拱石門。',
  },
  {
    id: 'butterfly',
    name: 'The Butterfly',
    zh: 'The Butterfly 蝴蝶大樓',
    coord: [-123.12656, 49.28185],
    distance: 260,
    framingWidth: 42,
    targetHeight: 94,
    labelRange: 1368,
    azimuth: 0.464,
    elevation: 0.56,
    tag: '地標',
    description:
      '從 Nelson 街抬頭看，第一浸信會教堂旁的白色波浪牆板包覆著內縮的藍色玻璃。',
  },
  {
    id: 'qube',
    name: 'The Qube',
    zh: 'The Qube 懸吊大樓',
    coord: [-123.12750575, 49.28900415],
    distance: 148,
    framingWidth: 37,
    targetHeight: 33,
    labelRange: 738,
    azimuth: 3.006,
    elevation: 0.64,
    tag: '地標',
    description:
      '從西喬治亞街看向廣場，可見十二層玻璃樓體懸在中央混凝土核心外側。',
  },
  {
    id: 'sylvia-hotel',
    name: 'The Sylvia Hotel',
    zh: '西爾維亞飯店',
    coord: [-123.14244, 49.28867],
    distance: 105,
    framingWidth: 52,
    targetHeight: 13,
    labelRange: 750,
    azimuth: -1.57,
    elevation: 0.48,
    tag: '地標',
    description: '從英吉利灣沿 Gilford 街走，可看見藤蔓包覆的磚牆和藍色弧形雨棚。',
  },
  {
    id: 'hotel-georgia',
    name: 'Rosewood Hotel Georgia',
    zh: '瑰麗喬治亞飯店',
    coord: [-123.119045, 49.28349],
    distance: 144,
    framingWidth: 68,
    targetHeight: 23,
    labelRange: 1008,
    azimuth: -0.08,
    elevation: 0.53,
    tag: '地標',
    description: '從 Howe 街與西喬治亞街的轉角，可看見直排招牌和舞廳的挑高窗。',
  },
  {
    id: 'dominion-building',
    name: 'Dominion Building',
    zh: '自治領大樓',
    coord: [-123.109712, 49.282933],
    distance: 144,
    framingWidth: 57,
    targetHeight: 22,
    labelRange: 1008,
    azimuth: 0.39,
    elevation: 0.5,
    tag: '地標',
    description: '從勝利廣場抬頭看，赭紅色陶土飾面繞過斜切轉角，上方的曲面斜屋頂嵌著拱窗。',
  },
  {
    id: 'museum-of-vancouver',
    name: 'Museum of Vancouver',
    zh: '溫哥華博物館',
    coord: [-123.144452, 49.276255],
    distance: 240,
    framingWidth: 137,
    targetHeight: 9,
    labelRange: 1680,
    azimuth: -0.25,
    elevation: 0.52,
    tag: '地標',
    description: '在 Vanier 公園看博物館與太空中心共用的建築，籃帽形屋頂從低矮展廳上方升起。',
  },
  {
    id: 'pacific-central',
    name: 'Pacific Central Station',
    zh: '太平洋中央車站',
    coord: [-123.098115, 49.273755],
    distance: 165,
    framingWidth: 105,
    targetHeight: 10,
    labelRange: 1155,
    azimuth: -1.42,
    elevation: 0.4,
    tag: '地標',
    description: '從車站前的公園望向大拱窗，屋頂上可以讀到 PACIFIC CENTRAL。',
  },
  {
    id: 'sun-tower',
    name: 'Sun Tower',
    zh: '太陽大樓',
    coord: [-123.108442, 49.281042],
    distance: 150,
    targetHeight: 37,
    labelRange: 1500,
    azimuth: -2.44,
    elevation: 0.30,
    tag: '地標',
    description: '在 Beatty 與 West Pender 的街角，磚造塔身托起銅穹頂。',
  },
  {
    id: 'hotel-europe',
    name: 'Hotel Europe',
    zh: '歐洲旅館',
    coord: [-123.10345, 49.283405],
    distance: 85,
    targetHeight: 10,
    labelRange: 800,
    azimuth: -1.13,
    elevation: 0.40,
    tag: '地標',
    description: '在 Maple Tree Square 看六層磚造旅館的窄圓角，以及沿兩條街展開的立面。',
  },
  {
    id: 'harbour',
    name: 'Harbour departures',
    zh: '港灣出航',
    coord: [-123.117, 49.292],
    distance: 1100,
    azimuth: -0.45,
    elevation: 0.65,
    tag: '海港',
    description: '水上飛機、直升機與郵輪的港灣航線。',
  },
  {
    id: 'english',
    name: 'English Bay',
    zh: '英吉利灣',
    coord: [-123.1431, 49.286],
    distance: 1200,
    azimuth: 0.95,
    elevation: 0.63,
    tag: '海灘',
    description: '沙灘、海堤與西端住宅區，構成溫哥華面向夕陽的海岸。',
  },
  {
    id: 'railway',
    name: 'Waterfront railway',
    zh: '海濱鐵路',
    coord: [-123.1044, 49.2849],
    distance: 500,
    azimuth: 0.05,
    elevation: 0.68,
    tag: '鐵路',
    description: '沿著煤氣鎮海濱的軌道，觀看蒸汽列車與白煙。',
  },
  {
    id: 'skytrain',
    name: 'SkyTrain',
    zh: 'SkyTrain 天車',
    coord: [-123.103, 49.2758],
    distance: 480,
    azimuth: 1.0,
    elevation: 0.7,
    tag: '大眾運輸',
    description: '科學世界附近的高架電動列車。',
  },
  {
    id: 'falsecreek',
    name: 'False Creek',
    zh: '福溪',
    coord: [-123.124, 49.2728],
    distance: 2100,
    azimuth: 0.8,
    elevation: 0.76,
    tag: '水岸',
    description:
      'Burrard、Granville 與 Cambie 三座橋串起南北兩岸；小渡輪穿梭水面。',
  },
  {
    id: 'lions',
    name: 'Lions Gate',
    zh: '獅門大橋',
    coord: [-123.137, 49.3134],
    distance: 1500,
    azimuth: 1.8,
    elevation: 0.65,
    tag: '橋樑',
    description: '綠色懸索橋從公園的北端跨越 First Narrows，通向北岸山林。',
  },
];
export const DEFAULT_SETTINGS: Settings = {
  trees: true,
  buildings: true,
  labels: true,
  traffic: true,
  trains: true,
  harbour: true,
  terrain: true,
  autoRotate: false,
  quality: 'balanced',
  qualityMode: 'auto',
  mode: 'orbit',
};
