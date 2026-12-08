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
    id: 'prospect-point',
    name: 'Prospect Point',
    zh: 'Prospect Point 觀景台',
    coord: [-123.142365, 49.313568],
    distance: 275,
    targetHeight: 2,
    labelRange: 3400,
    azimuth: -0.68,
    elevation: 0.42,
    tag: '自然',
    description: '從崖頂望向獅門大橋，白色航標位於下方海堤。',
  },
  {
    id: 'brockton-point',
    name: 'Brockton Point Lighthouse',
    zh: 'Brockton Point 燈塔',
    coord: [-123.117, 49.30089],
    distance: 78,
    targetHeight: 5,
    labelRange: 3400,
    azimuth: 1.26,
    elevation: 0.29,
    tag: '自然',
    description: '紅白燈塔跨在海堤步道上，拱門兩側通向港邊。',
  },
  {
    id: 'beaver-lake',
    name: 'Beaver Lake',
    zh: '海狸湖',
    coord: [-123.1394, 49.30468],
    distance: 260,
    targetHeight: 0,
    labelRange: 3400,
    azimuth: 0.7,
    elevation: 0.66,
    tag: '自然',
    description: '沿碎石步道看睡蓮、挺水植物與森林環繞的淡水湖。',
  },
  {
    id: 'siwash-rock',
    name: 'Siwash Rock',
    zh: 'Siwash Rock 海蝕柱',
    coord: [-123.156018, 49.308752],
    distance: 103,
    targetHeight: 7,
    labelRange: 3400,
    azimuth: -1.55,
    elevation: 0.26,
    tag: '自然',
    description: '帶著樹冠的海蝕柱立在西岸海堤外，崖頂步道可以俯瞰岩柱。',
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
