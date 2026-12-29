import { addProspectLookout } from './prospect-lookout';
import { prospectBluff } from './prospect-bluff';
import { addBrocktonLighthouse } from './brockton-lighthouse';
import { CityInteractions } from './city-interactions';
import { CityStreetFurniture } from './street-furniture-world';
import { VehicleImpactWorld } from './vehicle-impact-world';
import { ImpactFeedback } from './vehicle-impact-feedback';
import { VehicleDriftEffects } from './vehicle-drift-effects';
import { SkyTrainWorldTravel as SkyTrainTravel } from './skytrain-world-travel';
import { FlightController } from './flight-controller';
import type { TeslaController } from './tesla-controller';
import type { RocketController } from './rocket-controller';
import { clearOrbitGesture, orbitDamping } from './orbit-lifecycle';
import { paintStartupProgress } from './startup-progress';
import { GraphicsUnavailableError } from './startup-error';
import { ScenePreparationQueue } from './scene-preparation';
import { PublicInteriors } from './interiors';
import { LibraryVisit } from './library-visit';
import { trimLibraryTerrainTriangle } from './library-excavation';
import { isMobileGraphics, supportsHDRTarget } from './graphics-profile';
import { SkyEffects } from './sky-effects';
import { readSeasonSettings, type SeasonSettings } from './season-settings';
import { SnowCover } from './snow-cover';
import { Snowfall } from './snowfall';
import { SnowTracks } from './snow-tracks';
import { gallerySite } from './gallery-site';
import { ChristmasLayer } from './christmas';
import {
  AtmosphereEnvironment,
  applyAtmosphereSky,
  installAtmosphereSky,
  normalizeAtmosphere,
  sampleAtmosphere,
  type AtmosphereMode,
} from './atmosphere';
import { createBeachAmenities } from './beach-amenities';
import { createResidentialGround } from './residential-ground';
import { installSSAOBlur4 } from './ssao-blur4';
import { trackSSAOResources } from './ssao-resources';
import { SSAOExclusions } from './ssao-exclusions';
import { installSSAOVisibility } from './ssao-visibility';
import {
  shadowCoverage,
  SHADOW_DEPTH,
  type ShadowCoverage,
} from './shadow-policy';
import { LandmarkGpuWarmup } from './gpu-landmark-warmup';
import { withRendererState } from './renderer-state';
import { stageStartup } from './stage-startup';
import { warmComposer } from './warm-composer';
import { CityPedestrians } from './city-life/city-pedestrians';
import { installPedestrianOverrideMaterial } from './city-life/pedestrian-renderer';
import type { LandmarkWorkerClient } from './landmark-worker-client';
import { createStartupQA } from './startup-qa';
import { createStartupDataLoader } from './startup-data';
import {
  createRuntimePerformanceDiagnostics,
  runtimePerformanceFlags,
  type RuntimePerformanceDiagnostics,
} from './runtime-performance';
import { HolidayMusic } from './holiday-music';
import { CitySoundscape } from './city-soundscape';
import { CitySoundscapeWorld } from './city-soundscape-world';
import { BeachGround, type BeachCoastData } from './beach-ground';
import { enterLocalMap, finishLocalMapTransition } from './local-map-camera';
import { createRoadSurfaces } from './road-surfaces';
import { harmonizeGround } from './harmonize-ground';
import { TravelReturn } from './travel-return';
import { TravelOcclusion } from './travel-occlusion';
import { prepareScenePrograms } from './prepare-scene-programs';
import { retryCityMaterials } from './material-library';
import type { TravelMode } from './placement-geometry';
import type { TravelView } from './travel-camera';
import * as THREE from 'three';
import { deadmanGroundColour } from './deadman-cover';
import { MapLabelLayout } from './map-label-layout';
import { LocalMinimap, minimapPose, minimapWorldPoint } from './minimap';
import { DiscoveryMarker, type DiscoveryTarget } from './discovery-marker';
import type { LandmarkDetail } from './landmark-detail';
import { FacadeDetails } from './facade-details';
import { ArchitecturalDetails } from './architecture-details';
import { RobsonBurrardDetails } from './robson-burrard-details';
import {
  streetPilotLightingWeight,
  streetPilotLightingMultipliers,
} from './street-pilot-lighting';
import { createBuildingBodies } from './building-bodies';
import { addCoalHarbourTowers } from './coal-harbour-towers';
import { createSkyTrainGuidewayUniforms } from './skytrain-guideway-clearance';
import type { DetailedTrees } from './detailed-trees';
import { QUALITY, qualityPixelRatio } from './quality';
import { AutoQualityController } from './auto-quality';
import { AutoSceneTracker } from './auto-scene';
import {
  SceneryMotionTracker,
  DetailWorkBudget,
  type SceneryMotionState,
} from './scenery-motion';
import { DEFAULT_LOCALE, translate, viewText, type Locale } from '../i18n';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OrbitRenderPass } from './orbit-render-pass';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import Delaunator from 'delaunator';
import { frontageSteps } from './streetfronts';
import type { StreetscapeKit } from './streetscape-kit';
import { bridgeSteps } from './bridges';
import { prepareCausewaySteps } from './causeway';
import { makeContext } from './context';
import type { StreetNavigation } from './navigation';
import { StreamingStreetNavigation } from './navigation-ground';
import { MapPlacement } from './placement';
import { CityClock, type ClockState } from './clock';
import { landmarkSteps } from './landmarks';
import type { SiwashRockDetail } from './siwash-rock-detail';
import { createRailway, updateRailway, type Railway } from './railway';
import type { TrainKind } from './rail-path';
import { WaterWorld } from './water-world';
import { createHarbour, updateHarbour, type Harbour } from './harbour';
import { addSailingWaves, makeSeaGeometry } from './water-waves';
import type { HarbourKind } from './harbour-path';
import landmarkFootprints from './landmark-footprints.json';
import { BusCabinVisit } from './bus-visit';
import { BusWorldService } from './bus-world-service';
import type { BusVisitDetail } from './bus-visit-policy';
import {
  natureSteps,
  trafficSteps,
  updateTraffic,
  wrapNightStreetMaterials,
  type Traffic,
} from './environment';
import {
  project,
  unproject,
  sampleTerrain,
  rings,
  lines,
  inPolygon,
  hash,
} from './geo';
import {
  VIEWS,
  DEFAULT_SETTINGS,
  type FeatureCollection,
  type Feature,
  type Settings,
  type SceneStats,
  type Viewpoint,
} from './types';

import { canStream, readPack, stageCity, matchesDigest } from './startup-cache';
import { requestBuildingPlan } from './startup-buildings';
import type { BuildingPlan } from './building-bodies';
import { runSteps } from './startup-steps';
import { StartupModels } from './startup-models';
import { StartupQueue } from './startup-queue';
import { StartupInputs } from './startup-inputs';
import type { Departure, TripPhase } from './startup-destinations';
import { StartupOverview } from './startup-overview';
export class CityEngine {
  private overview: StartupOverview | null = null;
  startupModels?: StartupModels;
  startupStation?: import('./startup-station').StartupStation;
  runtimePerformance: RuntimePerformanceDiagnostics | null = null;
  soundscape: CitySoundscape | null = null;
  readonly holidayMusic = new HolidayMusic();
  private soundscapeWorld: CitySoundscapeWorld | null = null;
  startupQA =
    process.env.VANCOUVER_VISUAL_QA === '1' ? createStartupQA() : null;
  clock = new CityClock();
  lastLightUpdate = 0;
  lastLightHour = -1;
  private pilotBaseLighting = sampleAtmosphere(14);
  private pilotLightingCheckedAt = -Infinity;
  private pilotLightingWeight = -1;
  lastShadowHour = -1;
  lastSolarShadowUpdate = 0;
  visibilityChange = () => {
    if (this.disposed) return;
    if (document.hidden) this.clearHeldInput();
    this.runtimePerformance?.setVisible(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
    );
    this.soundscape?.setPageActive(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
    );
    this.holidayMusic?.setPageActive(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
    );
    this.pedestrians?.setHidden(
      document.hidden || this.pageSuspended || this.cabinDisplayActive,
    );
    this.autoQuality?.resetTiming();
    this.autoTimingNeedsAnchor = true;
    this.sceneryMotionTracker?.reset();
    this.clock.setVisible(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
      performance.now(),
    );
  };
  locale: Locale = DEFAULT_LOCALE;
  scene = new THREE.Scene();
  season = readSeasonSettings();
  readonly snowCover = new SnowCover();
  private snowfall?: Snowfall;
  private snowTracks?: SnowTracks;
  christmas?: ChristmasLayer;
  private seasonTime = 0;
  environmentTarget: THREE.WebGLRenderTarget | null = null;
  private environmentCache: AtmosphereEnvironment | null = null;
  atmosphere: AtmosphereMode = 'clear';
  extraTextures = new Set<THREE.Texture>();
  contextLost = false;
  compatibleGraphics = false;
  pedestrians: CityPedestrians | null = null;
  lastShadowCamera = new THREE.Vector3(Infinity, Infinity, Infinity);
  sky = new Sky();
  skyEffects!: SkyEffects;
  composer: EffectComposer | null = null;
  renderPass: RenderPass | null = null;
  fxaa: ShaderPass | null = null;
  // A BFCache entry retains this exact document and React tree. Disposing its
  // canvas on persisted pagehide would leave a dead city when Back restores it.
  pageSuspended = false;
  /** A separate cabin display owns the foreground canvas while the city rests. */
  cabinDisplayActive = false;
  private suspendedAt = 0;
  private renderReady = false;
  private loadAbort = new AbortController();
  pageHide = (event: PageTransitionEvent) => {
    if (event.persisted) this.suspendPage();
    else this.destroy();
  };
  pageShow = (event: PageTransitionEvent) => {
    if (event.persisted) this.resumePage();
  };
  private graphicsContextLost = (event: Event) => {
    if (this.disposed) return;
    event.preventDefault();
    this.contextLost = true;
    // A restored GL context does not restore our rendered PMREM/shadow contents.
    // Release this engine and expose the existing explicit reload action.
    this.failInitialization(new Error('graphics-context-lost'));
  };
  ssao: SSAOPass | null = null;
  aoExclusions: SSAOExclusions | null = null;
  shadowCoverageState: ShadowCoverage | null = null;
  roadMaterials = new Map<string, THREE.MeshStandardMaterial>();
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  buildings = new THREE.Group();
  vegetation = new THREE.Group();
  detailedTrees: DetailedTrees | null = null;
  facadeDetails: FacadeDetails | null = null;
  architecturalDetails: ArchitecturalDetails | null = null;
  streetShowcase: RobsonBurrardDetails | null = null;
  streetscapeKit: StreetscapeKit | null = null;
  streetFurniture: CityStreetFurniture | null = null;
  roads = new THREE.Group();
  terrain = new THREE.Group();
  landmarks = new THREE.Group();
  landmarkDetails: LandmarkDetail[] = [];
  siwashRock: SiwashRockDetail | null = null;
  interiors: PublicInteriors | null = null;
  libraryVisit: LibraryVisit | null = null;
  libraryGroundCover: THREE.Mesh | null = null;
  landmarkWorker: LandmarkWorkerClient<THREE.Group> | null = null;
  landmarkWarmup: LandmarkGpuWarmup | null = null;
  prepareLandmark?: (
    group: THREE.Group,
    signal: AbortSignal,
    holder: THREE.Group,
  ) => void | Promise<void>;
  trafficGroup = new THREE.Group();
  traffic: Traffic | null = null;
  railway: Railway | null = null;
  harbour: Harbour | null = null;
  sailingWaves: ReturnType<typeof addSailingWaves> | null = null;
  navigation: StreetNavigation | null = null;
  vehicleImpacts: VehicleImpactWorld | null = null;
  impactFeedback: ImpactFeedback | null = null;
  driftEffects: VehicleDriftEffects | null = null;
  busVisit: BusCabinVisit | null = null;
  busWorldService: BusWorldService | null = null;
  skyTrainTravel: SkyTrainTravel | null = null;
  interactions: CityInteractions | null = null;
  busVisitDetail: BusVisitDetail = 'auto';
  flight: FlightController | null = null;
  tesla: TeslaController | null = null;
  // The mode selector is the first consumer. Keep shared vehicle damage
  // and per-building ranges in the city; only defer the private controllers.
  async prepareRocket() {
    if (this.disposed) return null;
    if (!this.rocket) {
      const { RocketController } = await import('./rocket-controller');
      if (this.disposed) return null;
      this.rocket ??= new RocketController(this);
      performance.mark('atlas.rocket.controller');
    }
    return this.rocket;
  }
  async prepareTesla() {
    if (this.disposed) return null;
    if (!this.tesla) {
      const { TeslaController } = await import('./tesla-controller');
      if (this.disposed) return null;
      this.tesla ??= new TeslaController(this);
      performance.mark('atlas.tesla.controller');
    }
    return this.tesla;
  }
  rocket: RocketController | null = null;
  onRocketMode: (mode: 'orbit' | 'rocket') => void = () => {};
  onTeslaMode: (mode: 'orbit' | 'tesla') => void = () => {};
  onFlightMode: (mode: 'orbit' | 'flight') => void = () => {};
  placement: MapPlacement | null = null;
  travelReturn: TravelReturn;
  travelOcclusion: TravelOcclusion | null = null;
  private readonly occlusionSubject = new THREE.Vector3();
  settings = { ...DEFAULT_SETTINGS };
  readonly autoQuality = new AutoQualityController();
  private readonly qualityView = new AutoSceneTracker();
  private autoTimingNeedsAnchor = true;
  private readonly sceneryMotionTracker = new SceneryMotionTracker();
  sceneryMotion: SceneryMotionState | null = null;
  detailWorkBudget: DetailWorkBudget | null = null;
  private lastAppliedPixelRatio = 0;
  stats: SceneStats = {
    buildings: 0,
    trees: 0,
    roads: 0,
    fps: 0,
    elevation: 0,
    distance: 0,
  };
  data: Record<string, any> = {};
  sceneryPreparation = new ScenePreparationQueue();
  landPolys: number[][][][] = [];
  beachGround!: BeachGround;
  parkPolys: { name: string; poly: number[][][] }[] = [];
  sun = new THREE.DirectionalLight(0xffecd0, 3);
  ambient = new THREE.HemisphereLight(0xc9e7ff, 0x66746b, 2.2);
  water!: THREE.Mesh;
  waterWorld!: WaterWorld;
  uniforms = {
    night: { value: 0 },
    time: { value: 0 },
    skyHorizon: { value: new THREE.Color() },
    skyZenith: { value: new THREE.Color() },
    gallery: { value: 0 },
    festival: { value: 0 },
    skyTrainReplacement: { value: new THREE.Vector4(-1, 0, 0, 0) },
    ...createSkyTrainGuidewayUniforms(),
  };
  disposed = false;
  frame = 0;
  resizeObserver: ResizeObserver;
  lastTime = 0;
  fpsAt = 0;
  frames = 0;
  transition: null | {
    localMap?: boolean;
    fromQuaternion?: THREE.Quaternion;
    toQuaternion?: THREE.Quaternion;
    start: number;
    duration: number;
    from: THREE.Vector3;
    to: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
  } = null;
  onTravelReturnChange: (mode: TravelMode | null) => void = () => {};
  onTravelResume: (mode: TravelMode) => void = () => {};
  onLocalOrbit: () => void = () => {};
  onTravelView: (view: TravelView) => void = () => {};
  onStats: (s: SceneStats) => void;
  onReady: () => void;
  onError: (s: string) => void;
  raf = 0;
  private readonly mapLabelLayout = new MapLabelLayout();
  labelElements: {
    element: HTMLButtonElement;
    position: THREE.Vector3;
    id: string;
    range: number;
  }[] = [];
  minimap: LocalMinimap | null = null;
  discoveryTarget: DiscoveryTarget | null = null;
  private discoveryMarker: DiscoveryMarker | null = null;
  constructor(
    public container: HTMLElement,
    onStats: (s: SceneStats) => void,
    onReady: () => void,
    onError: (s: string) => void,
    private onProgress: (percent: number) => void = () => {},
    private onOverview: () => void = () => {},
  ) {
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.mark('engine.constructor.body.begin');
      this.startupQA?.begin('constructor.body');
      this.startupQA?.begin('constructor.renderer-controls');
    }
    this.onStats = onStats;
    this.onReady = onReady;
    this.onError = onError;
    try {
      this.camera = new THREE.PerspectiveCamera(
        42,
        container.clientWidth / container.clientHeight,
        2,
        45000,
      );
      try {
        this.renderer = new THREE.WebGLRenderer({
          antialias: false,
          alpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        });
      } catch (cause) {
        throw new GraphicsUnavailableError(cause);
      }
      if (process.env.VANCOUVER_VISUAL_QA === '1') {
        const flags = runtimePerformanceFlags(location.search);
        this.runtimePerformance = createRuntimePerformanceDiagnostics({
          ...flags,
          gpuContext: flags.gpu
            ? (this.renderer.getContext() as WebGL2RenderingContext)
            : null,
        });
      }
      // Three lazily reads and caches this driver limit. Query it before
      // shader linking can make the first textured draw wait on that queue.
      this.renderer.capabilities.getMaxAnisotropy();
      this.compatibleGraphics =
        isMobileGraphics(navigator.userAgent, navigator.maxTouchPoints) ||
        new URLSearchParams(location.search).get('graphics') === 'compatible' ||
        !supportsHDRTarget(this.renderer);
      if (this.compatibleGraphics) this.settings.quality = 'balanced';
      this.renderer.domElement.dataset.graphics = this.compatibleGraphics
        ? 'compatible'
        : 'hdr';
      this.lastAppliedPixelRatio = this.pixelRatio();
      if (this.lastAppliedPixelRatio !== 1)
        this.renderer.setPixelRatio(this.lastAppliedPixelRatio);
      this.renderer.setSize(container.clientWidth, container.clientHeight);
      this.renderer.info.autoReset = false;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.13;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.shadowMap.enabled = !this.compatibleGraphics;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.domElement.setAttribute(
        'aria-label',
        translate(this.locale, 'canvasLabel'),
      );
      this.renderer.domElement.tabIndex = 0;
      container.appendChild(this.renderer.domElement);
      this.renderer.domElement.addEventListener(
        'webglcontextlost',
        this.graphicsContextLost,
      );
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.travelReturn = new TravelReturn(this);
      this.travelReturn.attach();
      this.controls.enableDamping = true;
      this.controls.dampingFactor = orbitDamping(0);
      this.controls.minDistance = 28;
      this.controls.maxDistance = 18000;
      this.controls.maxPolarAngle = Math.PI * 0.485;
      this.controls.screenSpacePanning = false;
      this.controls.zoomSpeed = 0.75;
      this.controls.rotateSpeed = 0.65;
      this.controls.addEventListener('start', () => {
        this.qualityView.gesture(performance.now());
        this.christmas?.releaseSanta();
        this.transition = null;
      });
      this.sky.scale.setScalar(35000);
      // The dome projects to the far plane. Let already opaque surfaces
      // reject hidden atmospheric fragments before shading clouds.
      this.sky.renderOrder = 10000;
      installAtmosphereSky(this.sky);
      applyAtmosphereSky(
        this.sky,
        sampleAtmosphere(this.clock.hour, this.atmosphere),
      );
      this.scene.add(this.sky);
      this.skyEffects = new SkyEffects(this.scene);
      for (const root of [
        this.terrain,
        this.roads,
        this.buildings,
        this.landmarks,
      ])
        this.snowCover.watch(root);
      this.snowCover.watch(this.vegetation, 'forest');
      if (process.env.VANCOUVER_VISUAL_QA === '1') {
        this.startupQA?.end('constructor.renderer-controls');
        this.startupQA?.begin('constructor.environment-pmrem');
      }
      if (!this.compatibleGraphics) {
        this.environmentCache = new AtmosphereEnvironment(
          this.renderer,
          this.sky,
        );
        this.environmentTarget = this.environmentCache.get(
          this.atmosphere,
          sampleAtmosphere(this.clock.hour, this.atmosphere).environmentPhase,
        );
        this.scene.environment = this.environmentTarget.texture;
      }
      if (process.env.VANCOUVER_VISUAL_QA === '1') {
        this.startupQA?.end('constructor.environment-pmrem');
        this.startupQA?.begin('constructor.scene-and-events');
      }

      this.scene.add(
        this.ambient,
        this.sun,
        this.buildings,
        this.vegetation,
        this.roads,
        this.terrain,
        this.landmarks,
        this.trafficGroup,
      );
      this.sun.position.set(-2500, 3600, 1400);
      this.sun.castShadow = this.renderer.shadowMap.enabled;
      Object.assign(this.sun.shadow.camera, {
        left: -2700,
        right: 2700,
        top: 2700,
        bottom: -2700,
        near: SHADOW_DEPTH.near,
        far: SHADOW_DEPTH.far,
      });
      this.sun.shadow.mapSize.set(2048, 2048);
      this.sun.shadow.bias = -0.0002;
      this.sun.shadow.normalBias = 1.2;
      this.scene.add(this.sun.target);
      this.scene.background = new THREE.Color(0xbdd9e3);
      this.scene.fog = new THREE.FogExp2(0xbdd9e3, 0.000027);
      this.flyTo('overview', false);
      const logicalSize = new THREE.Vector2();
      this.resizeObserver = new ResizeObserver(() => {
        if (this.disposed || this.contextLost) return;
        const w = container.clientWidth,
          h = container.clientHeight;
        if (!w || !h) return;
        this.renderer.getSize(logicalSize);
        if (logicalSize.x !== w || logicalSize.y !== h) {
          this.camera.aspect = w / h;
          this.camera.updateProjectionMatrix();
          this.renderer.setSize(w, h);
          this.composer?.setSize(w, h);
        }
        this.resizeQuality();
      });
      this.resizeObserver.observe(container);
      if (process.env.VANCOUVER_VISUAL_QA === '1') {
        this.startupQA?.end('constructor.scene-and-events');
      }
    } catch (error) {
      // The caller cannot destroy an instance whose constructor never returned.
      this.destroy();
      throw error;
    }
    document.addEventListener('visibilitychange', this.visibilityChange);
    window.addEventListener('pagehide', this.pageHide);
    window.addEventListener('pageshow', this.pageShow);
    this.load().catch((error) => this.failInitialization(error));
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.end('constructor.body');
      this.startupQA?.mark('engine.constructor.body.end');
    }
  }
  private failInitialization(error: unknown) {
    if (this.disposed) return;
    const message = this.contextLost
      ? 'graphics-context-lost'
      : error instanceof Error
        ? error.message
        : String(error);
    if (process.env.VANCOUVER_VISUAL_QA === '1') this.startupQA?.fail(error);
    console.error('Vancouver scene initialization failed', error);
    this.destroy();
    this.onError(message);
  }
  private clearHeldInput() {
    if (this.controls) clearOrbitGesture(this.controls);
    this.navigation?.blur();
    this.flight?.clearInput();
    this.tesla?.clearInput();
    this.rocket?.clearInput();
    this.skyTrainTravel?.clearInput();
    this.busVisit?.clearInput();
    this.interactions?.clear();
    this.travelReturn?.clearGesture();
    this.placement?.cancel();
  }
  private suspendPage() {
    if (this.disposed || this.pageSuspended) return;
    this.pageSuspended = true;
    this.runtimePerformance?.setVisible(false);
    this.soundscape?.setPageActive(false);
    this.holidayMusic?.setPageActive(false);
    this.suspendedAt = performance.now();
    this.clock.setVisible(false, this.suspendedAt);
    this.pedestrians?.setHidden(true);
    this.autoQuality?.resetTiming();
    this.autoTimingNeedsAnchor = true;
    this.sceneryMotionTracker?.reset();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.clearHeldInput();
  }
  private resumePage() {
    if (this.disposed || this.contextLost || !this.pageSuspended) return;
    const now = performance.now();
    if (this.transition)
      this.transition.start += Math.max(0, now - this.suspendedAt);
    this.pageSuspended = false;
    this.runtimePerformance?.setVisible(
      !document.hidden && !this.cabinDisplayActive,
    );
    this.soundscape?.setPageActive(
      !document.hidden && !this.cabinDisplayActive,
    );
    this.holidayMusic?.setPageActive(
      !document.hidden && !this.cabinDisplayActive,
    );
    this.clearHeldInput();
    this.clock.resetTimebase(now);
    this.clock.setVisible(!document.hidden && !this.cabinDisplayActive, now);
    this.pedestrians?.setHidden(document.hidden || this.cabinDisplayActive);
    this.autoQuality?.resetTiming();
    this.autoTimingNeedsAnchor = true;
    this.sceneryMotionTracker?.reset();
    this.lastTime = this.fpsAt = now;
    this.frames = 0;
    if (this.renderReady && !this.cabinDisplayActive)
      this.raf = requestAnimationFrame(this.animate);
  }
  setCabinDisplayActive(active: boolean) {
    if (this.disposed || active === this.cabinDisplayActive) return;
    this.cabinDisplayActive = active;
    this.runtimePerformance?.setVisible(
      !active && !document.hidden && !this.pageSuspended,
    );
    this.soundscape?.setPageActive(
      !active && !document.hidden && !this.pageSuspended,
    );
    this.holidayMusic?.setPageActive(
      !active && !document.hidden && !this.pageSuspended,
    );
    this.clearHeldInput();
    const now = performance.now();
    this.autoQuality?.resetTiming();
    this.autoTimingNeedsAnchor = true;
    this.sceneryMotionTracker?.reset();
    this.clock.resetTimebase(now);
    this.clock.setVisible(
      !active && !document.hidden && !this.pageSuspended,
      now,
    );
    this.pedestrians?.setHidden(
      active || document.hidden || this.pageSuspended,
    );
    if (active) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.transition = null;
    } else if (this.renderReady && !this.contextLost && !this.pageSuspended) {
      this.lastTime = this.fpsAt = now;
      this.frames = 0;
      this.raf = requestAnimationFrame(this.animate);
    }
  }
  async load() {
    const advance = (percent: number) =>
      paintStartupProgress(
        percent,
        this.onProgress,
        () => this.disposed || this.contextLost,
      );
    const pack = canStream();
    const signal = this.loadAbort.signal;
    const queue = pack ? new StartupQueue(signal) : null;
    // Reserve the first network turn for the camera layer. The full city
    // can transfer in parallel once this independent scene has painted.
    const preview = pack
      ? readPack(pack.overview, signal)
          .then((packet) => {
            if (this.disposed || signal.aborted || this.contextLost) return;
            this.startupModels = new StartupModels(signal);
            this.overview = new StartupOverview(
              this,
              packet,
              pack.details,
              queue!,
            );
            performance.mark('atlas.overview-submitted');
            this.startupQA?.mark('overview.submitted');
            // Retain the user's audio gesture. World sampling starts later.
            this.soundscape = new CitySoundscape();
            this.onOverview();
          })
          .catch(() => {
            if (!signal.aborted) performance.mark('atlas.overview-fallback');
          })
      : null;
    if (!(await advance(3))) return;
    if (preview) {
      await preview;
      if (this.disposed || signal.aborted || this.contextLost) return;
      if (this.overview && !(await advance(3))) return;
    }
    // Keep a task boundary for input and paint without accumulating the
    // nested timer delay across hundreds of small construction steps.
    const scheduler = (
      globalThis as { scheduler?: { yield?: () => Promise<void> } }
    ).scheduler;
    const checkpoint = async () => {
      if (this.overview) {
        if (scheduler?.yield) await scheduler.yield();
        else await new Promise<void>((resolve) => setTimeout(resolve, 0));
        await this.overview?.yieldForInput();
      }
      return !this.disposed && !this.contextLost && !signal.aborted;
    };
    let filesComplete = 0;
    const fileDone = () => {
      if (!this.disposed && !this.contextLost)
        this.onProgress(3 + Math.floor((++filesComplete / 17) * 12));
    };
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('load.data.fetch-and-decode', 'async-wall');
    }

    const names = [
      'roads',
      'parks',
      'land',
      'context',
      'paths',
      'shoreline',
      'context-land',
    ];
    let validated = 0;
    let staleTravel = false;
    const dataLoader = createStartupDataLoader({
      probe: this.startupQA,
      fetch: queue
        ? (url, options) =>
            fetch(url, {
              ...options,
              priority:
                url === '/data/buildings.geojson' ||
                url === '/data/terrain.json'
                  ? 'high'
                  : 'low',
            })
        : undefined,
      validate: pack
        ? async (url, bytes) => {
            if (await matchesDigest(bytes, pack.sources[url])) validated++;
            else if (
              url === '/data/buildings.geojson' ||
              url === '/data/terrain.json'
            )
              staleTravel = true;
          }
        : undefined,
    });
    const source = (read: () => Promise<unknown>) =>
      queue ? queue.background(read) : read();
    // These two sources are shared by both worlds. Start them before
    // anything can park the background queue, and never fetch them twice.
    const common = Promise.all([
      dataLoader
        .json('/data/buildings.geojson', {
          signal,
          label: 'buildings',
          errorMessage: (status) => `Could not load buildings data (${status})`,
        })
        .then((data) => {
          this.data.buildings = data;
          fileDone();
        }),
      dataLoader
        .json('/data/terrain.json', {
          signal,
          required: false,
          label: 'terrain',
          errorMessage: (status) => `Could not load terrain (${status})`,
        })
        .then((data) => {
          if (data !== undefined) this.data.elevation = data;
          fileDone();
        }),
    ]);
    if (this.overview && pack && queue)
      this.overview.connect(
        new StartupInputs(
          pack.launches,
          signal,
          common,
          queue,
          () => !staleTravel,
        ),
      );
    await Promise.all([
      common,
      ...names.map(async (n) => {
        this.data[n] = await source(() =>
          dataLoader.json(`/data/${n}.geojson`, {
            signal: this.loadAbort.signal,
            label: n,
            errorMessage: (status) => `Could not load ${n} data (${status})`,
          }),
        );
        fileDone();
      }),
      ...[
        ['bridges', 'bridges', false],
        ['trees', 'trees', false],
        ['context-terrain', 'contextTerrain', false],
        ['railways', 'railways', true],
        ['harbour-sites', 'harbour-sites', true],
        ['harbour-routes', 'harbour-routes', true],
        ['harbour-piers', 'harbour-piers', true],
        ['beach-coast', 'beachCoast', true],
      ].map(async ([name, key, required]) => {
        const data = await source(() =>
          dataLoader.json(`/data/${name}.json`, {
            signal: this.loadAbort.signal,
            required: Boolean(required),
            label: String(name),
            errorMessage: (status) => `Could not load ${name} (${status})`,
          }),
        );
        if (data !== undefined) this.data[String(key)] = data;
        fileDone();
      }),
    ]);
    if (this.disposed) return;
    if (!(await advance(15))) return;
    const buildingTask = pack ? requestBuildingPlan(this.data, signal) : null;
    if (this.disposed || signal.aborted) return;
    const eligible = pack && validated === Object.keys(pack.sources).length;
    const staged = eligible
      ? stageCity(
          pack,
          signal,
          () => this.overview?.priorityTarget ?? this.controls.target,
          queue!,
        )
      : null;
    if (!(await checkpoint())) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('load.geographic-masks');
    }
    this.beachGround = new BeachGround(this.data.beachCoast);
    // Preserve the exact original tessellation keys used by the local patch.
    this.data.originalLandPolys = this.data.land.features.flatMap(
      (f: Feature) => rings(f).map((p) => p.map((r) => r.map(project))),
    );
    this.landPolys = (
      this.data.beachCoast as BeachCoastData
    ).land.features.flatMap((f: Feature) =>
      rings(f).map((p) => p.map((r) => r.map(project))),
    );
    this.parkPolys = this.data.parks.features.flatMap((f: Feature) =>
      rings(f).map((p) => ({
        name: f.properties.name || f.properties.park_name || '',
        poly: p.map((r) => r.map(project)),
      })),
    );
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.water');
    }
    if (!(await checkpoint())) return;
    this.makeWater();
    if (this.overview && !(await advance(17))) return;
    if (!(await checkpoint())) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.context-overlap');
    }
    // Source elevation and coarse context are independent of exact paving.
    // Start that work while the districts arrive.
    if (staged) makeContext(this);
    if (process.env.VANCOUVER_VISUAL_QA === '1')
      this.startupQA?.phase('load.districts', 'async-wall');
    const cached = await staged;
    if (pack && !cached && !signal.aborted)
      performance.mark('atlas.source-fallback');
    if (!(await checkpoint())) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1')
      this.startupQA?.phase('geometry.install-land');
    if (cached) {
      cached.installLand(this);
      performance.mark('atlas.cache-installed');
    } else this.makeLand();
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.context');
    }
    if (!staged) makeContext(this);
    if (!(await advance(27))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1')
      this.startupQA?.phase('geometry.causeway-prepare');
    if (!(await checkpoint())) return;
    if (!(await runSteps(prepareCausewaySteps(this), checkpoint))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1')
      this.startupQA?.phase('geometry.roads');
    if (!(await checkpoint())) return;
    if (cached) cached.installRoads(this);
    else this.makeRoads();
    if (!(await advance(48))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.buildings');
    }
    if (!(await checkpoint())) return;
    const plan = buildingTask ? await buildingTask.wait() : null;
    if (!(await checkpoint())) return;
    if (plan) performance.mark('atlas.building-worker');
    this.makeBuildings(plan);
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.bridge-approaches');
    }
    if (!(await checkpoint())) return;
    await runSteps(bridgeSteps(this), checkpoint);
    if (this.disposed || signal.aborted) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.nature');
    }
    if (!(await checkpoint())) return;
    await runSteps(natureSteps(this, cached), checkpoint);
    if (this.disposed || signal.aborted) return;
    if (!(await advance(64))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.ground-harmonization');
    }
    if (!(await checkpoint())) return;
    if (cached) this.overview?.travel.warm();
    if (cached) cached.finish(this);
    else harmonizeGround(this);
    performance.mark('atlas.ground-corrected');
    if (process.env.VANCOUVER_VISUAL_QA === '1')
      this.startupQA?.phase('geometry.park-and-gardens');
    addProspectLookout(this);
    addBrocktonLighthouse(this);
    if (!(await checkpoint())) return;
    createBeachAmenities(this);
    if (!(await checkpoint())) return;
    if (
      cached &&
      !(
        process.env.VANCOUVER_VISUAL_QA === '1' &&
        location.search.includes('perennial')
      )
    )
      cached.installGardens(this);
    else createResidentialGround(this);
    // Resolve landmark feet and entries from the final rendered ground.
    if (!(await advance(75))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.landmarks-medium-and-ground-plan');
    }
    if (!(await checkpoint())) return;
    const libraryExterior = await runSteps(landmarkSteps(this), checkpoint);
    if (!libraryExterior) return;
    if (!(await checkpoint())) return;
    this.interiors = new PublicInteriors(this);
    this.interiors.cutawayEnabled = this.data.interiorCutaway ?? true;
    this.libraryVisit = new LibraryVisit(this, libraryExterior);
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('collision.waterworld-and-footprints');
    }
    if (!(await checkpoint())) return;
    const waterWorld = await runSteps(
      WaterWorld.createSteps(
        this.landPolys,
        this.data['context-land'],
        this.data.waterSurfaces,
        this.data.buildings,
        landmarkFootprints,
        [
          ...(this.data.beachCoast as BeachCoastData).groundObstacleFootprints,
          ...(this.data.solidWaterFootprints ?? []),
        ],
        this.beachGround,
      ),
      checkpoint,
    );
    if (!waterWorld) return;
    this.waterWorld = waterWorld;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.streetfronts-and-roofs');
    }
    if (!(await checkpoint())) return;
    const fronts = await runSteps(frontageSteps(this), checkpoint);
    if (fronts === undefined) return;
    this.streetscapeKit = fronts;
    // Roof furniture is invisible at the opening overview. Build it in bounded
    // background steps only for detail profiles; basic roofs already exist.
    this.scheduleScenery?.();
    if (!(await advance(82))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.traffic-and-road-details');
    }
    if (!(await checkpoint())) return;
    const traffic = await runSteps(trafficSteps(this), checkpoint);
    if (!traffic) return;
    this.traffic = traffic;
    delete this.data.downtownLightGrid;
    delete this.data.parkLightGrid;
    if (!(await checkpoint())) return;
    this.streetFurniture = new CityStreetFurniture(this);
    this.streetShowcase = new RobsonBurrardDetails(this);
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.railway');
    }
    if (!(await checkpoint())) return;
    this.railway = createRailway(this);
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.harbour-and-dock-collision');
    }
    if (!(await checkpoint())) return;
    this.harbour = createHarbour(this);
    if (this.data.harbourDockMesh)
      this.snowCover.watch(this.data.harbourDockMesh);
    this.snowCover.watch(this.railway.group);
    if (!(await advance(88))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('controller.navigation');
    }
    if (!(await checkpoint())) return;
    this.vehicleImpacts = new VehicleImpactWorld(this);
    this.impactFeedback = new ImpactFeedback(this.scene);
    this.driftEffects = new VehicleDriftEffects(this);
    const navigation = new StreamingStreetNavigation(this);
    this.navigation = navigation;
    if (!(await checkpoint())) return;
    if (!(await runSteps(navigation.prepareGroundSteps(), checkpoint))) return;
    const occlusion = await runSteps(
      TravelOcclusion.createSteps(
        [
          this.buildings,
          this.landmarks,
          this.roads,
          this.terrain,
          this.vegetation,
        ],
        this.data.rocketBuildingMesh
          ? [
              {
                mesh: this.data.rocketBuildingMesh,
                parts: this.data.rocketBuildingParts ?? [],
              },
            ]
          : [],
        [this.terrain, this.roads],
      ),
      checkpoint,
    );
    if (!occlusion) return;
    this.travelOcclusion = occlusion;
    if (!(await checkpoint())) return;
    this.busVisit = new BusCabinVisit(
      this,
      this.traffic.busAssets,
      this.traffic.busRoutes,
    );
    this.busVisit.onChange = () => this.publishBusVisit();
    this.busWorldService = new BusWorldService(
      this,
      this.traffic.busAssets,
      this.busVisit,
    );
    void this.busWorldService.load();
    if (!(await checkpoint())) return;
    this.pedestrians = new CityPedestrians(this);
    this.pedestrians.setHidden(document.hidden || this.pageSuspended);
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('geometry.sailing-waves');
    }
    this.ensureOcean();
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('controller.placement-proxies');
    }
    if (!(await checkpoint())) return;
    this.placement = new MapPlacement(this);
    this.flight = new FlightController(this);
    // Direct QA commands bypass the React selector.
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      await Promise.all([this.prepareTesla(), this.prepareRocket()]);
      if (this.disposed) return;
    }
    if (!(await checkpoint())) return;
    this.skyTrainTravel = new SkyTrainTravel(this);
    this.skyTrainTravel.onChange = () => this.publishSkyTrainTravel();
    performance.mark('atlas.placement-created');
    this.startupQA?.mark('controller.placement.created');
    // A source mismatch can rebuild city geometry while the preview still
    // owns the station masks. Keep both paths on the same handoff boundary.
    const deferTransit = !!cached || !!this.overview;
    if (!deferTransit) void this.skyTrainTravel.load();
    else {
      this.skyTrainTravel.prepareOpenings();
      if (!(await checkpoint())) return;
    }
    this.interactions = new CityInteractions(this);
    if (process.env.VANCOUVER_VISUAL_QA === '1')
      void import('./open-world-transit-qa').then(
        ({ installOpenWorldTransitQA }) => {
          if (!this.disposed) installOpenWorldTransitQA(this);
        },
      );
    this.soundscape ??= new CitySoundscape();
    this.soundscapeWorld = new CitySoundscapeWorld(this);
    this.soundscape.setPageActive(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
    );
    this.holidayMusic?.setPageActive(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
    );
    if (!(await advance(92))) return;
    if (!(await checkpoint())) return;

    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('render.composer-setup');
    }
    this.ensureComposer();
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('render.quality-and-initial-lighting');
    }
    this.applySettings(this.settings);
    if (!(await advance(95))) return;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.phase('render.scene-programs', 'async-wall');
    }
    if (!(await checkpoint())) return;
    if (cached && this.overview) {
      // Install interior cutaway planes before choosing the first shader variants.
      this.interiors?.update();
      const target = this.composer?.readBuffer;
      // compile() runs synchronously. Restore the panorama target before
      // awaiting the asynchronous link checks, including on a compile error.
      const programs = target
        ? withRendererState(this.renderer, () => {
            this.renderer.setRenderTarget(target);
            return this.prepareScenePrograms();
          })
        : this.prepareScenePrograms();
      // Attribute uploads do not draw. Overlap them with native shader linking
      // and wait for both before warming the cutaway materials.
      performance.mark('atlas.city-staging');
      await stageStartup(
        this.renderer,
        this.scene,
        this.camera,
        checkpoint,
        programs,
      );
      if (this.disposed || this.contextLost || signal.aborted) return;
      performance.mark('atlas.city-staged');
    } else await this.prepareScenePrograms();
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.endPhase();
      this.startupQA?.mark('render.scene-programs.resolved');
    }

    if (this.disposed || this.contextLost) return;
    if (!(await advance(98))) return;
    if (!(await checkpoint())) return;

    if (process.env.VANCOUVER_VISUAL_QA === '1')
      this.startupQA?.phase('render.composer-warmup');
    performance.mark('atlas.warmup-start');
    // Allocate and run the current postprocessing pipeline while loading is visible.
    // This adds real buffer upload after the existing initial shader compilation.
    // On a progressive handoff the real camera may now point anywhere.
    // The first city render allocates only its actual passes; do not also
    // run a duplicate full-resolution offscreen frame for another view.
    if (this.composer && !cached) {
      this.ensureSSAO();
      this.updateShadowFrustum();
      warmComposer(
        this.renderer,
        this.composer,
        this.scene,
        this.ssao,
        this.fxaa,
        this.renderer.shadowMap.enabled,
      );
    }
    performance.mark('atlas.warmup-end');
    this.landmarkWarmup ??= new LandmarkGpuWarmup({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      colorTarget: () => this.composer?.readBuffer ?? null,
      unavailable: () => this.disposed || this.contextLost,
    });
    this.prepareLandmark = (group, signal, holder) => {
      const cutaway = this.travelOcclusion;
      const releaseStaged = () => {
        if (!group.parent) cutaway?.releaseSubtree(group);
      };
      try {
        this.skyTrainTravel?.prepareCityGeometry(group);
        this.prepareTravelOccluders(group);
        if (!this.landmarkWarmup)
          throw new Error('GPU preparation unavailable');
        // Staged roots are not yet owned by a watched city parent. Release them
        // on every settlement; a successful attachment re-enrolls via childadded.
        return this.landmarkWarmup
          .prepare(group, signal, holder)
          .finally(releaseStaged);
      } catch (error) {
        releaseStaged();
        return Promise.reject(error);
      }
    };
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.endPhase();
      this.startupQA?.mark('render.composer-warmup.finished');
    }
    if (this.disposed || this.contextLost) return;
    if (
      process.env.NODE_ENV === 'development' &&
      new URLSearchParams(location.search).has('inspect')
    )
      (window as Window & { __atlas?: CityEngine }).__atlas = this;
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.mark('engine.onReady.called');
      this.startupQA?.begin('react.onReady-callback');
    }
    // Keep the placement gesture and its map coordinates intact across readiness.
    while (this.overview && !this.overview.travel.failed) {
      if (this.overview.travel.choosing)
        await new Promise((resolve) => setTimeout(resolve, 32));
      else {
        await this.overview.yieldForInput();
        if (!this.overview?.travel.choosing) break;
      }
      if (this.disposed || this.contextLost) return;
    }
    if (this.disposed || this.contextLost) return;
    this.openingHandoff = this.overview?.travel.handoff() ?? false;
    // Keep the submitted elevated station until its live owner publishes.
    if (this.startupStation) this.scene.attach(this.startupStation);
    this.moveSeasonLayers(this.scene);
    this.overview?.dispose();
    this.overview = null;
    this.onProgress(100);
    this.onReady();
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.end('react.onReady-callback');
      this.startupQA?.mark('engine.onReady.returned');
    }

    this.renderReady = true;
    this.installRuntimePerformance();
    this.fpsAt = performance.now();
    this.clock.setVisible(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
      this.fpsAt,
    );
    this.clock.resetTimebase(this.fpsAt);
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.begin('render.first-city-frame');
    }
    this.animate(this.fpsAt);
    performance.mark('atlas.city-submitted', {
      detail: {
        architectureCells: this.architecturalDetails?.stats.visibleCells ?? 0,
        architectureInstances:
          this.architecturalDetails?.stats.visibleInstances ?? 0,
      },
    });
    if (deferTransit && !this.disposed) void this.skyTrainTravel.load();
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.end('render.first-city-frame');
      this.startupQA?.frameSubmitted(this);
    }

    if (process.env.VANCOUVER_VISUAL_QA === '1')
      void import('./visual-qa').then(({ installVisualQA }) =>
        installVisualQA(this),
      );
  }
  pixelRatio() {
    const w = Math.max(1, this.container.clientWidth),
      h = Math.max(1, this.container.clientHeight);
    const ratio = qualityPixelRatio(
      this.settings.quality,
      w,
      h,
      window.devicePixelRatio,
    );
    const bounded = this.compatibleGraphics
      ? Math.min(ratio, 1, Math.sqrt(1_000_000 / (w * h)))
      : ratio;
    return (
      bounded *
      (this.settings.qualityMode === 'auto'
        ? this.autoQuality.snapshot().resolutionScale
        : 1)
    );
  }
  resizeQuality() {
    const ratio = this.pixelRatio();
    // Changing layers or travel mode must not reallocate full-screen buffers
    // when the selected physical resolution is unchanged.
    if (Math.abs(ratio - this.lastAppliedPixelRatio) > 0.0001) {
      this.renderer.setPixelRatio(ratio);
      this.composer?.setPixelRatio(ratio);
      this.lastAppliedPixelRatio = ratio;
    }
    const shadowSize = QUALITY[this.settings.quality].shadowSize;
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.fxaa?.uniforms.resolution.value.set(
      1 / (this.container.clientWidth * ratio),
      1 / (this.container.clientHeight * ratio),
    );
  }
  updateAutoQuality(time: number, frameMs: number) {
    const mode = this.busVisit?.aboard
      ? 'drive'
      : this.skyTrainTravel?.active
        ? this.skyTrainTravel.aboard
          ? 'drive'
          : 'walk'
        : this.tesla?.active
          ? this.tesla.sceneryMode
          : this.flight?.attached
            ? 'flight'
            : this.settings.mode === 'rocket'
              ? 'flight'
              : this.settings.mode === 'tesla'
                ? 'drive'
                : this.settings.mode;
    const speed = this.busVisit?.aboard
      ? this.busVisit.speedMps
      : this.skyTrainTravel?.active
        ? this.skyTrainTravel.speedMps
        : this.tesla?.active
          ? this.tesla.speedMps
          : this.flight?.attached
            ? Math.hypot(
                this.flight.state?.speed ?? 0,
                this.flight.state?.vy ?? 0,
              )
            : mode === 'drive' || mode === 'boat'
              ? Math.abs(this.navigation?.speed ?? 0)
              : undefined;
    const altitude = Math.max(
      0,
      this.camera.position.y -
        this.elevation(this.camera.position.x, this.camera.position.z),
    );
    const automatic = this.settings.qualityMode === 'auto';
    this.sceneryMotion = this.sceneryMotionTracker.update(
      time,
      this.camera.position.toArray(),
      mode,
      altitude,
      speed,
      automatic,
    );
    this.detailWorkBudget ??= new DetailWorkBudget();
    this.detailWorkBudget.reset(
      this.sceneryMotion.preparationBudgetMs,
      this.sceneryMotion.admissionsPerFrame,
    );
    if (!automatic) return;
    const foreground =
      !document.hidden && !this.pageSuspended && !this.transition;
    const sampledFrameMs = this.autoTimingNeedsAnchor ? 0 : frameMs;
    this.autoTimingNeedsAnchor = !foreground || frameMs <= 0;
    const previous = this.autoQuality.snapshot();
    const decision = this.autoQuality.observe({
      scene: this.overview
        ? undefined
        : this.qualityView.sample(this, mode, time),
      nowMs: time,
      frameMs: sampledFrameMs,
      mode,
      maxQuality: this.compatibleGraphics ? 'balanced' : 'high',
      speedMps: this.sceneryMotion.speedMps,
      altitudeM: altitude,
      moving: this.sceneryMotion.moving,
      visible: !document.hidden && !this.pageSuspended,
      transitioning: !!this.transition,
    });
    const quality = this.compatibleGraphics ? 'balanced' : decision.quality;
    if (
      quality !== this.settings.quality ||
      decision.resolutionScale !== previous.resolutionScale
    ) {
      this.settings.quality = quality;
      this.resizeQuality();
    }
  }
  private shadowWarmup?: 'pending' | 'ready';
  private shadowProgramsReady() {
    if (
      !this.renderReady ||
      this.overview ||
      this.sun.castShadow ||
      this.shadowWarmup === 'ready'
    )
      return true;
    if (this.shadowWarmup === 'pending') return false;
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile'))
      return true;

    // The first close High view changes the lighting program of practically
    // every lit surface. Queue the links together before any draw requests
    // uniforms. Borrow visible leaf meshes without cloning or reparenting.
    const batch = new THREE.Group();
    const lit = (material: THREE.Material) =>
      material instanceof THREE.MeshStandardMaterial ||
      material instanceof THREE.MeshLambertMaterial ||
      material instanceof THREE.MeshPhongMaterial ||
      material instanceof THREE.MeshToonMaterial ||
      material instanceof THREE.ShadowMaterial ||
      (material instanceof THREE.ShaderMaterial && material.lights);
    this.scene.traverseVisible((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.children.length) return;
      const m = obj.material;
      if (Array.isArray(m) ? m.every(lit) : lit(m)) batch.children.push(obj);
    });
    if (!batch.children.length) return true;
    const map = this.renderer.shadowMap;
    const enabled = map.enabled;
    this.shadowWarmup = 'pending';
    const finish = () => {
      this.shadowWarmup = 'ready';
    };
    try {
      this.sun.castShadow = map.enabled = true;
      const pending = this.prepareStreamedPrograms(batch);
      if (!pending) {
        finish();
        return true;
      }
      void pending.then(finish, finish);
    } finally {
      // The next live draw selects the unshadowed variants by light count.
      // Completion only permits a future request; it never changes a view.
      this.sun.castShadow = false;
      map.enabled = enabled;
    }
    return false;
  }
  updateShadowFrustum(
    view = this.camera,
    target = this.controls.target,
    mode = this.settings.mode,
  ) {
    const detailed =
      !this.compatibleGraphics && this.settings.quality !== 'balanced';
    const shadows =
      detailed &&
      view.position.distanceTo(target) < 4500 &&
      this.shadowProgramsReady();
    // Three invalidates lit material programs when the shadow-casting light
    // count changes. Toggling the renderer alone can leave a shadow sampler
    // pointing at a map already released during an Ultra resolution change.
    const map = this.renderer.shadowMap;
    if (this.sun.castShadow !== shadows || map.enabled !== shadows) {
      this.sun.castShadow = map.enabled = shadows;
      map.needsUpdate = shadows;
    }
    if (!detailed) return;
    const direction = this.sun.position.clone().sub(this.sun.target.position);
    const coverage = shadowCoverage({
      mode: this.tesla?.active
        ? this.tesla.sceneryMode
        : mode === 'rocket'
          ? 'flight'
          : mode === 'tesla'
            ? 'drive'
            : mode,
      quality: this.settings.quality,
      distance: view.position.distanceTo(target),
      focus: target.toArray(),
      sunDirection: direction.toArray(),
      mapSize: this.sun.shadow.mapSize.x,
      previous: this.shadowCoverageState,
      refreshing: this.renderer.shadowMap.needsUpdate,
    });
    const camera = this.sun.shadow.camera;
    const resized =
      camera.right !== coverage.extent ||
      camera.near !== SHADOW_DEPTH.near ||
      camera.far !== SHADOW_DEPTH.far;
    const moved =
      this.sun.target.position.x !== coverage.anchor[0] ||
      this.sun.target.position.y !== coverage.anchor[1] ||
      this.sun.target.position.z !== coverage.anchor[2];
    const biased =
      this.sun.shadow.normalBias !== coverage.normalBias ||
      this.sun.shadow.bias !== coverage.bias;
    this.shadowCoverageState = coverage;
    if (moved) {
      // Translate light and target together: solar direction must remain exact.
      this.sun.target.position.fromArray(coverage.anchor);
      this.sun.position.copy(direction).add(this.sun.target.position);
    }
    if (resized) {
      Object.assign(camera, {
        left: -coverage.extent,
        right: coverage.extent,
        top: coverage.extent,
        bottom: -coverage.extent,
        near: SHADOW_DEPTH.near,
        far: SHADOW_DEPTH.far,
      });
      camera.updateProjectionMatrix();
    }
    this.sun.shadow.normalBias = coverage.normalBias;
    this.sun.shadow.bias = coverage.bias;
    if (moved || resized || biased) this.renderer.shadowMap.needsUpdate = true;
  }
  ensureComposer() {
    if (!this.compatibleGraphics && !this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new OrbitRenderPass(this);
      this.composer.addPass(this.renderPass);
      this.composer.addPass(new OutputPass());
      this.fxaa = new ShaderPass(FXAAShader);
      this.composer.addPass(this.fxaa);
    }
  }
  ensureSSAO(scene = this.scene, camera = this.camera) {
    if (this.compatibleGraphics || !this.composer) return;
    const regional = scene !== this.scene;
    if (!regional && this.ssao) return this.ssao;
    const ratio = this.pixelRatio();
    const pass = new SSAOPass(
      scene,
      camera,
      this.container.clientWidth * ratio,
      this.container.clientHeight * ratio,
      8,
    );
    trackSSAOResources(pass);
    installSSAOBlur4(pass);
    // Ambient contact shading is low-frequency: render it at half resolution
    // while keeping the city colour pass at the selected physical resolution.
    const sizeAO = pass.setSize.bind(pass);
    pass.setSize = (w, h) =>
      sizeAO(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
    pass.maxDistance = 0.005;
    // Match the two-sided road/deck surfaces used in the beauty pass.
    pass.normalMaterial.side = THREE.DoubleSide;
    const restorePedestrianNormals = installPedestrianOverrideMaterial(
      pass.normalMaterial,
    );
    const restoreCutawayNormals = regional
      ? undefined
      : this.travelOcclusion?.prepareMaterial(pass.normalMaterial, {
          normalPass: true,
        });
    const restoreStationGroundNormals = regional
      ? undefined
      : this.skyTrainTravel?.prepareGroundOpeningMaterial(pass.normalMaterial);
    trackSSAOResources(pass).restores.add(() => {
      restoreStationGroundNormals?.();
      restoreCutawayNormals?.();
      restorePedestrianNormals();
    });
    const exclusions = new SSAOExclusions(scene);
    if (!regional) {
      this.aoExclusions = exclusions;
      this.ssao = pass;
    }
    const visibility = installSSAOVisibility(pass, exclusions);
    trackSSAOResources(pass).restores.add(() => {
      visibility.restore();
      exclusions.dispose();
    });
    this.composer.insertPass(pass, 1);
    return pass;
  }
  scheduleScenery() {
    // Roof appearance now follows the same bounded camera selection as street
    // detail instead of permanently adding equipment for every city building.
    this.architecturalDetails?.update(true);
  }
  private installRuntimePerformance() {
    const diagnostics = this.runtimePerformance;
    if (!diagnostics) return;
    // Wrappers are installed once in an explicit QA build. The normal city
    // retains its original methods and creates no diagnostic frame records.
    for (const key of [
      'tickClock',
      'renderScene',
      'updateShadowFrustum',
      'updateLabels',
      'updateAutoQuality',
    ] as const)
      diagnostics.wrap(this, key, key);
    const systems = [
      ['controls', this.controls],
      ['navigation', this.navigation],
      ['bus', this.busVisit],
      ['flight', this.flight],
      ['tesla', this.tesla],
      ['skytrain', this.skyTrainTravel],
      ['interactions', this.interactions],
      ['impacts', this.vehicleImpacts],
      ['impact-feedback', this.impactFeedback],
      ['drift', this.driftEffects],
      ['pedestrians', this.pedestrians],
      ['travel-return', this.travelReturn],
      ['waves', this.sailingWaves],
      ['trees', this.detailedTrees],
      ['facades', this.facadeDetails],
      ['architecture', this.architecturalDetails],
      ['street-showcase', this.streetShowcase],
      ['streetscape', this.streetscapeKit],
      ['street-furniture', this.streetFurniture],
      ['interiors', this.interiors],
      ['soundscape', this.soundscapeWorld],
    ] as const;
    for (const [label, system] of systems)
      if (system) diagnostics.wrap(system, 'update', label);
    if (this.composer)
      diagnostics.wrap(this.composer, 'render', 'render-submit');
    else diagnostics.wrap(this.renderer, 'render', 'render-submit');
    if (this.landmarkWarmup)
      diagnostics.wrap(this.landmarkWarmup, 'tick', 'landmark-warmup');
    diagnostics.wrap(this.sceneryPreparation, 'pump', 'scenery-preparation');
    diagnostics.setVisible(
      !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
    );
  }
  renderScene() {
    this.applyStreetPilotLighting();
    const avatar = this.navigation?.walker.group;
    if (avatar && this.settings.mode === 'walk' && avatar.visible) {
      avatar.getWorldPosition(this.occlusionSubject);
      this.travelOcclusion?.update(this.camera.position, this.occlusionSubject);
    } else this.travelOcclusion?.clear();
    this.runtimePerformance?.setRenderContext({
      mode:
        this.skyTrainTravel?.active && this.settings.mode === 'walk'
          ? 'skytrain'
          : this.settings.mode,
      quality: this.settings.quality,
    });
    // High altitude uses a compact floating-origin scene and skips city LOD work.
    if (this.rocket?.renderSpace()) return;
    retryCityMaterials(this);
    this.detailedTrees?.update();
    this.facadeDetails?.update();
    this.architecturalDetails?.update();
    this.streetShowcase?.update();
    this.streetscapeKit?.update();
    this.streetFurniture?.update();
    this.renderSeason?.(this.scene, performance.now());
    this.siwashRock?.update();
    this.landmarkWorker?.beginFrame();
    if (this.runtimePerformance)
      this.runtimePerformance.measure('landmark-detail', () =>
        this.landmarkDetails.forEach((l) => l.update()),
      );
    else this.landmarkDetails.forEach((l) => l.update());
    this.interiors?.update();
    this.libraryVisit?.update();
    this.updateShadowFrustum();
    if (this.settings.traffic)
      this.traffic?.vehicleAssets.prepareRender(this.camera);
    this.renderer.info.reset();
    const ao =
      !this.compatibleGraphics &&
      this.settings.quality !== 'balanced' &&
      this.camera.position.distanceTo(this.controls.target) < 3500;
    if (ao) this.ensureSSAO();
    if (this.ssao) {
      this.ssao.enabled = ao;
      this.ssao.kernelRadius = this.settings.mode === 'orbit' ? 7 : 2;
      this.ssao.minDistance =
        this.settings.mode === 'orbit' ? 0.00001 : 0.000002;
      const su = this.ssao.ssaoMaterial.uniforms;
      su.cameraNear.value = this.camera.near;
      su.cameraFar.value = this.camera.far;
      su.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix);
      su.cameraInverseProjectionMatrix.value.copy(
        this.camera.projectionMatrixInverse,
      );
    }
    // SSAOPass multiplies AO into the current beauty buffer; redraw it every frame.
    if (this.renderPass) this.renderPass.enabled = true;
    // The city's broad ocean plane must not flood below-sea-level station and
    // tunnel interiors. Restore its visibility after every render, including a
    // failed pass, so surface travel retains the user's existing water state.
    const water = this.water,
      waterVisible = water?.visible;
    if (water && this.skyTrainTravel?.underground) water.visible = false;
    this.runtimePerformance?.beginGpu();
    try {
      this.rocket?.beforeRender();
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
    } finally {
      this.rocket?.afterRender();
      this.runtimePerformance?.endGpu();
      if (water) water.visible = waterVisible!;
    }
    const preparationBudget =
      this.sceneryMotion?.preparationBudgetMs ??
      (this.settings.quality === 'balanced'
        ? 0
        : this.transition || this.settings.mode !== 'orbit'
          ? 0.5
          : 1.5);
    const prepare = () =>
      this.sceneryPreparation.pump(
        Math.min(
          preparationBudget,
          this.detailWorkBudget?.remainingMs() ?? preparationBudget,
        ),
      );
    const warm = () => this.landmarkWarmup?.tick();
    if (this.detailWorkBudget) {
      // CPU scenery, facade pages and actual GPU upload share one allowance.
      // A synchronous driver call can overrun one unit; no later unit may run.
      if (this.sceneryMotion?.allowNewDetails)
        this.detailWorkBudget.run(warm, { admission: true });
      this.detailWorkBudget.run(prepare);
    } else {
      warm();
      prepare();
    }
  }
  readonly prospectBluff = prospectBluff;
  elevation(x: number, z: number): number {
    const floor = this.beachGround?.height(x, z) ?? this.rawElevation(x, z);
    return this.prospectBluff?.height(x, z, floor) ?? floor;
  }
  rawElevation(x: number, z: number): number {
    return sampleTerrain(this.data.elevation, x, z);
  }
  prepareNightReceivers(group: THREE.Object3D) {
    if (this.traffic && !this.disposed)
      wrapNightStreetMaterials(group, this.traffic.streetLighting);
    // Detached loader results may be cancelled before reaching GPU preparation.
    // Their watched city parent enrolls them only when actually attached.
    for (
      let parent: THREE.Object3D | null = group;
      parent;
      parent = parent.parent
    )
      if (parent === this.scene) {
        this.prepareTravelOccluders(group);
        break;
      }
  }
  prepareTravelOccluders(group: THREE.Object3D) {
    this.travelOcclusion?.refresh([group]);
  }
  prepareStationPrograms(group: THREE.Group) {
    return this.prepareStreamedPrograms(group);
  }
  prepareStreamedPrograms(group: THREE.Object3D) {
    // The initial city compile already covers stations present at startup.
    // Later arrivals need the same lighting and output target as the next
    // composer pass before the first visible draw can request uniforms.
    if (!this.renderReady || this.disposed || this.contextLost) return;
    return withRendererState(this.renderer, () => {
      this.renderer.setRenderTarget(this.composer?.readBuffer ?? null);
      return prepareScenePrograms(this.renderer, group, this.camera, {
        targetScene: this.scene,
        onlyNew: true,
        pollBudgetMs: 4,
        signal: this.loadAbort.signal,
        unavailable: () => this.disposed || this.contextLost,
      });
    });
  }
  prepareScenePrograms(subject: THREE.Object3D = this.scene) {
    const compile = () =>
      prepareScenePrograms(this.renderer, subject, this.camera, {
        targetScene: this.scene,
        pollBudgetMs:
          subject !== this.scene ? 3 : this.overview ? 5 : undefined,
        signal: this.loadAbort.signal,
        unavailable: () => this.disposed || this.contextLost,
      });
    // A streamed train will be drawn into the HDR buffer. Compiling it for
    // the canvas here would leave the actual variant cold on its first draw.
    const buffer = this.composer?.readBuffer;
    if (subject === this.scene || !buffer) return compile();
    return withRendererState(this.renderer, () => {
      this.renderer.setRenderTarget(buffer);
      return compile();
    });
  }
  onLand(x: number, z: number) {
    // On MHWS itself use the explicit beach water convention.
    const sample = this.beachGround?.near(x, z)
      ? this.beachGround.surface.sample(x, z, this.rawElevation(x, z))
      : undefined;
    return sample?.isLand ?? this.landPolys.some((p) => inPolygon([x, z], p));
  }
  geometry(
    pos: number[],
    normals?: number[],
    colors?: number[],
    uvs?: number[],
  ) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (normals)
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    else g.computeVertexNormals();
    if (colors)
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return g;
  }
  // The ocean is a visual resource. Navigation and water collision can
  // connect later; both the first close-up and the city use the same mesh.
  ensureOcean() {
    this.makeWater();
    return (this.sailingWaves ??= addSailingWaves(this));
  }
  makeWater() {
    if (this.water) return;
    const mat = new THREE.MeshStandardMaterial({
      color: 0x174452,
      roughness: 0.27,
      metalness: 0,
    });
    this.water = new THREE.Mesh(makeSeaGeometry(), mat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = 0.1;
    this.water.receiveShadow = true;
    this.scene.add(this.water);
  }
  makeLand() {
    // Shared triangle vertices need the same elevation/park classification.
    // Keep exact coordinates (no quantization) and release caches after build.
    const libraryCover = { positions: [] as number[], colors: [] as number[] };
    const samples = new Map<string, { height: number; color: number }>();
    const sample = (x: number, z: number) => {
      const key = `${x}:${z}`;
      let value = samples.get(key);
      if (!value) {
        const park = this.parkPolys.find((p) => inPolygon([x, z], p.poly));
        value = {
          height: this.elevation(x, z),
          color: park
            ? park.name === 'Stanley Park'
              ? 0x476d3f
              : 0x658a4f
            : (deadmanGroundColour(x, z) ?? 0x95998a),
        };
        samples.set(key, value);
      }
      return value;
    };
    const positions: number[] = [],
      colors: number[] = [];
    for (const [polyIndex, poly] of (
      this.data.originalLandPolys as number[][][][]
    ).entries()) {
      const boundary = poly.flat(),
        xs = poly[0].map((p) => p[0]),
        zs = poly[0].map((p) => p[1]);
      const xmin = Math.min(...xs),
        xmax = Math.max(...xs),
        zmin = Math.min(...zs),
        zmax = Math.max(...zs);
      const pts = [...boundary];
      for (let x = xmin + 22; x < xmax; x += 32)
        for (let z = zmin + 17; z < zmax; z += 32)
          if (inPolygon([x, z], poly)) pts.push([x, z]);
      const tri = Delaunator.from(pts).triangles;
      for (let i = 0; i < tri.length; i += 3) {
        if (this.beachGround.replacements.has(`${polyIndex}:${i}`)) continue;
        const p = [pts[tri[i]], pts[tri[i + 1]], pts[tri[i + 2]]];
        const cx = (p[0][0] + p[1][0] + p[2][0]) / 3,
          cz = (p[0][1] + p[1][1] + p[2][1]) / 3;
        if (!inPolygon([cx, cz], poly)) continue;
        // Consistent upward winding in the east/south plane.
        if (
          (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) -
            (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) >
          0
        )
          [p[1], p[2]] = [p[2], p[1]];
        for (const q of p) {
          const value = sample(q[0], q[1]);
          positions.push(q[0], value.height, q[1]);
          const c = new THREE.Color(value.color).multiplyScalar(
            0.97 +
              hash(Math.round(cx / 60) + Math.round(cz / 60) * 781) * 0.065,
          );
          colors.push(c.r, c.g, c.b);
        }
        this.prospectBluff?.refineLast(positions, colors);
        trimLibraryTerrainTriangle(positions, colors, libraryCover);
      }
    }
    // One physical terrain mesh remains first in terrain.children, including
    // all graded sand; MapPlacement therefore raycasts the same final surface.
    const coast = this.data.beachCoast as BeachCoastData;
    for (const source of [coast.outsidePositions, coast.profilePositions])
      for (let i = 0; i < source.length; i += 3) {
        const x = source[i],
          y = source[i + 1],
          z = source[i + 2];
        positions.push(x, y, z);
        const park = this.parkPolys.find((p) => inPolygon([x, z], p.poly));
        const color = new THREE.Color(
          park
            ? park.name === 'Stanley Park'
              ? 0x476d3f
              : 0x658a4f
            : (deadmanGroundColour(x, z) ?? 0x95998a),
        );
        const beach = this.beachGround.surface.sample(
          x,
          z,
          this.rawElevation(x, z),
        );
        if (beach)
          color.lerp(
            new THREE.Color(0xc9b98d).lerp(
              new THREE.Color(0x8d8267),
              beach.wetness * 0.55,
            ),
            beach.sandWeight,
          );
        colors.push(color.r, color.g, color.b);
        // The shore reconciliation owns source-clipped mainland triangles far
        // beyond the sand profiles. Apply the same bluff to those fragments.
        if (source === coast.outsidePositions && i % 9 === 6)
          this.prospectBluff?.refineLast(positions, colors);
      }
    const mesh = new THREE.Mesh(
      this.geometry(positions, undefined, colors),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    );
    mesh.receiveShadow = true;
    mesh.userData.walkSurface = true;
    this.terrain.add(mesh);
    if (libraryCover.positions.length) {
      this.libraryGroundCover = new THREE.Mesh(
        this.geometry(libraryCover.positions, undefined, libraryCover.colors),
        mesh.material,
      );
      this.libraryGroundCover.name =
        'Library Square ground when city buildings are hidden';
      this.libraryGroundCover.receiveShadow = true;
      this.libraryGroundCover.visible = !this.settings.buildings;
      this.scene.add(this.libraryGroundCover);
    }
  }
  polygonMesh(poly: number[][][], color: number, offset = 0.5) {
    const positions: number[] = [],
      pts = poly.map((r) =>
        r.slice(0, -1).map((p) => new THREE.Vector2(p[0], p[1])),
      ),
      flat = pts.flat();
    if (!pts[0]?.length) return;
    const triangles = THREE.ShapeUtils.triangulateShape(pts[0], pts.slice(1));
    // Subdivide long park triangles so the green surface follows the real hills.
    const add = (
      a: THREE.Vector2,
      b: THREE.Vector2,
      c: THREE.Vector2,
      depth = 0,
    ) => {
      if (
        depth < 7 &&
        Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) > 65
      ) {
        const ab = a.clone().lerp(b, 0.5),
          bc = b.clone().lerp(c, 0.5),
          ca = c.clone().lerp(a, 0.5);
        add(a, ab, ca, depth + 1);
        add(ab, b, bc, depth + 1);
        add(ca, bc, c, depth + 1);
        add(ab, bc, ca, depth + 1);
        return;
      }
      for (const p of [a, c, b])
        positions.push(p.x, this.elevation(p.x, p.y) + offset, p.y);
    };
    triangles.forEach((t) => add(flat[t[0]], flat[t[1]], flat[t[2]]));
    const m = new THREE.Mesh(
      this.geometry(positions),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 1,
        side: THREE.DoubleSide,
      }),
    );
    m.receiveShadow = true;
    m.userData.walkSurface = true;
    this.terrain.add(m);
    return m;
  }
  makeParks() {
    this.parkPolys.forEach((p) =>
      this.polygonMesh(
        p.poly,
        p.name.toLowerCase().includes('stanley') ? 0x578247 : 0x78975c,
        0.65,
      ),
    );
  }
  makeBuildings(plan?: BuildingPlan | null) {
    createBuildingBodies(this, plan);
    addCoalHarbourTowers(this);
    if (!this.compatibleGraphics)
      this.architecturalDetails = new ArchitecturalDetails(this);
  }
  ribbon(
    points: number[][],
    width: number,
    color: number,
    offset: number,
    group = this.roads,
  ) {
    const p: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i],
        b = points[i + 1],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.01) continue;
      const steps = Math.ceil(len / 25);
      for (let j = 0; j < steps; j++) {
        const t = j / steps,
          s = (j + 1) / steps,
          x = a[0] + (b[0] - a[0]) * t,
          z = a[1] + (b[1] - a[1]) * t,
          xx = a[0] + (b[0] - a[0]) * s,
          zz = a[1] + (b[1] - a[1]) * s,
          dx = (((b[1] - a[1]) / len) * width) / 2,
          dz = ((-(b[0] - a[0]) / len) * width) / 2;
        for (const v of [
          [x - dx, z - dz],
          [x + dx, z + dz],
          [xx + dx, zz + dz],
          [x - dx, z - dz],
          [xx + dx, zz + dz],
          [xx - dx, zz - dz],
        ])
          p.push(v[0], this.elevation(v[0], v[1]) + offset, v[1]);
      }
    }
    const m = new THREE.Mesh(
      this.geometry(p),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.92,
        side: THREE.DoubleSide,
      }),
    );
    m.receiveShadow = true;
    group.add(m);
    return m;
  }
  makeRoads() {
    createRoadSurfaces(this);
  }
  onOpeningState: (phase: TripPhase) => void = () => {};
  openingHandoff = false;
  prioritizeTrip(mode: Departure | null, drag?: PointerEvent) {
    this.overview?.trip(mode, drag);
  }
  get previewing() {
    return !!this.overview;
  }
  overviewInteractive() {
    this.overview?.interactive();
  }
  prioritizeTool(mode: 'rocket' | 'tesla') {
    // Keep separate dynamic import boundaries so the bundler preloads
    // only the dependencies of the selected controller.
    if (mode === 'rocket')
      this.overview?.tool(mode, () => import('./rocket-controller'));
    else this.overview?.tool(mode, () => import('./tesla-controller'));
  }
  suggestedTrip(mode: Departure) {
    if (this.overview?.travel.mode === mode && this.overview.travel.choosing)
      this.overview.suggest();
    else this.overview?.trip(mode, undefined, true);
  }
  openingControl(key: string, down: boolean) {
    this.overview?.travel.control(key, down);
  }
  previewActivity(id: string, [x, z]: readonly [number, number]) {
    if (!this.overview) return;
    this.fly(
      { ...VIEWS[0], coord: unproject(x, z), distance: 550, elevation: 0.82 },
      false,
    );
    this.overview.view(id);
  }
  flyTo(id: string, animate = true) {
    this.overview?.travel.cancel();
    this.rocket?.returnToCity();
    if (this.navigation?.walkSeat && !this.navigation.leaveWalkSeat()) return;
    if (this.skyTrainTravel?.active) this.skyTrainTravel.setOverview(true);
    if (!this.closeBusVisit()) return;
    if (this.tesla?.active) this.tesla.deactivate();
    if (this.flight?.attached) this.flight.detach();
    this.placement?.cancel();
    const v = VIEWS.find((p) => p.id === id) || VIEWS[0];
    if (v.id === 'central-library') void this.libraryVisit?.prepare();
    this.fly(v, animate && !this.overview);
    this.overview?.view(v.id);
  }
  fly(v: Viewpoint, animate = true) {
    this.christmas?.releaseSanta();
    if (this.navigation?.walkSeat && !this.navigation.leaveWalkSeat()) return;
    if (this.skyTrainTravel?.active && this.settings.mode === 'walk')
      this.skyTrainTravel.setOverview(true);
    this.travelReturn?.invalidate(true);
    this.completeLocalMapTransition();
    const distance =
        v.distance *
        (v.distance >= 7800
          ? Math.max(1, Math.min(1.8, 0.85 / this.camera.aspect))
          : 1),
      [x, z] = project(v.coord),
      target = new THREE.Vector3(
        x,
        this.elevation(x, z) + (v.targetHeight || 0),
        z,
      ),
      pos = new THREE.Vector3(
        x + Math.sin(v.azimuth) * Math.cos(v.elevation) * distance,
        this.elevation(x, z) +
          (v.targetHeight || 0) +
          Math.sin(v.elevation) * distance,
        z + Math.cos(v.azimuth) * Math.cos(v.elevation) * distance,
      );
    if (animate)
      this.transition = {
        start: performance.now(),
        duration: 1800,
        from: this.camera.position.clone(),
        to: pos,
        fromTarget: this.controls.target.clone(),
        toTarget: target,
      };
    else {
      this.qualityView?.cut();
      // Drain the old pan/rotation inertia before a direct jump. Otherwise
      // OrbitControls keeps displacing the newly selected district every frame.
      if (this.overview && this.controls.enableDamping) {
        this.controls.enableDamping = false;
        this.controls.update();
        this.controls.enableDamping = true;
      }
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
    }
  }
  completeLocalMapTransition() {
    finishLocalMapTransition(this);
  }
  /** Explicit placement leaves passenger ownership, keeping the current map
   * camera and autonomous transit service intact. It never restores an old trip. */
  prepareTravelPlacement() {
    if (
      this.skyTrainTravel?.active &&
      !this.skyTrainTravel.releaseForPlacement()
    )
      return false;
    if (this.navigation?.walkSeat && !this.navigation.leaveWalkSeat())
      return false;
    return this.closeBusVisit();
  }
  leaveTravelAtLocation(remember = false) {
    if (this.rocket?.active) {
      this.rocket.returnToCity();
      return;
    }
    if (this.skyTrainTravel?.active) {
      this.skyTrainTravel.setOverview(true);
      return;
    }
    if (this.navigation?.walkSeat && !this.navigation.leaveWalkSeat()) return;
    if (!this.closeBusVisit()) return;
    if (this.tesla?.active) {
      this.tesla.leaveToOrbit();
      return;
    }
    if (this.flight?.attached) {
      this.flight.detach();
      return;
    }
    if (!enterLocalMap(this, remember)) return;
    this.onLocalOrbit();
  }
  zoom(f: number) {
    if (this.rocket?.active) {
      this.rocket.zoom(f);
      return;
    }
    if (this.skyTrainTravel?.active && this.settings.mode === 'walk') {
      this.skyTrainTravel.zoom(f);
      return;
    }
    if (this.busVisit?.aboard) return;
    if (this.tesla?.active) {
      this.tesla.zoom(f);
      return;
    }
    if (this.flight?.attached) {
      this.flight.zoom(f);
      return;
    }
    if (this.navigation && this.navigation.mode !== 'orbit') {
      this.navigation.zoom(f);
      return;
    }
    if (!Number.isFinite(f) || f <= 0) return;
    this.completeLocalMapTransition();
    this.transition = null;
    this.camera.position
      .sub(this.controls.target)
      .multiplyScalar(f)
      .add(this.controls.target);
    this.controls.update();
    this.travelReturn?.update();
  }
  focusTrain(kind: TrainKind) {
    if (this.navigation?.walkSeat && !this.navigation.leaveWalkSeat()) return;
    if (this.skyTrainTravel?.active) this.skyTrainTravel.setOverview(true);
    if (!this.closeBusVisit()) return;
    if (kind === 'skytrain') {
      const target = this.skyTrainTravel?.serviceFocus();
      if (target) {
        this.tesla?.deactivate();
        this.flight?.clear();
        this.placement?.cancel();
        this.navigation?.setMode('orbit');
        this.settings.mode = 'orbit';
        this.settings.trains = true;
        this.controls.enabled = true;
        this.controls.autoRotate = false;
        this.controls.target.copy(target);
        this.camera.position.copy(target).add(new THREE.Vector3(70, 95, 110));
        this.camera.near = 2;
        this.camera.fov = 48;
        this.camera.updateProjectionMatrix();
        this.controls.update();
        this.onLocalOrbit();
        return;
      }
    }
    this.tesla?.deactivate();
    if (this.flight?.attached) this.flight.detach();
    this.travelReturn?.invalidate(true);
    this.completeLocalMapTransition();
    const train = this.railway?.trains.find((t) => t.kind === kind);
    if (!train) return;
    this.placement?.cancel();
    this.navigation?.setMode('orbit');
    this.settings.mode = 'orbit';
    this.settings.trains = true;
    this.railway!.group.visible = true;
    if (!train.cars.some((c) => c.group.visible)) {
      // A cropped open route has an off-scene interval between passes. Bring
      // its next service into view only when no existing car would teleport.
      const span = train.path.length + train.length + 100;
      train.phase =
        (train.path.length * 0.4 + 40 - this.railway!.elapsed * train.speed) /
        span;
      updateRailway(this, this.railway!, 0);
    }
    const car = train.cars.find((c) => c.group.visible) || train.cars[0];
    const target = car.group.visible
      ? car.group.position.clone()
      : train.path.sample(train.path.length * 0.5);
    const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(
      car.group.quaternion,
    );
    const side = new THREE.Vector3(direction.z, 0, -direction.x);
    const position = target
      .clone()
      .addScaledVector(side, 110)
      .addScaledVector(direction, -65);
    position.y += 75;
    this.transition = {
      start: performance.now(),
      duration: 1400,
      from: this.camera.position.clone(),
      to: position,
      fromTarget: this.controls.target.clone(),
      toTarget: target.addScaledVector(direction, 18),
    };
  }
  focusHarbour(kind: HarbourKind) {
    const actor = this.harbour?.actors.find((a) => a.kind === kind);
    if (!actor || !this.prepareTravelPlacement()) return false;
    this.tesla?.deactivate();
    if (this.flight?.attached) this.flight.detach();
    this.travelReturn?.invalidate(true);
    this.completeLocalMapTransition();
    if (actor.offRoute) {
      actor.phase = -this.harbour!.elapsed;
      updateHarbour(this, this.harbour!, 0);
    }
    this.placement?.cancel();
    this.navigation?.setMode('orbit');
    this.settings.mode = 'orbit';
    const target = actor.model.position.clone(),
      distance = kind === 'cruise' ? 520 : 140;
    this.transition = {
      start: performance.now(),
      duration: 1400,
      from: this.camera.position.clone(),
      to: target
        .clone()
        .add(new THREE.Vector3(distance * 0.5, distance * 0.6, distance * 0.7)),
      fromTarget: this.controls.target.clone(),
      toTarget: target,
    };
    return true;
  }
  async visitBusInterior() {
    if (this.navigation?.walkSeat && !this.navigation.leaveWalkSeat())
      return false;
    if (this.skyTrainTravel?.active) return false;
    if (!this.busVisit || this.disposed) return false;
    if (!this.closeBusVisit()) return false;
    this.tesla?.deactivate();
    this.placement?.cancel();
    this.flight?.clear();
    // settings.quality is the live effective quality: the auto controller
    // updates it before resize/render, while manual mode uses the chosen level.
    const prepared = await this.busVisit.prepare({
      detail: this.busVisitDetail ?? 'auto',
      quality: this.settings.quality,
      compatible: this.compatibleGraphics,
    });
    if (this.disposed) return false;
    if (prepared) {
      this.settings = {
        ...this.settings,
        mode: 'walk',
        traffic: true,
        autoRotate: false,
      };
      this.trafficGroup.visible = true;
      this.controls.autoRotate = false;
      this.onTravelResume('walk');
    }
    this.publishBusVisit();
    return prepared;
  }
  publishBusVisit() {
    if (this.disposed) return;
    this.stats.busVisit = this.busVisit?.snapshot();
    this.onStats({ ...this.stats });
  }
  publishSkyTrainTravel() {
    if (this.disposed) return;
    this.stats.skyTrainTravel = this.skyTrainTravel?.snapshot();
    this.onStats({ ...this.stats });
  }
  setBusVisitDetail(detail: BusVisitDetail) {
    if (this.disposed || !['auto', 'light', 'detailed'].includes(detail))
      return;
    this.busVisitDetail = detail;
    this.publishBusVisit();
  }
  closeBusVisit() {
    const closed = this.busVisit?.close() ?? true;
    this.publishBusVisit();
    return closed;
  }
  applySettings(settings: Settings) {
    if (
      this.navigation?.walkSeat &&
      (settings.mode !== this.settings.mode ||
        (this.settings.buildings && !settings.buildings)) &&
      !this.navigation.leaveWalkSeat()
    )
      return;
    if (
      this.skyTrainTravel?.active &&
      settings.mode !== 'walk' &&
      settings.mode !== 'orbit'
    )
      return;
    if (
      this.busVisit &&
      (settings.mode !== this.settings.mode ||
        (this.settings.traffic && !settings.traffic)) &&
      !this.closeBusVisit()
    )
      return;
    // Tesla skips navigation updates, so release a prior stop immediately.
    if (settings.mode === 'tesla') this.navigation?.trafficStop?.cancel();
    const automatic = settings.qualityMode === 'auto';
    const preferenceChanged =
      automatic !== (this.settings.qualityMode === 'auto');
    const modeChanged = settings.mode !== this.settings.mode;
    if (preferenceChanged) {
      this.autoQuality?.resetTiming('preference-change');
      this.autoTimingNeedsAnchor = true;
    }
    if (modeChanged) {
      if (settings.mode !== 'rocket') this.rocket?.returnToCity();
      if (settings.mode !== 'tesla') this.tesla?.deactivate();
      if (
        settings.mode === 'walk' ||
        settings.mode === 'drive' ||
        settings.mode === 'boat'
      )
        this.flight?.clear();
      if (settings.mode === 'orbit' && this.flight?.attached)
        this.flight.detach();
      if (
        settings.mode !== 'flight' &&
        settings.mode !== 'tesla' &&
        settings.mode !== 'rocket'
      )
        this.navigation?.setMode(settings.mode);
    }
    this.settings = {
      ...settings,
      quality: automatic
        ? this.compatibleGraphics
          ? 'balanced'
          : this.autoQuality.snapshot().quality
        : settings.quality,
    };
    // Resolve the travel cap before forcing any optional detail refresh.
    if (automatic && (preferenceChanged || modeChanged))
      this.updateAutoQuality(performance.now(), 0);
    this.scheduleScenery?.();
    this.buildings.visible = settings.buildings;
    this.vegetation.visible = settings.trees;
    this.controls.autoRotate = settings.autoRotate;
    this.resizeQuality();
    this.controls.autoRotateSpeed = 0.5;
    this.trafficGroup.visible = settings.traffic;
    if (this.railway) this.railway.group.visible = settings.trains;
    if (!this.overview) this.startupStation?.setTrains(settings.trains);
    if (this.harbour) this.harbour.group.visible = settings.harbour;
    this.landmarks.visible = settings.buildings;
    if (this.libraryGroundCover)
      this.libraryGroundCover.visible = !settings.buildings;
    this.detailedTrees?.update(true);
    this.updateLighting(true);
    this.updateShadowFrustum?.();
  }
  setClock(patch: Partial<ClockState>) {
    this.clock.configure(patch, performance.now());
    this.updateLighting(true);
    this.stats.clock = this.clock.snapshot();
    this.onStats({ ...this.stats });
  }
  setSeason(next: SeasonSettings) {
    if (this.disposed || this.contextLost) return;
    const weather =
      next.snow !== this.season.snow ||
      (next.snow && next.snowfall !== this.season.snowfall);
    this.season = { ...next };
    if (weather) this.updateLighting();
    else this.overview?.settingsChanged(this.uniforms.night.value);
    if (!next.christmas) {
      this.holidayMusic?.pause();
      this.christmas?.dispose();
      this.christmas = undefined;
    }
    if (!next.snow || !next.accumulation) this.snowTracks?.update(0, false);
  }

  // The opening map, early travel and full simulation share these objects.
  // Move them before releasing temporary geometry, including live tyre ribbons.
  private moveSeasonLayers(scene: THREE.Scene) {
    for (const object of [
      this.snowfall?.flakes,
      this.snowTracks?.mesh,
      this.christmas?.group,
    ])
      if (object && object.parent !== scene) scene.add(object);
  }
  renderSeason(
    scene: THREE.Scene,
    time: number,
    world: CityEngine = this,
    night = this.uniforms.night.value,
  ) {
    const { snow, snowfall, accumulation, christmas } = this.season;
    const dt = this.seasonTime
      ? Math.max(0, (time - this.seasonTime) / 1000)
      : 0;
    this.seasonTime = time;
    this.snowCover.depth.value = snow ? accumulation / 100 : 0;
    this.snowCover.night.value = night;
    if (snow && snowfall) this.snowfall ??= new Snowfall();
    if (christmas) this.christmas ??= new ChristmasLayer(this, scene);
    const tracks = snow && accumulation > 0;
    if (tracks && world.navigation) this.snowTracks ??= new SnowTracks(this);
    this.moveSeasonLayers(scene);
    this.snowfall?.update(this, world.camera, time, night);
    this.snowTracks?.update(dt, tracks, world);
    this.christmas?.update(world.camera);
  }

  setAtmosphere(mode: AtmosphereMode) {
    const next = normalizeAtmosphere(mode);
    if (next === this.atmosphere || this.disposed || this.contextLost) return;
    this.atmosphere = next;
    this.updateLighting(true);
  }
  tickClock(time: number) {
    this.clock.tick(time);
    if (
      this.clock.hour !== this.lastLightHour &&
      time - this.lastLightUpdate >= 100
    )
      this.updateLighting(false, time);
  }
  /** Four scalar changes reuse the cached sky PMREM. Camera movement is checked
   * independently of the clock so a fixed-hour trip restores the original light
   * on leaving the pilot, without generating an environment map per frame. */
  private applyStreetPilotLighting(time = performance.now(), force = false) {
    if (!force && time - this.pilotLightingCheckedAt < 100) return;
    this.pilotLightingCheckedAt = time;
    const { x, y, z } = this.camera.position;
    let weight = streetPilotLightingWeight(x, y - this.elevation(x, z), z);
    if (
      weight > 0 &&
      (this.cabinDisplayActive ||
        this.busVisit?.aboard ||
        this.skyTrainTravel?.active ||
        this.settings.mode === 'flight' ||
        this.interiors?.height(x, z) !== undefined)
    )
      weight = 0;
    if (!force && weight === this.pilotLightingWeight) return;
    this.pilotLightingWeight = weight;
    const base = this.pilotBaseLighting;
    const scale = streetPilotLightingMultipliers(base, weight);
    this.sun.intensity = base.sunIntensity * scale.sunIntensity;
    this.ambient.intensity = base.ambientIntensity * scale.ambientIntensity;
    this.scene.environmentIntensity =
      base.environmentIntensity * scale.environmentIntensity;
    this.renderer.toneMappingExposure = base.exposure * scale.exposure;
  }
  updateLighting(force = false, time = performance.now()) {
    const hour = this.clock.hour;
    this.lastLightHour = hour;
    this.lastLightUpdate = time;
    const lighting = sampleAtmosphere(hour, this.atmosphere),
      { angle: a, night } = lighting;
    // Keep the requested time and base sky. Powder in the air diffuses
    // daylight and softens the distance without creating new environment maps.
    const snow = this.season?.snow ? this.season.snowfall / 100 : 0;
    if (snow) {
      lighting.fogDensity += snow * 0.000024;
      lighting.zenith.lerp(lighting.horizon, 0.35 * snow);
      lighting.skyMix += (1 - lighting.skyMix) * 0.48 * snow;
      lighting.cloudCoverage += (1 - lighting.cloudCoverage) * 0.6 * snow;
      lighting.cloudDensity += (1 - lighting.cloudDensity) * 0.58 * snow;
      lighting.sunIntensity *= 1 - 0.26 * snow;
      lighting.ambientIntensity *= 1 + 0.09 * snow;
      lighting.celestialVisibility *= 1 - 0.76 * snow;
    }
    this.pilotBaseLighting = lighting;
    this.uniforms.night.value = night;
    this.overview?.settingsChanged(night);
    this.traffic?.streetLighting.update(hour, night);
    for (const n of this.data.nightMaterials || [])
      n.material.emissiveIntensity = night * n.intensity;
    for (const o of this.data.nightObjects || []) o.visible = night > 0.15;
    if (this.traffic)
      (
        this.traffic.lamps.material as THREE.MeshStandardMaterial
      ).emissiveIntensity = 0.05 + night * 1.7;
    this.sun.position.set(Math.cos(a) * 4500, Math.sin(a) * 5000, 1400);
    applyAtmosphereSky(this.sky, lighting);
    this.sky.visible = true;
    this.uniforms.skyHorizon.value.copy(lighting.horizon);
    this.uniforms.skyZenith.value.copy(lighting.zenith);
    if (this.skyEffects)
      this.skyEffects.atmosphereVisibility = lighting.celestialVisibility;
    this.sun.position.add(this.sun.target.position);
    this.sun.intensity = lighting.sunIntensity;
    this.sun.color.copy(lighting.sunColor);
    this.ambient.intensity = lighting.ambientIntensity;
    this.ambient.color.copy(lighting.hemisphereSky);
    this.ambient.groundColor.copy(lighting.hemisphereGround);
    if (this.environmentCache) {
      this.environmentTarget = this.environmentCache.get(
        this.atmosphere,
        lighting.environmentPhase,
      );
      this.scene.environment = this.environmentTarget.texture;
    }
    this.scene.environmentIntensity = lighting.environmentIntensity;
    this.scene.background = lighting.horizon;
    if (this.scene.fog) {
      this.scene.fog.color.copy(lighting.horizon);
      if (this.scene.fog instanceof THREE.FogExp2)
        this.scene.fog.density = lighting.fogDensity;
    }
    this.renderer.toneMappingExposure = lighting.exposure;
    this.applyStreetPilotLighting(time, true);
    const hourDelta = Math.abs(hour - this.lastShadowHour);
    const movedSun = Math.min(hourDelta, 24 - hourDelta) >= 1 / 30;
    if (force || (movedSun && time - this.lastSolarShadowUpdate >= 750)) {
      this.renderer.shadowMap.needsUpdate = true;
      this.lastShadowHour = hour;
      this.lastSolarShadowUpdate = time;
    }
  }
  animate = (time: number) => {
    if (
      this.disposed ||
      this.contextLost ||
      this.pageSuspended ||
      this.cabinDisplayActive
    )
      return;
    this.raf = requestAnimationFrame(this.animate);
    this.runtimePerformance?.beginFrame(time, {
      visible:
        !document.hidden && !this.pageSuspended && !this.cabinDisplayActive,
      mode:
        this.skyTrainTravel?.active && this.settings.mode === 'walk'
          ? 'skytrain'
          : this.settings.mode,
      quality: this.settings.quality,
    });
    try {
      this.uniforms.time.value = time / 1000;
      this.tickClock(time);
      if (this.transition) {
        const t = THREE.MathUtils.clamp(
            (performance.now() - this.transition.start) /
              this.transition.duration,
            0,
            1,
          ),
          u = t * t * (3 - 2 * t);
        this.camera.position.lerpVectors(
          this.transition.from,
          this.transition.to,
          u,
        );
        this.controls.target.lerpVectors(
          this.transition.fromTarget,
          this.transition.toTarget,
          u,
        );
        if (this.transition.fromQuaternion && this.transition.toQuaternion)
          this.camera.quaternion.slerpQuaternions(
            this.transition.fromQuaternion,
            this.transition.toQuaternion,
            u,
          );
        else this.camera.lookAt(this.controls.target);
        if (t === 1) {
          if (this.transition.localMap) this.controls.enabled = true;
          this.transition = null;
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
      if (this.traffic && this.settings.traffic) {
        if (this.runtimePerformance)
          this.runtimePerformance.measure('traffic', () =>
            updateTraffic(this, this.traffic!, time / 1000),
          );
        else updateTraffic(this, this.traffic, time / 1000);
      }
      if (this.railway && this.settings.trains) {
        if (this.runtimePerformance)
          this.runtimePerformance.measure('railway', () =>
            updateRailway(
              this,
              this.railway!,
              this.lastTime ? (time - this.lastTime) / 1000 : 0,
            ),
          );
        else
          updateRailway(
            this,
            this.railway,
            this.lastTime ? (time - this.lastTime) / 1000 : 0,
          );
      }
      if (this.harbour) {
        if (this.runtimePerformance)
          this.runtimePerformance.measure('harbour', () =>
            updateHarbour(
              this,
              this.harbour!,
              this.lastTime ? (time - this.lastTime) / 1000 : 0,
            ),
          );
        else
          updateHarbour(
            this,
            this.harbour,
            this.lastTime ? (time - this.lastTime) / 1000 : 0,
          );
      }
      if (this.settings.mode === 'orbit') {
        // A low view into the gallery plaza may look up at the star.
        // Give the normal orbit limit back when the camera leaves it.
        if (
          this.controls.maxPolarAngle > Math.PI * 0.5 &&
          (!this.season.christmas ||
            (this.controls.target.x - gallerySite.x) ** 2 +
              (this.controls.target.z - gallerySite.z) ** 2 >
              72 ** 2)
        )
          this.controls.maxPolarAngle = Math.PI * 0.485;
        if (!this.transition) {
          this.controls.dampingFactor = orbitDamping(time - this.lastTime);
          this.controls.update();
        }
      } else if (
        this.settings.mode !== 'flight' &&
        this.settings.mode !== 'tesla' &&
        this.settings.mode !== 'rocket' &&
        !this.busVisit?.aboard &&
        !this.skyTrainTravel?.active
      )
        this.navigation?.update((time - this.lastTime) / 1000);
      this.busWorldService?.update(
        this.lastTime ? (time - this.lastTime) / 1000 : 0,
      );
      this.busVisit?.update(this.lastTime ? (time - this.lastTime) / 1000 : 0);
      this.flight?.update(this.lastTime ? (time - this.lastTime) / 1000 : 0);
      this.tesla?.update(this.lastTime ? (time - this.lastTime) / 1000 : 0);
      this.rocket?.update(this.lastTime ? (time - this.lastTime) / 1000 : 0);
      this.skyTrainTravel?.update(
        this.lastTime ? (time - this.lastTime) / 1000 : 0,
      );
      this.soundscapeWorld?.update(time);
      this.interactions?.update(time);
      if (this.skyTrainTravel?.ready && this.railway)
        for (const train of this.railway.trains)
          if (train.kind === 'skytrain')
            for (const car of train.cars) car.group.visible = false;
      this.vehicleImpacts?.update(
        this.lastTime ? (time - this.lastTime) / 1000 : 0,
      );
      this.impactFeedback?.update(
        this.lastTime ? (time - this.lastTime) / 1000 : 0,
        this.camera,
        this.settings.quality,
      );
      this.driftEffects?.update(
        this.lastTime ? (time - this.lastTime) / 1000 : 0,
      );
      this.updateAutoQuality(time, this.lastTime ? time - this.lastTime : 0);
      this.pedestrians?.update(
        this.lastTime ? (time - this.lastTime) / 1000 : 0,
      );
      this.travelReturn?.update();
      this.sailingWaves?.update();
      this.discoveryMarker?.update(
        time,
        !!this.discoveryTarget && this.settings.mode === 'walk',
      );
      this.christmas?.advanceSanta(
        this.lastTime ? (time - this.lastTime) / 1000 : 0,
      );
      this.minimap?.draw(time);
      if (
        this.settings.mode === 'orbit' &&
        !this.transition?.localMap &&
        this.onLand(this.camera.position.x, this.camera.position.z)
      )
        this.camera.position.y = Math.max(
          this.camera.position.y,
          this.elevation(this.camera.position.x, this.camera.position.z) + 4,
        );
      this.updateLabels();
      // LOD changes alter shadow casters even when the sun does not move.
      if (this.camera.position.distanceTo(this.lastShadowCamera) > 120) {
        this.renderer.shadowMap.needsUpdate = true;
        this.lastShadowCamera.copy(this.camera.position);
      }
      this.lastTime = time;
      this.skyEffects.update(
        this.clock.hour,
        this.clock.calendarDay,
        time,
        this.camera,
      );
      this.renderScene();
      this.frames++;
      if (time - this.fpsAt > 800) {
        this.renderer.domElement.dataset.triangles = String(
          this.renderer.info.render.triangles,
        );
        this.renderer.domElement.dataset.drawCalls = String(
          this.renderer.info.render.calls,
        );
        this.renderer.domElement.dataset.geometries = String(
          this.renderer.info.memory.geometries,
        );
        this.renderer.domElement.dataset.pedestrians = JSON.stringify(
          this.pedestrians?.stats() ?? null,
        );
        const adaptive =
          this.settings.qualityMode === 'auto'
            ? this.autoQuality.snapshot()
            : null;
        this.renderer.domElement.dataset.quality = this.settings.quality;
        this.renderer.domElement.dataset.qualityMode =
          this.settings.qualityMode ?? 'manual';
        this.renderer.domElement.dataset.autoQuality = JSON.stringify(adaptive);
        this.renderer.domElement.dataset.sceneryMotion = JSON.stringify(
          this.sceneryMotion,
        );
        this.renderer.domElement.dataset.detailWork = JSON.stringify(
          this.detailWorkBudget?.stats ?? null,
        );
        this.stats.effectiveQuality = this.settings.quality;
        this.stats.autoQuality = adaptive ?? undefined;
        this.stats.renderWidth = this.renderer.domElement.width;
        this.stats.renderHeight = this.renderer.domElement.height;
        this.stats.fps = Math.round((this.frames * 1000) / (time - this.fpsAt));
        this.stats.trafficStop = this.navigation?.trafficStop?.caption || '';
        this.stats.busVisit = this.busVisit?.snapshot();
        this.stats.skyTrainTravel = this.skyTrainTravel?.snapshot();
        if (this.busWorldService)
          this.renderer.domElement.dataset.busWorldService = JSON.stringify(
            this.busWorldService.snapshot(),
          );
        this.renderer.domElement.dataset.busVisit = JSON.stringify(
          this.stats.busVisit ?? null,
        );
        const rocket = this.rocket?.snapshot;
        this.renderer.domElement.dataset.rocket = JSON.stringify(
          rocket ?? null,
        );
        this.renderer.domElement.dataset.busAssets = JSON.stringify(
          this.traffic?.busAssets.stats() ?? null,
        );
        this.stats.speed = Math.round(
          (this.rocket?.active
            ? rocket?.phase === 'returning'
              ? rocket.speed
              : (this.rocket.state?.speed ?? 0)
            : this.busVisit?.aboard
              ? this.busVisit.speedMps
              : this.skyTrainTravel?.active
                ? (this.stats.skyTrainTravel?.speedMps ?? 0)
                : this.tesla?.active
                  ? this.tesla.speedMps
                  : this.flight?.attached
                    ? this.flight.state?.speed || 0
                    : this.navigation?.speed || 0) * 3.6,
        );
        this.stats.clock = this.clock.snapshot();
        this.stats.heading = this.controls.getAzimuthalAngle();
        const location =
          this.tesla?.pose ||
          this.flight?.pose ||
          minimapPose(this.navigation, this.controls.target, this);
        [this.stats.lon, this.stats.lat] = unproject(location.x, location.z);
        this.stats.distance = Math.round(
          this.camera.position.distanceTo(this.controls.target),
        );
        this.stats.elevation = Math.round(
          this.settings.mode === 'orbit'
            ? this.elevation(this.controls.target.x, this.controls.target.z)
            : this.rocket?.active
              ? rocket?.phase === 'returning'
                ? rocket.altitude
                : (this.rocket.state?.position.y ?? 0)
              : this.tesla?.active
                ? (this.tesla.state?.position[1] ?? 0)
                : this.flight?.attached
                  ? this.flight.state!.y
                  : this.navigation?.position.y || 0,
        );
        this.onStats({ ...this.stats });
        this.fpsAt = time;
        this.frames = 0;
      }
    } finally {
      this.runtimePerformance?.endFrame();
    }
  };

  setLocale(locale: Locale) {
    this.locale = locale;
    this.renderer.domElement.setAttribute(
      'aria-label',
      translate(locale, 'canvasLabel'),
    );
    for (const label of this.labelElements) {
      const name = viewText(locale, label.id, 'name');
      label.element.textContent = name;
      label.element.setAttribute(
        'aria-label',
        translate(locale, 'goToPlace', { name }),
      );
    }
  }
  attachLabels(host: HTMLElement, onSelect: (id: string) => void) {
    const heights: Record<string, number> = {
      overview: 0,
      downtown: 100,
      stanley: 105,
      'prospect-point': 8,
      'brockton-point': 20,
      'beaver-lake': 8,
      'siwash-rock': 24,
      science: 65,
      bcplace: 70,
      lookout: 180,
      marine: 106,
      'central-library': 43,
      convention: 38,
      harbour: 30,
      canada: 70,
      waterfront: 28,
      railway: 12,
      skytrain: 18,
      english: 7,
      falsecreek: 12,
      lions: 130,
    };
    for (const v of VIEWS.filter(
      (v) => v.id !== 'overview' && v.id !== 'downtown',
    )) {
      const [x, z] = project(v.coord),
        existing = this.labelElements.find((label) => label.id === v.id);
      if (existing) {
        existing.position.y = this.elevation(x, z) + heights[v.id];
        continue;
      }
      const el = document.createElement('button');
      el.className = 'map-label';
      const name = viewText(this.locale, v.id, 'name');
      el.textContent = name;
      el.setAttribute(
        'aria-label',
        translate(this.locale, 'goToPlace', { name }),
      );
      el.addEventListener('click', () => onSelect(v.id));
      host.appendChild(el);
      this.labelElements.push({
        element: el,
        position: new THREE.Vector3(x, this.elevation(x, z) + heights[v.id], z),
        id: v.id,
        range: v.labelRange ?? 10500,
      });
    }
  }
  updateLabels() {
    this.mapLabelLayout.update(
      this.labelElements,
      this.camera,
      this.settings.labels && this.settings.mode === 'orbit',
    );
  }
  setDiscoveryTarget(target: DiscoveryTarget | null) {
    if (this.disposed) return;
    this.discoveryTarget =
      target && Number.isFinite(target.x) && Number.isFinite(target.z)
        ? { ...target }
        : null;
    if (this.discoveryTarget) {
      this.discoveryMarker ??= new DiscoveryMarker(this.scene);
      const { x, z } = this.discoveryTarget;
      this.discoveryMarker.place(
        this.discoveryTarget,
        this.navigation?.groundHeight(x, z) ?? this.elevation(x, z),
      );
    }
    this.discoveryMarker?.update(
      performance.now(),
      !!this.discoveryTarget && this.settings.mode === 'walk',
    );
    this.minimap?.draw(performance.now(), true);
  }
  drawMinimap(canvas: HTMLCanvasElement) {
    const inset = this.overview?.inset;
    if (this.overview && !inset) return;
    if (this.minimap?.canvas !== canvas || this.minimap.inset !== inset)
      this.minimap = new LocalMinimap(
        this,
        canvas,
        (id) => viewText(this.locale, id, 'name'),
        inset,
      );
    this.minimap.draw(performance.now(), true);
  }
  setMinimapSpan(span: number) {
    if (!this.minimap) return;
    this.minimap.span = span;
    this.minimap.draw(performance.now(), true);
  }
  navigateMinimap(event: MouseEvent) {
    if (this.skyTrainTravel?.active) return;
    const map = this.minimap;
    if (!map || (!this.overview && this.navigation?.mode !== 'orbit')) return;
    const canvas = map.canvas,
      rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const point = minimapWorldPoint(
      (((event.clientX - rect.left) / rect.width) * canvas.width) / 2,
      (((event.clientY - rect.top) / rect.height) * canvas.height) / 2,
      map.transform,
    );
    this.fly(
      {
        ...VIEWS[0],
        coord: unproject(point.x, point.z),
        distance: 1300,
        elevation: 0.8,
      },
      !this.overview,
    );
    this.overview?.view('camera');
  }

  screenshot() {
    if (this.overview) return this.overview.screenshot();
    this.renderScene();
    return this.renderer.domElement.toDataURL('image/png');
  }
  destroy() {
    document.removeEventListener('visibilitychange', this.visibilityChange);
    if (this.disposed) return;
    this.autoQuality?.flush?.();
    if (process.env.VANCOUVER_VISUAL_QA === '1') {
      this.startupQA?.dispose();
    }
    window.removeEventListener('pagehide', this.pageHide);
    window.removeEventListener('pageshow', this.pageShow);
    this.disposed = true;
    this.runtimePerformance?.dispose();
    this.soundscape?.dispose();
    this.holidayMusic?.dispose();
    this.soundscapeWorld = null;
    this.christmas?.dispose();
    this.snowfall?.dispose();
    this.snowTracks?.dispose();
    this.snowCover?.dispose();
    this.loadAbort.abort();
    this.overview?.dispose();
    this.overview = null;
    if (process.env.NODE_ENV === 'development') {
      const inspectWindow = window as Window & { __atlas?: CityEngine };
      if (inspectWindow.__atlas === this) delete inspectWindow.__atlas;
    }
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.mapLabelLayout?.dispose();
    this.labelElements.forEach((l) => l.element.remove());
    this.minimap = null;
    this.aoExclusions?.dispose();
    this.aoExclusions = null;
    this.travelReturn?.destroy();
    this.pedestrians?.dispose();
    this.pedestrians = null;
    this.flight?.destroy();
    this.tesla?.destroy();
    this.rocket?.destroy();
    this.interactions?.dispose();
    this.travelOcclusion?.dispose();
    this.travelOcclusion = null;
    this.interactions = null;
    this.busWorldService?.dispose();
    this.busWorldService = null;
    this.busVisit?.dispose();
    this.skyTrainTravel?.dispose();
    this.startupStation?.dispose();
    this.skyTrainTravel = null;
    this.busVisit = null;
    this.navigation?.destroy();
    this.placement?.destroy();
    this.controls?.dispose();
    this.landmarkDetails.forEach((l) => l.disposePending());
    this.siwashRock?.dispose();
    this.libraryVisit?.dispose();
    this.siwashRock = null;
    this.sceneryPreparation.dispose();
    this.landmarkWarmup?.dispose();
    this.landmarkWorker?.dispose();
    this.detailedTrees?.dispose();
    this.traffic?.nightLights?.dispose();
    this.traffic?.streetLighting?.dispose();
    this.traffic?.vehicleAssets?.dispose();
    this.traffic?.busAssets?.dispose();
    this.facadeDetails?.dispose();
    this.streetShowcase?.dispose();
    this.architecturalDetails?.dispose();
    this.streetFurniture?.dispose();
    this.vehicleImpacts?.dispose();
    this.impactFeedback?.dispose();
    this.driftEffects?.dispose();
    this.streetscapeKit?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      m.customDepthMaterial?.dispose();
      m.customDistanceMaterial?.dispose();
      if (m instanceof THREE.InstancedMesh) m.dispose();
      if (m.material) {
        for (const a of Array.isArray(m.material) ? m.material : [m.material]) {
          for (const v of Object.values(a))
            if (v instanceof THREE.Texture) v.dispose();
          a.dispose();
        }
      }
    });
    this.environmentCache?.dispose();
    this.extraTextures.forEach((t) => t.dispose());
    this.sun.shadow.dispose();
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    for (const m of this.roadMaterials.values()) m.map?.dispose();
    this.renderer?.domElement.removeEventListener(
      'webglcontextlost',
      this.graphicsContextLost,
    );
    this.renderer?.dispose();
    this.renderer?.forceContextLoss?.();
    this.renderer?.domElement.remove();
  }
}
