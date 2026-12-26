'use client';
import type {
  Departure as OpeningTrip,
  TripPhase,
} from '@/lib/city/startup-destinations';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ArrowUpRight,
  Compass,
  Plus,
  Minus,
  RotateCcw,
  MapPin,
  Mountain,
  Play,
  Pause,
  Layers,
  Sun,
  Camera,
  Mouse,
  Info,
  Eye,
  EyeOff,
  X,
  Footprints,
  Car,
  Orbit,
  ChevronsUp,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Maximize,
  Minimize,
  Languages,
  PersonStanding,
  Clock3,
  TrainFront,
  Ship,
  Plane,
  Helicopter,
  Map as MapIcon,
  SlidersHorizontal,
  Rocket,
} from 'lucide-react';
import { FlightControls, flightText } from '@/components/flight-controls';
import { RocketControls, rocketText } from '@/components/rocket-controls';
import { EMPTY_ROCKET, type RocketSnapshot } from '@/lib/city/rocket-snapshot';
import type { RocketController } from '@/lib/city/rocket-controller';
import { EMPTY_FLIGHT, type FlightSnapshot } from '@/lib/city/flight-snapshot';
import {
  TeslaControls,
  teslaText,
  FlyingCarIcon,
} from '@/components/tesla-controls';
import { VehicleConditionPanel } from '@/components/vehicle-condition-panel';
import { SeasonControls } from '@/components/season-controls';
import { HolidayMusicControls } from '@/components/holiday-music';
import { CitySoundControls } from '@/components/city-sound-controls';
import { PanelToggle, panelText } from '@/components/panel-toggle';
import { HudDock } from '@/components/hud-dock';
import '@/components/city-hud.css';
import { EMPTY_TESLA, type TeslaSnapshot } from '@/lib/city/tesla-snapshot';
import type { TeslaController } from '@/lib/city/tesla-controller';
import { DriftHoldButton, TravelJoystick } from '@/components/travel-joystick';
import { useWalkLook } from '@/components/use-walk-look';
import { CityInteractionOverlay } from '@/components/city-interaction-overlay';
import { LibraryLiftControl } from '@/components/library-lift-control';
import type { CityInteractions } from '@/lib/city/city-interactions';
import { MobilePlacement } from '@/components/mobile-placement';
import { TransitWorldStatus } from '@/components/transit-world-status';
import { TransitAttribution } from '@/components/transit-attribution';
import { BusVisitPanel } from '@/components/bus-visit-panel';
import { SkyTrainCabinPanel } from '@/components/skytrain-cabin-panel';
import {
  SkyTrainTravelPanel,
  skyTrainTravelText,
} from '@/components/skytrain-travel-panel';
import { EMPTY_SKYTRAIN_TRAVEL } from '@/lib/city/skytrain-travel-types';
import {
  DiscoveryPanel,
  type DiscoveryTarget,
} from '@/components/discovery-panel';
import type { DiscoveryRoute } from '@/lib/city/discovery-routes';
import { placeDiscoveryStart } from '@/lib/city/discovery-runtime';
import { placeLightLabStart } from '@/lib/city/light-lab-runtime';
import { SkyControls } from '@/components/sky-controls';
import { streetLink, type StreetId } from '@/lib/city/festival-routes';
import { DEFAULT_SEASON, shareChristmasView } from '@/lib/city/season-settings';
import {
  focusChristmasView,
  type ChristmasView,
} from '@/lib/city/season-views';
import type { AtmosphereMode } from '@/lib/city/atmosphere';
import {
  DEFAULT_SKY,
  normalizeSky,
  type SkySettings,
} from '@/lib/city/sky-state';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  DEFAULT_SETTINGS,
  VIEWS,
  type SceneStats,
  type Settings,
} from '@/lib/city/types';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  DEFAULT_LOCALE,
  LANGUAGES,
  LOCALE_STORAGE_KEY,
  resolveLocale,
  translate,
  viewText,
  type Locale,
  type MessageKey,
} from '@/lib/i18n';
import type { CityEngine } from '@/lib/city/engine';
import type { CitizenCharacter } from '@/lib/city/citizen';
import { startupErrorMessageKey } from '@/lib/city/startup-error';
import type { TravelView } from '@/lib/city/travel-camera';
import {
  DEFAULT_MINIMAP_SPAN,
  MINIMAP_SPANS,
  zoomMinimap,
  minimapZoomKey,
} from '@/lib/city/minimap';
import type { PlacementPreview } from '@/lib/city/placement';
import {
  canSwitchStreetMode,
  type TravelMode,
} from '@/lib/city/placement-geometry';
import {
  DEFAULT_CLOCK,
  CLOCK_RATES,
  formatClock,
  type ClockState,
} from '@/lib/city/clock';

const worldTransitQA =
  process.env.VANCOUVER_VISUAL_QA === '1' &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).has('world-station');

const TransitQA =
  process.env.VANCOUVER_VISUAL_QA === '1'
    ? lazy(() => import('@/components/city-life-transit-qa'))
    : null;

function LocalQARouter() {
  const transit = useSyncExternalStore<boolean | null>(
    () => () => {},
    () => new URLSearchParams(location.search).get('cityLifeTransitQa') === '1',
    () => null,
  );
  if (transit === null) return null;
  if (transit && TransitQA)
    return (
      <Suspense fallback={<p>Loading local transit QA…</p>}>
        <TransitQA onClose={() => location.assign('/')} />
      </Suspense>
    );
  return <Home />;
}

// One pending choice across modes, destinations and activities. A later
// choice always wins, including in the first frame after the city is ready.
type OpeningAction = 'tesla' | 'rocket' | { label: string; run: () => void };

export default function Page() {
  if (process.env.VANCOUVER_VISUAL_QA === '1') return <LocalQARouter />;
  return <Home />;
}

function CharacterOptions({
  character,
  onChange,
  tr,
}: {
  character: CitizenCharacter;
  onChange: (character: CitizenCharacter) => void;
  tr: (key: MessageKey) => string;
}) {
  return (
    <fieldset className="character-options">
      <legend>{tr('characterModel')}</legend>
      <div className="character-options-buttons">
        {(['male', 'female'] as const).map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={character === choice}
            onClick={() => onChange(choice)}
          >
            {tr(choice === 'male' ? 'maleCharacter' : 'femaleCharacter')}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Home() {
  const host = useRef<HTMLDivElement>(null),
    labelHost = useRef<HTMLDivElement>(null),
    selectedView = useRef<HTMLButtonElement>(null),
    minimap = useRef<HTMLCanvasElement>(null),
    engine = useRef<CityEngine | null>(null);
  const [flight, setFlight] = useState<FlightSnapshot>(EMPTY_FLIGHT);
  const [rocket, setRocket] = useState<RocketSnapshot>(EMPTY_ROCKET);
  const [rocketController, setRocketController] =
    useState<RocketController | null>(null);
  const [rocketChoosing, setRocketChoosing] = useState(false);
  const [tesla, setTesla] = useState<TeslaSnapshot>(EMPTY_TESLA);
  const [teslaController, setTeslaController] =
    useState<TeslaController | null>(null);
  const [teslaPreparing, setTeslaPreparing] = useState(false);
  const teslaEntering = useRef(false);
  const [touchUI, setTouchUI] = useState(false);
  const [phoneLandscape, setPhoneLandscape] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [collapsedPanels, setCollapsedPanels] = useState({
    explore: false,
    tools: false,
    map: false,
    travel: false,
    camera: false,
    status: false,
    modes: false,
    placement: false,
  });
  const togglePanel = (name: keyof typeof collapsedPanels) =>
    setCollapsedPanels((previous) => ({
      ...previous,
      [name]: !previous[name],
    }));
  const [interiorCutaway, setInteriorCutaway] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<
    'map' | 'travel' | 'tools' | 'modes' | null
  >(null);
  const touchMove = useCallback((x: number, y: number) => {
    const city = engine.current;
    if (city?.skyTrainTravel?.active) city.skyTrainTravel.setTouchAxes(x, y);
    else if (city?.busVisit?.aboard) city.busVisit.setTouchAxes(x, y);
    else city?.navigation?.setTouchAxes(x, y);
  }, []);
  const touchBrake = useCallback((held: boolean) => {
    if (engine.current?.navigation) engine.current.navigation.touchBrake = held;
  }, []);
  const touchDrift = useCallback((held: boolean) => {
    engine.current?.navigation?.setDriftHeld(held);
  }, []);
  const skyTrainMove = useCallback((x: number, y: number) => {
    engine.current?.skyTrainTravel?.setTouchAxes(x, y);
  }, []);
  const busMove = useCallback((x: number, y: number) => {
    engine.current?.busVisit?.setTouchAxes(x, y);
  }, []);
  useEffect(() => {
    const query = matchMedia('(any-pointer: coarse), (max-width: 900px)');
    const landscape = matchMedia(
      '(orientation: landscape) and (max-height: 540px)',
    );
    const update = () => {
      setTouchUI(query.matches || navigator.maxTouchPoints > 1);
      setPhoneLandscape(landscape.matches);
    };
    update();
    query.addEventListener('change', update);
    landscape.addEventListener('change', update);
    return () => {
      query.removeEventListener('change', update);
      landscape.removeEventListener('change', update);
    };
  }, []);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const tr = useCallback(
    (key: MessageKey, values?: Record<string, string | number>) =>
      translate(locale, key, values),
    [locale],
  );
  const number = (value: number) => value.toLocaleString(locale);
  const language = LANGUAGES.find((item) => item.id === locale)!;
  const chooseLocale = (value: unknown) => {
    const next = resolveLocale(value);
    setLocale(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* Storage can be disabled. */
    }
  };
  useEffect(() => {
    try {
      setLocale(resolveLocale(localStorage.getItem(LOCALE_STORAGE_KEY)));
    } catch {
      /* English remains the default. */
    }
  }, []);
  const [loadProgress, setLoadProgress] = useState(0);
  const [skyTrainCabinRequest, setSkyTrainCabinRequest] = useState(0);
  const [discoveryModal, setDiscoveryModal] = useState(false);
  const cabinActiveChange = useCallback((active: boolean) => {
    engine.current?.setCabinDisplayActive(active);
  }, []);

  const [openingAction, setOpeningAction] = useState<OpeningAction | null>(
    null,
  );
  const [openingTrip, setOpeningTrip] = useState<OpeningTrip | null>(null);
  const [openingPhase, setOpeningPhase] = useState<TripPhase>('map');
  const suggested = useRef(false);
  const [overview, setOverview] = useState(false);
  useEffect(() => {
    if (!overview) return;
    const city = engine.current;
    if (!city) return;
    const canvas = city.renderer.domElement;
    // React has committed the controls and removed the loading overlay.
    // Wait for a visible paint opportunity, including when opened in a hidden tab.
    let frame = 0,
      visible = false;
    const check = () => {
      if (city.disposed || city.contextLost || city !== engine.current) return;
      const rect = canvas.getBoundingClientRect();
      const mounted =
        !document.hidden &&
        canvas.isConnected &&
        rect.width > 0 &&
        rect.height > 0 &&
        // Verify the map can actually receive pointer input, even if
        // the loading layer stayed on top during a slow first paint.
        [0.4, 0.3, 0.5].some(
          (y) =>
            document.elementFromPoint(
              rect.left + rect.width * 0.5,
              rect.top + rect.height * y,
            ) === canvas,
        );
      if (mounted && visible) {
        city.overviewInteractive();
        return;
      }
      visible = mounted;
      frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [overview]);
  const [ready, setReady] = useState(false),
    [error, setError] = useState<ReturnType<
      typeof startupErrorMessageKey
    > | null>(null),
    [view, setView] = useState('overview'),
    [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS),
    [season, setSeason] = useState(DEFAULT_SEASON),
    [holidayMusic, setHolidayMusic] = useState<
      CityEngine['holidayMusic'] | null
    >(null),
    [holidayStreet, setHolidayStreet] = useState<StreetId>('gastown'),
    [panel, setPanel] = useState<'layers' | 'time' | null>(null),
    [skySettings, setSkySettings] = useState<SkySettings>({ ...DEFAULT_SKY }),
    [atmosphere, setAtmosphere] = useState<AtmosphereMode>('clear'),
    [hideTime, setHideTime] = useState(false),
    [about, setAbout] = useState(false),
    [tour, setTour] = useState(false),
    [clean, setClean] = useState(false),
    [notice, setNotice] = useState('');
  useEffect(() => {
    setMobilePanel(null);
  }, [settings.mode, touchUI, phoneLandscape]);
  const [carModel, setCarModel] = useState<'classic' | 'roadster'>('roadster');
  const [character, setCharacter] = useState<CitizenCharacter>('male');
  const chooseCharacter = (next: CitizenCharacter) => {
    engine.current?.navigation?.setCharacter(next);
    setCharacter(next);
  };
  const [returnMode, setReturnMode] = useState<TravelMode | null>(null);
  const [localOrbit, setLocalOrbit] = useState(false);
  const [travelView, setTravelView] = useState<TravelView>({
    mode: 'orbit',
    perspective: 'third',
    interior: 'interior',
  });
  const [placing, setPlacing] = useState<TravelMode | null>(null);
  const [placementPreview, setPlacementPreview] =
    useState<PlacementPreview | null>(null);
  const compactDrivingModes =
    touchUI &&
    phoneLandscape &&
    settings.mode !== 'orbit' &&
    settings.mode !== 'walk' &&
    !placing &&
    !flight.placing &&
    !rocket.placing &&
    !rocketChoosing;
  const modeOptionsOpen = mobilePanel === 'modes';
  const [minimapSpan, setMinimapSpan] = useState<number>(DEFAULT_MINIMAP_SPAN);
  const [stats, setStats] = useState<SceneStats>({
    buildings: 0,
    roads: 0,
    trees: 0,
    fps: 0,
    distance: 0,
    elevation: 0,
  });
  const [interactionController, setInteractionController] =
    useState<CityInteractions | null>(null);
  const interactionInput =
    ready &&
    settings.mode === 'walk' &&
    !clean &&
    !placing &&
    !flight.placing &&
    !rocket.active &&
    !rocket.placing &&
    !rocketChoosing &&
    !about &&
    !panel &&
    !discoveryModal &&
    (!mobilePanel || mobilePanel === 'map');
  const driveDriftEnabled =
    ready &&
    settings.mode === 'drive' &&
    !placing &&
    !about &&
    !panel &&
    !discoveryModal &&
    !stats.busVisit?.aboard &&
    (!mobilePanel || mobilePanel === 'map');
  const skyTrainState = stats.skyTrainTravel ?? EMPTY_SKYTRAIN_TRAVEL;
  const skyTrainActive = ['loading', 'station', 'riding'].includes(
    skyTrainState.phase,
  );
  const walkLook = useWalkLook(
    engine,
    interactionInput && !stats.busVisit?.aboard && !skyTrainActive,
    setNotice,
  );
  const skyTrainInput =
    ready &&
    !clean &&
    !placing &&
    !flight.placing &&
    !rocket.active &&
    !rocket.placing &&
    !rocketChoosing &&
    !about &&
    !panel &&
    !discoveryModal &&
    settings.mode === 'walk' &&
    !stats.busVisit?.aboard &&
    (!mobilePanel || mobilePanel === 'map');
  const busInput =
    ready &&
    !clean &&
    !placing &&
    !flight.placing &&
    !rocket.active &&
    !rocket.placing &&
    !rocketChoosing &&
    !about &&
    !panel &&
    !discoveryModal &&
    !skyTrainActive &&
    settings.mode === 'walk' &&
    (!mobilePanel || mobilePanel === 'map');
  useEffect(() => {
    const bus = engine.current?.busVisit;
    bus?.setInputEnabled(busInput);
    return () => bus?.setInputEnabled(false);
  }, [busInput, ready]);
  useEffect(() => {
    const travel = engine.current?.skyTrainTravel;
    travel?.setInputEnabled(skyTrainInput);
    return () => travel?.setInputEnabled(false);
  }, [skyTrainInput, ready]);
  useEffect(() => {
    const navigation = engine.current?.navigation;
    navigation?.setDriftInputEnabled(driveDriftEnabled);
    return () => navigation?.setDriftInputEnabled(false);
  }, [driveDriftEnabled]);
  const clock = stats.clock || DEFAULT_CLOCK;
  const clockLabel = formatClock(clock.hour);
  const changeClock = (patch: Partial<ClockState>) =>
    engine.current?.setClock(patch);
  const restoreStreetFocus = () => {
    const city = engine.current;
    return city?.navigation && city.navigation.mode !== 'orbit'
      ? city.renderer.domElement
      : true;
  };
  const tourIndex = useRef(0),
    settingsRef = useRef(settings);
  settingsRef.current = settings;
  const go = useCallback((id: string) => {
    if (engine.current?.previewing) {
      performance.mark('atlas.select-view.' + id);
      suggested.current = false;
      setOpeningAction(null);
      setOpeningTrip(null);
      setView(id);
      setLocalOrbit(false);
      engine.current.flyTo(id, false);
      return;
    }
    if (engine.current?.skyTrainTravel?.active)
      engine.current.skyTrainTravel.setOverview(true);
    if (engine.current && !engine.current.closeBusVisit()) return;
    setRocketChoosing(false);
    setLocalOrbit(false);
    setView(id);
    setSettings((s) => ({ ...s, mode: 'orbit' }));
    engine.current?.flyTo(id);
  }, []);
  useEffect(() => {
    let stopped = false;
    setReady(false);
    setOverview(false);
    setOpeningAction(null);
    setRocketController(null);
    setTeslaController(null);
    setRocketChoosing(false);
    setOpeningTrip(null);
    setError(null);
    setLoadProgress(0);
    import('@/lib/city/engine')
      .then(({ CityEngine }) => {
        if (stopped || !host.current) return;
        try {
          engine.current = new CityEngine(
            host.current,
            (snapshot) => {
              if (!stopped) setStats(snapshot);
            },
            () => {
              if (stopped) return;
              setReady(true);
              setOverview(false);
              if (engine.current) setSettings({ ...engine.current.settings });
              engine.current?.setLocale(localeRef.current);
              if (labelHost.current)
                engine.current?.attachLabels(labelHost.current, go);
              if (minimap.current) engine.current?.drawMinimap(minimap.current);
            },
            (message) => {
              if (stopped) return;
              setError(startupErrorMessageKey(message));
              setReady(false);
              setOverview(false);
            },
            (percent) => {
              if (!stopped)
                setLoadProgress((previous) => Math.max(previous, percent));
            },
            () => {
              const city = engine.current;
              if (stopped || !city) return;
              city.setLocale(localeRef.current);
              if (labelHost.current) {
                city.attachLabels(labelHost.current, go);
                city.updateLabels();
              }
              if (minimap.current) city.drawMinimap(minimap.current);
              setOverview(true);
            },
          );
          setSeason(engine.current.season);
          setHolidayMusic(engine.current.holidayMusic);
          engine.current.onOpeningState = (phase) => {
            if (stopped) return;
            setOpeningPhase(phase);
            if (phase === 'map') setOpeningTrip(null);
          };
        } catch (e) {
          if (!stopped) setError(startupErrorMessageKey(e));
        }
      })
      .catch((reason) => {
        if (!stopped) setError(startupErrorMessageKey(reason));
      });
    return () => {
      stopped = true;
      engine.current?.destroy();
      engine.current = null;
    };
  }, [go]);
  useEffect(() => {
    const city = engine.current;
    if (!ready || !city) return;
    setInteractionController(city.interactions);
    if (city.flight) {
      city.flight.onChange = setFlight;
      setFlight(city.flight.snapshot);
    }
    city.onFlightMode = (mode) => {
      setTour(false);
      setPlacing(null);
      setSettings((s) => ({ ...s, mode, autoRotate: false }));
    };
    if (city.rocket) {
      city.rocket.onChange = setRocket;
      setRocketController(city.rocket);
      setRocket(city.rocket.snapshot);
    }
    city.onRocketMode = (mode) => {
      setTour(false);
      setPlacing(null);
      setLocalOrbit(false);
      if (mode === 'orbit') {
        setHudHidden(false);
        setMobilePanel(null);
      }
      setSettings((s) => ({ ...s, mode, autoRotate: false }));
    };
    if (city.tesla) {
      city.tesla.onChange = setTesla;
      setTeslaController(city.tesla);
      setTesla(city.tesla.snapshot);
    }
    city.onTeslaMode = (mode) => {
      setTour(false);
      setPlacing(null);
      setLocalOrbit(false);
      setSettings((s) => ({ ...s, mode, autoRotate: false }));
    };
    city.onTravelReturnChange = setReturnMode;
    city.onTravelResume = (mode) => {
      setLocalOrbit(false);
      setTour(false);
      setPlacing(null);
      setSettings((s) => ({ ...s, mode, autoRotate: false }));
    };
    city.onTravelView = setTravelView;
    if (city.navigation) setTravelView(city.navigation.cameraView);
    city.onLocalOrbit = () => {
      setTour(false);
      setPlacing(null);
      setLocalOrbit(true);
      setSettings((s) => ({ ...s, mode: 'orbit', autoRotate: false }));
    };
    if (process.env.VANCOUVER_VISUAL_QA === '1')
      city.startupQA?.reactCommitted(city);
    return () => {
      if (city.flight) city.flight.onChange = () => {};
      city.onFlightMode = () => {};
      if (city.rocket) city.rocket.onChange = () => {};
      city.onRocketMode = () => {};
      if (city.tesla) city.tesla.onChange = () => {};
      city.onTeslaMode = () => {};
      city.onTravelReturnChange = () => {};
      city.onTravelResume = () => {};
      city.onTravelView = () => {};
      city.onLocalOrbit = () => {};
    };
  }, [ready]);
  useEffect(() => {
    if (ready && engine.current?.interiors)
      engine.current.interiors.cutawayEnabled = interiorCutaway;
  }, [ready, interiorCutaway]);
  useEffect(() => {
    if (ready) engine.current?.setMinimapSpan(minimapSpan);
  }, [ready, minimapSpan]);
  useEffect(() => {
    const canvas = minimap.current;
    if (!canvas) return;
    let lastWheel = -Infinity;
    const wheel = (event: WheelEvent) => {
      if (
        settingsRef.current.mode === 'orbit' ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.deltaY || performance.now() - lastWheel < 140) return;
      lastWheel = performance.now();
      setMinimapSpan((span) =>
        zoomMinimap(span, event.deltaY < 0 ? 'in' : 'out'),
      );
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => canvas.removeEventListener('wheel', wheel);
  }, []);
  useEffect(() => {
    const placement = engine.current?.placement;
    if (!ready || !placement) return;
    placement.onPreview = setPlacementPreview;
    placement.onCancel = () => setPlacing(null);
    placement.onCommit = (mode) => {
      setPlacing(null);
      setSettings((s) => ({ ...s, mode, autoRotate: false }));
      setNotice(mode === 'walk' ? 'walkMovementHelp' : 'placementStarted');
    };
    return () => {
      placement.onPreview = () => {};
      placement.onCancel = () => {};
      placement.onCommit = () => {};
    };
  }, [ready]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = tr('pageTitle');
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', tr('pageDescription'));
    engine.current?.setLocale(locale);
  }, [locale, ready, tr]);
  useEffect(() => {
    engine.current?.applySettings(settings);
  }, [settings]);
  // Keep map and tour selections in the short list without moving keyboard focus.
  useEffect(() => {
    if (!collapsedPanels.explore && !localOrbit && settings.mode === 'orbit')
      selectedView.current?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
  }, [view, localOrbit, collapsedPanels.explore, settings.mode]);
  useEffect(() => {
    if (!tour) return;
    tourIndex.current = 0;
    go(VIEWS[0].id);
    setSettings((s) => ({ ...s, autoRotate: true }));
    const timer = setInterval(() => {
      tourIndex.current = (tourIndex.current + 1) % VIEWS.length;
      go(VIEWS[tourIndex.current].id);
    }, 9500);
    return () => {
      clearInterval(timer);
      setSettings((s) => ({ ...s, autoRotate: false }));
    };
  }, [tour, go]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (
          ev.defaultPrevented ||
          ev.repeat ||
          (ev.target instanceof Element &&
            ev.target.closest(
              '[role="dialog"], [role="listbox"], [role="option"]',
            ))
        )
          return;
        if (panel || mobilePanel) {
          ev.preventDefault();
          if (panel) setPanel(null);
          else setMobilePanel(null);
          return;
        }
        if (engine.current?.christmas?.watchingSanta) {
          engine.current.christmas.releaseSanta();
          ev.preventDefault();
          return;
        }
        if (engine.current?.skyTrainTravel?.active) {
          setClean(false);
          engine.current.skyTrainTravel.setOverview(
            settingsRef.current.mode !== 'orbit',
          );
          ev.preventDefault();
          return;
        }
        if (rocketChoosing) {
          setRocketChoosing(false);
          return;
        }
        if (engine.current?.rocket?.placing) {
          engine.current.rocket.cancelPlacement();
          return;
        }
        if (engine.current?.rocket?.active) {
          engine.current.rocket.returnToCity();
          return;
        }
        if (engine.current?.flight?.placing) {
          engine.current.flight.cancelPlacement();
          return;
        }
        if (engine.current?.placement?.mode) {
          ev.preventDefault();
          engine.current.placement.cancel();
          return;
        }
        setClean(false);
        setPanel(null);
        setTour(false);
        if (settingsRef.current.mode !== 'orbit')
          engine.current?.leaveTravelAtLocation();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [panel, mobilePanel, rocketChoosing]);
  // Feature-detected WebMCP navigation follows the same visible UI actions.
  useEffect(() => {
    if (!ready) return;
    const context = (document as Document & { modelContext?: any })
      .modelContext;
    if (!context?.registerTool) return;
    const life = new AbortController();
    const register = (tool: any) => {
      try {
        Promise.resolve(
          context.registerTool(tool, { signal: life.signal }),
        ).catch(() => {});
      } catch {}
    };
    register({
      name: 'read_atlas',
      description:
        'Read available Vancouver viewpoints and the current visible exploration settings.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: () => ({
        viewpoints: VIEWS.map((v) => ({
          id: v.id,
          name: viewText(localeRef.current, v.id, 'name'),
        })),
        settings: settingsRef.current,
        season: engine.current?.season,
        clock: engine.current?.clock.snapshot(),
        language: localeRef.current,
      }),
    });
    register({
      name: 'explore_vancouver',
      description:
        'Move the 3D Vancouver camera to a geographic viewpoint and optionally change simulated time of day.',
      inputSchema: {
        type: 'object',
        properties: {
          viewpoint: { type: 'string', enum: VIEWS.map((v) => v.id) },
          hour: { type: 'number', minimum: 0, maximum: 24 },
        },
        required: ['viewpoint'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false },
      execute: async (input: unknown) => {
        const a = input as { viewpoint?: string; hour?: number };
        if (
          !a ||
          !VIEWS.some((v) => v.id === a.viewpoint) ||
          (a.hour !== undefined &&
            (!Number.isFinite(a.hour) || a.hour < 0 || a.hour > 24))
        )
          throw new Error(translate(localeRef.current, 'invalidView'));
        setTour(false);
        go(a.viewpoint!);
        if (a.hour !== undefined) engine.current?.setClock({ hour: a.hour });
        await new Promise((r) => setTimeout(r, 1900));
        return {
          viewpoint: a.viewpoint,
          hour: engine.current?.clock.hour ?? DEFAULT_CLOCK.hour,
        };
      },
    });
    return () => life.abort();
  }, [ready, go]);
  const change = (patch: Partial<Settings>) => {
    if (
      patch.mode !== undefined &&
      patch.mode !== 'walk' &&
      patch.mode !== 'orbit' &&
      engine.current?.skyTrainTravel?.active
    )
      return;
    if (
      (patch.mode !== undefined || patch.traffic === false) &&
      engine.current &&
      !engine.current.closeBusVisit()
    ) {
      setNotice('busVisitExitBlocked');
      return;
    }
    setSettings((s) => ({ ...s, ...patch }));
  };
  const finishBusVisit = () => {
    if (engine.current?.skyTrainTravel?.active) return false;
    const nav = engine.current?.navigation;
    if (nav?.walkSeat && !nav.leaveWalkSeat()) return false;
    if (engine.current && !engine.current.closeBusVisit()) {
      setNotice('busVisitExitBlocked');
      return false;
    }
    return true;
  };
  const prepareTravelPlacement = () => {
    if (engine.current && !engine.current.prepareTravelPlacement()) {
      setNotice('busVisitExitBlocked');
      return false;
    }
    return true;
  };
  const requestVisit = (
    id: string,
    label: string,
    run: () => void,
    point?: readonly [number, number],
  ) => {
    const city = engine.current;
    if (!city?.previewing) {
      setTour(false);
      run();
      return;
    }
    closeOpeningPanels();
    if (point) {
      chooseOpening(null);
      city.previewActivity(id, point);
      setLocalOrbit(true);
    } else go(id);
    setOpeningAction({ label, run });
  };
  const visitEntrance = (
    id: 'science' | 'canada' | 'waterfront' | 'central-library',
  ) => {
    const city = engine.current;
    const entry =
      id === 'central-library'
        ? city?.libraryVisit?.entry()
        : city?.interiors?.entry(id);
    if (!city?.navigation || !entry || !prepareTravelPlacement()) return;
    city.placement?.cancel();
    city.applySettings({
      ...city.settings,
      mode: 'walk',
      buildings: true,
      autoRotate: false,
    });
    if (!city.navigation.startAt('walk', entry)) {
      setNotice('placementUnavailable');
      return;
    }
    if (id === 'waterfront')
      city.skyTrainTravel?.trackWaterfrontEntrance(entry);
    setSettings({ ...city.settings });
    setTour(false);
    setPlacing(null);
    setView(id);
    setLocalOrbit(false);
    setPanel(null);
    setMobilePanel(null);
    setClean(false);
  };
  const visitLibrary = () => visitEntrance('central-library');
  const visitBus = async () => {
    const city = engine.current;
    if (!ready || !city) return;
    setTour(false);
    setPanel(null);
    setPlacing(null);
    setMobilePanel(null);
    setLocalOrbit(false);
    setClean(false);
    const pendingVisit = city.visitBusInterior();
    // Vehicle handoff is synchronous; cabin assets may still be loading.
    // Publish that mode before another settings change can reuse Tesla mode.
    if (!city.disposed) setSettings({ ...city.settings });
    await pendingVisit;
    if (!city.disposed) setSettings({ ...city.settings });
  };
  const selectView = (id: string) => {
    setTour(false);
    go(id);
  };
  const findTrain = (kind: 'steam' | 'skytrain') => {
    setTour(false);
    setPanel(null);
    setLocalOrbit(false);
    setView(kind === 'steam' ? 'railway' : 'skytrain');
    change({ mode: 'orbit', autoRotate: false, trains: true });
    engine.current?.focusTrain(kind);
  };
  const findHarbour = (kind: 'cruise' | 'seaplane' | 'helicopter') => {
    if (!engine.current?.focusHarbour(kind)) {
      setNotice('placementUnavailable');
      return;
    }
    setTour(false);
    setPanel(null);
    setMobilePanel(null);
    setLocalOrbit(false);
    setView('harbour');
    setSettings((s) => ({
      ...s,
      mode: 'orbit',
      autoRotate: false,
      harbour: true,
    }));
  };
  const current = VIEWS.find((v) => v.id === view)!;
  const capture = () => {
    const url = engine.current?.screenshot();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `Vancouver-${view}-${formatClock(engine.current?.clock.hour ?? DEFAULT_CLOCK.hour).replace(':', '-')}.png`;
    a.click();
    setNotice('savedImage');
  };
  const beginPlacement = (mode: TravelMode) => {
    if (teslaEntering.current) return;
    if (!prepareTravelPlacement()) return;
    if (!ready || !engine.current?.placement) {
      setNotice('placementUnavailable');
      return;
    }
    setRocketChoosing(false);
    engine.current?.rocket?.returnToCity();
    engine.current?.flight?.clear();
    setTour(false);
    setPanel(null);
    setClean(false);
    setNotice('');
    setPlacing(mode);
    setMobilePanel(null);
    change({ mode: 'orbit', autoRotate: false });
    engine.current.placement.begin(mode);
  };
  const switchInScene = (mode: TravelMode) => {
    if (!prepareTravelPlacement()) return false;
    const city = engine.current;
    if (!ready || city?.placement?.mode) return false;
    city?.rocket?.returnToCity();
    if (!city?.navigation?.switchStreetMode(mode)) return false;
    setTour(false);
    setPanel(null);
    setNotice('');
    change({ mode, autoRotate: false });
    return true;
  };
  const beginFlight = () => {
    if (teslaEntering.current) return;
    if (!prepareTravelPlacement()) return;
    if (!ready) return;
    setRocketChoosing(false);
    engine.current?.rocket?.returnToCity();
    setTour(false);
    setPanel(null);
    setPlacing(null);
    setMobilePanel(null);
    setClean(false);
    engine.current?.flight?.beginPlacement();
  };
  useEffect(() => {
    const city = engine.current;
    if (!ready || !rocketChoosing || !city || rocketController) return;
    let cancelled = false;
    performance.mark('atlas.rocket.chooser');
    void city
      .prepareRocket()
      .then((controller) => {
        if (cancelled || city !== engine.current || !controller) return;
        controller.onChange = setRocket;
        setRocketController(controller);
        setRocket(controller.snapshot);
      })
      .catch(() => {
        if (!cancelled) {
          setRocketChoosing(false);
          setNotice('placementUnavailable');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ready, rocketChoosing, rocketController]);
  const beginTesla = async () => {
    if (!ready || teslaEntering.current || !prepareTravelPlacement()) return;
    setRocketChoosing(false);
    engine.current?.rocket?.returnToCity();
    teslaEntering.current = true;
    setTeslaPreparing(true);
    setTour(false);
    setPanel(null);
    setPlacing(null);
    setMobilePanel(null);
    setClean(false);
    try {
      // Paint the entry status before preparing the city's collision metadata.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      const city = engine.current;
      if (city && !city.tesla) {
        const controller = await city.prepareTesla();
        if (!controller || engine.current !== city) return;
        controller.onChange = setTesla;
        setTeslaController(controller);
        setTesla(controller.snapshot);
      }
      if (!engine.current?.tesla?.enter({ localOnly: true }))
        setNotice('placementUnavailable');
    } catch {
      setNotice('placementUnavailable');
    } finally {
      teslaEntering.current = false;
      setTeslaPreparing(false);
    }
  };
  const chooseRocket = () => {
    if (engine.current?.previewing) return queueTool('rocket');
    if (!ready || teslaEntering.current || !prepareTravelPlacement()) return;
    engine.current?.placement?.cancel();
    engine.current?.flight?.clear();
    engine.current?.rocket?.returnToCity();
    setTour(false);
    setPanel(null);
    setPlacing(null);
    setMobilePanel(null);
    setClean(false);
    change({ mode: 'orbit', autoRotate: false });
    setHudHidden(false);
    setRocketChoosing(true);
  };
  const beginRocket = (kind: RocketSnapshot['kind']) => {
    if (
      !ready ||
      teslaEntering.current ||
      !engine.current?.rocket ||
      !prepareTravelPlacement()
    )
      return;
    setRocketChoosing(false);
    setPlacing(null);
    setTour(false);
    setLocalOrbit(false);
    setMobilePanel(null);
    setPanel(null);
    engine.current.rocket.beginPlacement(kind);
  };
  const switchMode = (mode: string) => {
    if (engine.current?.previewing) {
      if (mode === 'tesla') queueTool('tesla');
      else if (mode === 'orbit') chooseOpening(null);
      else if (mode === 'flight') chooseOpening('seaplane');
      else if (mode === 'walk' || mode === 'drive' || mode === 'boat')
        chooseOpening(mode);
      return;
    }
    if (teslaEntering.current) return;
    if (engine.current?.skyTrainTravel?.active) {
      const travel = engine.current.skyTrainTravel;
      setTour(false);
      setPanel(null);
      setMobilePanel(null);
      if (mode === 'orbit') {
        travel.setOverview(true);
        return;
      }
      // Only an unmoved Overview can return to its existing passenger. A new
      // location or transport choice releases that ownership before placement.
      if (mode === 'walk' && travel.canResumeOverview) {
        travel.setOverview(false);
        return;
      }
      if (!prepareTravelPlacement()) return;
    }
    if (!finishBusVisit()) return;
    engine.current?.rocket?.returnToCity();
    if (mode === 'tesla') {
      void beginTesla();
      return;
    }
    if (mode === 'flight') {
      beginFlight();
      return;
    }
    if (mode !== 'orbit') engine.current?.flight?.clear();
    if (mode === 'orbit') {
      if (engine.current?.tesla?.active) {
        engine.current.tesla.leaveToOrbit();
        setSettings((s) => ({ ...s, mode: 'orbit', autoRotate: false }));
        return;
      }
      setTour(false);
      engine.current?.placement?.cancel();
      engine.current?.flight?.cancelPlacement();
      change({ mode: 'orbit', autoRotate: false });
      engine.current?.leaveTravelAtLocation();
    } else if (!switchInScene(mode as TravelMode))
      beginPlacement(mode as TravelMode);
  };
  const startOpeningDrag = (
    event: React.PointerEvent<HTMLElement>,
    mode: OpeningTrip,
  ) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    chooseOpening(mode, event.nativeEvent);
  };
  const dragAircraft = (event: React.PointerEvent<HTMLElement>) => {
    if (engine.current?.previewing) return startOpeningDrag(event, 'seaplane');
    if (teslaEntering.current) return;
    if (event.button !== 0 || !ready) return;
    if (!prepareTravelPlacement()) return;
    setRocketChoosing(false);
    engine.current?.rocket?.returnToCity();
    event.preventDefault();
    event.stopPropagation();
    setTour(false);
    setPanel(null);
    setPlacing(null);
    setMobilePanel(null);
    setClean(false);
    event.currentTarget.setPointerCapture(event.pointerId);
    engine.current?.flight?.startDrag(event.nativeEvent);
  };
  const dragFigure = (
    event: React.PointerEvent<HTMLElement>,
    mode: TravelMode,
  ) => {
    if (teslaEntering.current) return;
    if (engine.current?.previewing) return startOpeningDrag(event, mode);
    if (event.button !== 0 || !ready) return;
    const city = engine.current;
    if (
      mode === 'walk' &&
      city?.skyTrainTravel?.active &&
      (city.settings.mode === 'walk' || city.skyTrainTravel.canResumeOverview)
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (city.settings.mode === 'orbit')
        city.skyTrainTravel.setOverview(false);
      city.renderer.domElement.focus({ preventScroll: true });
      return;
    }
    if (!prepareTravelPlacement()) return;
    event.preventDefault();
    event.stopPropagation();
    if (switchInScene(mode)) {
      engine.current?.renderer.domElement.focus({ preventScroll: true });
      return;
    }
    beginPlacement(mode);
    event.currentTarget.setPointerCapture(event.pointerId);
    engine.current?.placement?.startDrag(event.nativeEvent);
  };
  const quickStart = (street: string) => {
    if (!placing || !engine.current?.navigation) return;
    const mode = placing;
    engine.current.placement?.cancel();
    engine.current.navigation.setMode(mode, street);
    const actual = engine.current.navigation.mode;
    engine.current.settings.mode = actual;
    change({ mode: actual, autoRotate: false });
    setNotice(actual === 'walk' ? 'walkMovementHelp' : 'streetNotice');
  };
  const closeOpeningPanels = () => {
    setTour(false);
    setMobilePanel(null);
    setPanel(null);
    if (settingsRef.current.autoRotate) change({ autoRotate: false });
  };
  const chooseOpening = (id: OpeningTrip | null, event?: PointerEvent) => {
    closeOpeningPanels();
    setOpeningAction(null);
    suggested.current = false;
    engine.current?.prioritizeTrip(id, event);
    setOpeningTrip(id);
    if (id) performance.mark('atlas.select.' + id);
  };
  const visitDisplay = (site: ChristmasView, shared = false) => {
    const city = engine.current;
    if (!city) return;
    const district = focusChristmasView(city, site);
    if (!district) return false;
    if (typeof site === 'object') setHolidayStreet(site.street);
    if (!shared) shareChristmasView(city.season, site, city.clock.hour);
    closeOpeningPanels();
    setLocalOrbit(false);
    setView(district);
    if (site === 'walkGallery' || typeof site === 'object')
      setSettings({
        ...city.settings,
        mode: site === 'walkGallery' ? 'walk' : site.trip,
        autoRotate: false,
      });
    city.renderer.domElement.focus({ preventScroll: true });
    return true;
  };
  const plazaLink = useEffectEvent(() => {
    const params = new URLSearchParams(location.search);
    const preset = params.get('plaza');
    const street = streetLink(params);
    const santa = params.get('santa') === '1';
    const city = engine.current;
    if (
      !city ||
      !city.season.christmas ||
      openingTrip ||
      openingAction ||
      city.settings.mode !== 'orbit' ||
      (!santa &&
        !street &&
        !['night', 'day', 'walk', 'market', 'stag'].includes(preset ?? ''))
    )
      return;
    const plaza =
      preset === 'walk'
        ? 'walkGallery'
        : preset === 'market' || preset === 'stag'
          ? preset
          : 'gallery';
    const site = santa ? 'santa' : (street ?? plaza);
    if (!visitDisplay(site, true)) return;
    if (typeof site === 'string' && site !== 'walkGallery') setHudHidden(true);
    city.setClock({
      hour: site === 'gallery' && preset === 'day' ? 13 : 22,
      running: false,
    });
  });
  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => plazaLink());
    return () => cancelAnimationFrame(frame);
  }, [ready]);
  const shortcut = (mode: OpeningTrip) => {
    closeOpeningPanels();
    performance.mark('atlas.shortcut.' + mode);
    setOpeningAction(null);
    suggested.current = true;
    engine.current?.suggestedTrip(mode);
    setOpeningTrip(mode);
  };
  const queueTool = (kind: 'rocket' | 'tesla') => {
    chooseOpening(null);
    if (openingAction === kind) return;
    setOpeningAction(kind);
    engine.current?.prioritizeTool(kind);
  };
  const activateAction = useEffectEvent((kind: OpeningAction) => {
    setOpeningAction(null);
    if (typeof kind === 'object') kind.run();
    else if (kind === 'rocket') chooseRocket();
    else void beginTesla();
  });
  useEffect(() => {
    if (!ready || !openingAction) return;
    // Let the first full-city frame settle. A fresh input on those controls
    // supersedes an action requested while the overview was still active.
    const frame = requestAnimationFrame(() => activateAction(openingAction));
    const supersede = () => {
      cancelAnimationFrame(frame);
      setOpeningAction(null);
    };
    window.addEventListener('pointerdown', supersede, true);
    window.addEventListener('keydown', supersede, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', supersede, true);
      window.removeEventListener('keydown', supersede, true);
    };
  }, [ready, openingAction]);
  const visitFromTrip = (id: string) => {
    const city = engine.current;
    if (!ready || !city || !prepareTravelPlacement()) return;
    setTour(false);
    setPlacing(null);
    setPanel(null);
    setMobilePanel(null);
    setLocalOrbit(false);
    setRocketChoosing(false);
    city.placement?.cancel();
    city.flight?.cancelPlacement();
    city.rocket?.cancelPlacement();
    city.applySettings({ ...city.settings, mode: 'orbit', autoRotate: false });
    city.transition = null;
    city.flyTo(id, false);
    setSettings({ ...city.settings });
    setView(id);
    performance.mark('atlas.trip-view.' + id);
  };
  useEffect(() => {
    if (!overview || (!openingTrip && !openingAction)) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.repeat)
        chooseOpening(null);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [overview, openingTrip, openingAction]);
  useEffect(() => {
    const city = engine.current;
    if (!ready || !openingTrip || !city?.navigation || !city.flight) return;
    setOpeningTrip(null);
    if (city.openingHandoff) {
      performance.mark('atlas.trip.' + openingTrip);
      return;
    }
    // A failed optional travel packet falls back to normal map placement.
    if (openingTrip === 'helicopter' || openingTrip === 'seaplane') {
      city.flight.beginPlacement();
      if (suggested.current) city.flight.quick(openingTrip);
    } else if (!suggested.current) {
      city.placement?.begin(openingTrip);
      setPlacing(openingTrip);
    } else {
      city.navigation.setMode(
        openingTrip,
        openingTrip === 'boat'
          ? 'coal-harbour'
          : openingTrip === 'drive'
            ? 'ROBSON ST'
            : 'WATER ST',
      );
      const mode = city.navigation.mode;
      city.settings.mode = mode;
      setSettings({ ...city.settings, mode, autoRotate: false });
      setNotice(mode === 'walk' ? 'walkMovementHelp' : 'streetNotice');
    }
    city.renderer.domElement.focus({ preventScroll: true });
    performance.mark('atlas.trip.' + openingTrip);
  }, [ready, openingTrip]);
  const helmControl = (direction: string) => ({
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (
        event.button !== 0 ||
        (settings.mode !== 'boat' && settings.mode !== 'walk')
      )
        return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.dataset.pressFrame = String(engine.current?.lastTime);
      engine.current?.navigation?.hold(direction, true);
    },
    onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (settings.mode === 'boat' || settings.mode === 'walk')
        engine.current?.navigation?.hold(direction, false);
      // A quick tap between two renders still gets one small step.
      if (
        settings.mode === 'walk' &&
        event.currentTarget.dataset.pressFrame ===
          String(engine.current?.lastTime)
      )
        engine.current?.navigation?.step(direction);
    },
    onPointerCancel: () => engine.current?.navigation?.hold(direction, false),
    onLostPointerCapture: () =>
      engine.current?.navigation?.hold(direction, false),
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      if (settings.mode === 'drive' || event.detail === 0) {
        if (direction === 'neutral') {
          if (engine.current?.navigation)
            engine.current.navigation.boat.state.throttle = 0;
        } else engine.current?.navigation?.step(direction);
      }
    },
  });
  const beginDiscovery = useCallback((route: DiscoveryRoute, next: number) => {
    const city = engine.current;
    if (city && !city.closeBusVisit()) return false;
    if (!city || !placeDiscoveryStart(city, route, next)) return false;
    setTour(false);
    setPanel(null);
    setPlacing(null);
    setMobilePanel(null);
    setLocalOrbit(false);
    setSettings({ ...city.settings, mode: 'walk', autoRotate: false });
    return true;
  }, []);
  const discoveryTarget = useCallback((target: DiscoveryTarget | null) => {
    engine.current?.setDiscoveryTarget(target);
  }, []);
  const beginLightLab = useCallback(() => {
    const city = engine.current;
    if (city && !city.closeBusVisit()) return false;
    if (!city || !placeLightLabStart(city)) return false;
    setTour(false);
    setPanel(null);
    setPlacing(null);
    setMobilePanel(null);
    setLocalOrbit(false);
    setSettings({ ...city.settings, mode: 'walk', autoRotate: false });
    return true;
  }, []);
  const interactive = ready || overview;
  const openingFlight =
    openingTrip === 'seaplane' || openingTrip === 'helicopter';
  const selectedMode = overview
    ? (typeof openingAction === 'string' && openingAction) ||
      (openingFlight ? 'flight' : openingTrip) ||
      'orbit'
    : rocketChoosing || rocket.placing
      ? 'rocket'
      : flight.placing
        ? 'flight'
        : placing || settings.mode;
  const suggestedPlace =
    openingTrip &&
    {
      walk: 'Gastown',
      drive: 'Robson',
      boat: tr('coalHarbour'),
      seaplane: flightText(locale, 'quickPlane'),
      helicopter: flightText(locale, 'quickHeli'),
    }[openingTrip];
  return (
    <main
      data-opening-phase={overview ? openingPhase : undefined}
      data-travel-mode={
        overview && openingPhase === 'moving'
          ? openingTrip === 'helicopter' || openingTrip === 'seaplane'
            ? 'flight'
            : openingTrip
          : settings.mode
      }
      data-city-preview={overview ? 'active' : undefined}
      className={`atlas ${clean ? 'clean' : ''} ${settings.mode !== 'orbit' ? 'street-mode' : ''} ${placing || flight.placing || rocket.placing || rocketChoosing ? 'placement-mode' : ''} ${flight.placing ? 'flight-placement-mode' : ''} ${settings.mode === 'flight' ? 'flight-mode' : ''} ${settings.mode === 'tesla' ? 'tesla-mode' : ''} ${rocket.placing || rocketChoosing ? 'rocket-placement-mode' : ''} ${settings.mode === 'rocket' ? 'rocket-mode' : ''} ${touchUI ? 'touch-ui' : ''} ${hudHidden ? 'hud-hidden' : ''} ${collapsedPanels.tools ? 'tools-collapsed' : ''} ${collapsedPanels.map ? 'map-collapsed' : ''} ${mobilePanel ? `mobile-${mobilePanel}-open` : ''}`}
    >
      {rocketChoosing && !rocketController && (
        <output className="tesla-preparing glass ui-chrome">
          <Rocket size={19} /> {rocketText(locale, 'loading')}
          <button
            type="button"
            aria-label={tr('cancelPlacement')}
            onClick={() => setRocketChoosing(false)}
          >
            <X size={16} />
          </button>
        </output>
      )}
      {teslaPreparing && (
        <output className="tesla-preparing glass ui-chrome">
          <FlyingCarIcon size={19} /> {teslaText(locale, 'preparing')}
        </output>
      )}
      {stats.trafficStop && settings.mode === 'drive' && (
        <div role="status" className="traffic-stop-caption glass">
          {stats.trafficStop === 'please safe driving'
            ? stats.trafficStop
            : tr('policeStop')}
        </div>
      )}
      <div className="scene" ref={host} />
      <HudDock />
      <LibraryLiftControl
        city={engine.current}
        enabled={interactionInput}
        locale={locale}
        touch={touchUI}
      />
      <CityInteractionOverlay
        interactions={interactionController}
        enabled={interactionInput}
        locale={locale}
        touch={touchUI}
      />
      {process.env.VANCOUVER_VISUAL_QA === '1' && !worldTransitQA && (
        <BusVisitPanel
          city={engine.current}
          snapshot={stats.busVisit ?? null}
          locale={locale}
          touch={touchUI}
          controlsEnabled={busInput}
          onMove={busMove}
          visible={
            ready &&
            !skyTrainActive &&
            !rocket.active &&
            settings.mode !== 'tesla' &&
            !clean &&
            !about &&
            !placing &&
            !flight.placing &&
            !rocket.placing &&
            !rocketChoosing &&
            !panel &&
            !discoveryModal &&
            !mobilePanel
          }
          onPrepare={visitBus}
        />
      )}
      {process.env.VANCOUVER_VISUAL_QA === '1' && !worldTransitQA && (
        <SkyTrainTravelPanel
          locale={locale}
          snapshot={skyTrainState}
          visible={
            ready &&
            !clean &&
            !about &&
            !placing &&
            !flight.placing &&
            !rocket.placing &&
            !rocketChoosing &&
            settings.mode !== 'tesla' &&
            settings.mode !== 'flight' &&
            settings.mode !== 'rocket' &&
            !panel &&
            !discoveryModal &&
            (!mobilePanel || mobilePanel === 'map') &&
            !stats.busVisit?.aboard
          }
          touch={touchUI}
          controlsEnabled={skyTrainInput}
          onEnter={async (id) => {
            setTour(false);
            setPanel(null);
            setPlacing(null);
            setMobilePanel(null);
            await engine.current?.skyTrainTravel?.enter(id);
          }}
          onDestination={(id) =>
            engine.current?.skyTrainTravel?.chooseDestination(id)
          }
          onGoPlatform={() => {
            void engine.current?.skyTrainTravel?.goPlatform();
          }}
          onGoConcourse={() => {
            engine.current?.skyTrainTravel?.goConcourse();
          }}
          onBoard={() => {
            engine.current?.skyTrainTravel?.board();
          }}
          onAlight={() => {
            engine.current?.skyTrainTravel?.alight();
          }}
          onLeave={() => {
            engine.current?.skyTrainTravel?.leave();
          }}
          onMove={skyTrainMove}
        />
      )}
      {process.env.VANCOUVER_VISUAL_QA === '1' &&
        !worldTransitQA &&
        ready &&
        !skyTrainActive &&
        !rocket.active &&
        !clean &&
        !about &&
        settings.mode !== 'tesla' &&
        !placing &&
        !flight.placing &&
        !rocket.placing &&
        !rocketChoosing &&
        !panel &&
        !mobilePanel &&
        (!stats.busVisit || stats.busVisit.phase === 'idle') && (
          <button
            className="skytrain-cabin-launcher glass ui-chrome"
            onClick={() => {
              if (!finishBusVisit()) return;
              setTour(false);
              setSkyTrainCabinRequest((request) => request + 1);
            }}
          >
            <TrainFront size={17} /> {tr('skyTrainCabinDisplay')}
          </button>
        )}
      <TransitWorldStatus
        locale={locale}
        train={skyTrainState}
        onRetry={() => {
          void engine.current?.skyTrainTravel?.load();
        }}
        bus={stats.busVisit ?? null}
        visible={
          ready &&
          settings.mode === 'walk' &&
          !clean &&
          !about &&
          !panel &&
          !discoveryModal &&
          !mobilePanel &&
          !rocket.active &&
          !rocket.placing &&
          !rocketChoosing
        }
        touch={touchUI}
      />
      {process.env.VANCOUVER_VISUAL_QA === '1' && !worldTransitQA && (
        <SkyTrainCabinPanel
          locale={locale}
          visible={
            ready &&
            !clean &&
            !about &&
            !rocket.active &&
            !rocket.placing &&
            !rocketChoosing
          }
          request={skyTrainCabinRequest}
          quality={stats.effectiveQuality ?? settings.quality}
          compatible={engine.current?.compatibleGraphics ?? false}
          pixelRatio={engine.current?.renderer.getPixelRatio() ?? 1}
          onActiveChange={cabinActiveChange}
        />
      )}
      <DiscoveryPanel
        city={engine.current}
        locale={locale}
        onRequest={requestVisit}
        visible={
          interactive &&
          !(overview && (openingTrip || openingAction)) &&
          !skyTrainActive &&
          !rocket.active &&
          !clean &&
          !about &&
          !placing &&
          !flight.placing &&
          !rocket.placing &&
          !rocketChoosing &&
          (!stats.busVisit || stats.busVisit.phase === 'idle') &&
          !panel &&
          !mobilePanel
        }
        onBegin={beginDiscovery}
        onBeginLab={beginLightLab}
        onTargetChange={discoveryTarget}
        onModalActiveChange={setDiscoveryModal}
      />
      <FlightControls
        key={flight.attached ? flight.kind || 'flight' : 'placement'}
        controller={engine.current?.flight || null}
        state={flight}
        locale={locale}
        touch={touchUI}
        controlsEnabled={
          !about && !panel && (!mobilePanel || mobilePanel === 'map')
        }
        panelVisible={
          !about && !panel && (!mobilePanel || mobilePanel === 'travel')
        }
        optionsOpen={mobilePanel === 'travel'}
        onCloseOptions={() => setMobilePanel(null)}
      />
      <RocketControls
        controller={rocketController}
        snapshot={rocket}
        locale={locale}
        touch={touchUI}
        choosing={rocketChoosing}
        onChoose={beginRocket}
        onReturnToEarth={() => rocketController?.returnToEarth()}
        onCloseChoosing={() => setRocketChoosing(false)}
        controlsEnabled={
          !about &&
          !panel &&
          !discoveryModal &&
          (!mobilePanel || mobilePanel === 'map')
        }
        panelVisible={
          !about &&
          !panel &&
          !discoveryModal &&
          (!mobilePanel || mobilePanel === 'travel')
        }
        optionsOpen={mobilePanel === 'travel'}
        onCloseOptions={() => setMobilePanel(null)}
        minimal={touchUI && hudHidden}
        hidden={
          !ready ||
          clean ||
          about ||
          !!panel ||
          discoveryModal ||
          (settings.mode !== 'orbit' && settings.mode !== 'rocket')
        }
      />
      <TeslaControls
        controller={teslaController}
        state={tesla}
        locale={locale}
        touch={touchUI}
        controlsEnabled={
          !discoveryModal &&
          !about &&
          !panel &&
          (!mobilePanel || mobilePanel === 'map')
        }
        panelVisible={
          !discoveryModal &&
          !clean &&
          !about &&
          !panel &&
          (!mobilePanel || mobilePanel === 'travel')
        }
        optionsOpen={mobilePanel === 'travel'}
        onCloseOptions={() => setMobilePanel(null)}
      />
      <VehicleConditionPanel
        city={engine.current}
        locale={locale}
        visible={
          ready &&
          !clean &&
          !about &&
          !panel &&
          !mobilePanel &&
          !discoveryModal &&
          !rocket.active &&
          !rocket.placing &&
          !rocketChoosing
        }
      />
      {interactive && !clean && (
        <button
          type="button"
          className="hud-visibility-toggle glass"
          aria-label={panelText(
            locale,
            hudHidden ? 'showInterface' : 'hideInterface',
          )}
          title={panelText(
            locale,
            hudHidden ? 'showInterface' : 'hideInterface',
          )}
          aria-pressed={hudHidden}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            setHudHidden((previous) => !previous);
            setMobilePanel(null);
            setPanel(null);
            setAbout(false);
            if (event.detail > 0)
              engine.current?.renderer.domElement.focus({
                preventScroll: true,
              });
          }}
        >
          {hudHidden ? <Eye size={20} /> : <EyeOff size={20} />}
        </button>
      )}
      {touchUI && interactive && (
        <>
          <nav
            className="mobile-actions ui-chrome"
            aria-label={tr('touchTools')}
          >
            {!placing && (
              <button
                className="glass"
                aria-label={tr('touchMap')}
                aria-expanded={mobilePanel === 'map'}
                onClick={() => {
                  setPanel(null);
                  setMobilePanel(mobilePanel === 'map' ? null : 'map');
                }}
              >
                <MapIcon size={21} />
              </button>
            )}
            {!placing && settings.mode !== 'orbit' && (
              <button
                className="glass"
                aria-label={
                  settings.mode === 'rocket'
                    ? rocketText(locale, 'rocket')
                    : settings.mode === 'tesla'
                      ? teslaText(locale, 'options')
                      : settings.mode === 'flight'
                        ? flightText(locale, 'options')
                        : tr('touchTravelOptions')
                }
                aria-expanded={mobilePanel === 'travel'}
                onClick={() => {
                  setPanel(null);
                  setMobilePanel(mobilePanel === 'travel' ? null : 'travel');
                }}
              >
                <SlidersHorizontal size={21} />
              </button>
            )}
            <button
              className="glass"
              aria-label={tr('touchTools')}
              aria-expanded={mobilePanel === 'tools'}
              onClick={() => {
                setPanel(null);
                setMobilePanel(mobilePanel === 'tools' ? null : 'tools');
              }}
            >
              <Layers size={21} />
            </button>
            {!placing && (
              <button
                className="glass mobile-clock"
                aria-label={tr('timeControls')}
                aria-expanded={panel === 'time'}
                onClick={() => {
                  setMobilePanel(null);
                  setPanel(panel === 'time' ? null : 'time');
                }}
              >
                <Clock3 size={19} />
                {!hideTime && <span>{clockLabel}</span>}
              </button>
            )}
          </nav>
          {placing && (
            <MobilePlacement
              mode={placing}
              preview={placementPreview}
              tr={tr}
              onQuick={quickStart}
              onCancel={() => engine.current?.placement?.cancel()}
            />
          )}
          <div className="mobile-zoom ui-chrome glass">
            <button
              aria-label={tr('zoomIn')}
              onClick={() => engine.current?.zoom(0.75)}
            >
              <Plus size={22} />
            </button>
            <button
              aria-label={tr('zoomOut')}
              onClick={() => engine.current?.zoom(1.33)}
            >
              <Minus size={22} />
            </button>
          </div>
          {settings.mode !== 'orbit' &&
            settings.mode !== 'flight' &&
            settings.mode !== 'rocket' &&
            settings.mode !== 'tesla' &&
            !skyTrainState.seated &&
            !stats.busVisit?.seated &&
            !placing &&
            !rocket.active &&
            !rocket.placing &&
            !rocketChoosing &&
            !about &&
            !panel &&
            !discoveryModal &&
            (mobilePanel === null || mobilePanel === 'map') && (
              <TravelJoystick
                mode={settings.mode as TravelMode}
                label={tr('touchJoystick')}
                brakeLabel={tr(
                  settings.mode === 'boat' ? 'boatNeutral' : 'touchBrake',
                )}
                onMove={touchMove}
                onBrake={touchBrake}
                driftLabel={tr('drift')}
                driftHint={tr('driftHelp')}
                onDrift={driveDriftEnabled ? touchDrift : undefined}
              />
            )}
          {mobilePanel === 'travel' &&
            settings.mode !== 'flight' &&
            settings.mode !== 'rocket' &&
            settings.mode !== 'tesla' &&
            !placing && (
              <section
                className="mobile-travel-sheet glass ui-chrome"
                aria-label={tr('touchTravelOptions')}
              >
                <div className="touch-sheet-title">
                  <strong>{tr('touchTravelOptions')}</strong>
                  <button
                    aria-label={tr('close')}
                    onClick={() => setMobilePanel(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
                {settings.mode === 'walk' && (
                  <CharacterOptions
                    character={character}
                    onChange={chooseCharacter}
                    tr={tr}
                  />
                )}
                {settings.mode === 'drive' && (
                  <div
                    className="car-options"
                    role="group"
                    aria-label={tr('carModel')}
                  >
                    {(['classic', 'roadster'] as const).map((model) => (
                      <button
                        key={model}
                        aria-pressed={carModel === model}
                        onClick={() => {
                          engine.current?.navigation?.setCarModel(model);
                          setCarModel(model);
                        }}
                      >
                        {tr(model === 'classic' ? 'classicCar' : 'roadsterCar')}
                      </button>
                    ))}
                  </div>
                )}
                {(settings.mode === 'drive' || settings.mode === 'boat') &&
                  travelView.perspective === 'first' && (
                    <div
                      className="interior-options"
                      role="group"
                      aria-label={tr('vehicleView')}
                    >
                      {(['interior', 'clear'] as const).map((style) => (
                        <button
                          key={style}
                          aria-pressed={travelView.interior === style}
                          onClick={() =>
                            engine.current?.navigation?.setInterior(style)
                          }
                        >
                          {tr(
                            style === 'interior' ? 'interiorView' : 'clearView',
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                <button
                  className="choose-start"
                  onClick={() => beginPlacement(settings.mode as TravelMode)}
                >
                  <MapPin size={16} />
                  {tr('placementChange')}
                </button>
                <p>
                  {tr(
                    settings.mode === 'walk'
                      ? 'touchWalkHint'
                      : 'touchVehicleHint',
                  )}
                  {settings.mode === 'drive' && (
                    <>
                      <br />
                      {tr('touchDriftHint')}
                    </>
                  )}
                </p>
              </section>
            )}
        </>
      )}

      {ready &&
        !panel &&
        !stats.busVisit?.aboard &&
        !skyTrainActive &&
        settings.mode !== 'orbit' &&
        settings.mode !== 'flight' &&
        settings.mode !== 'rocket' &&
        settings.mode !== 'tesla' && (
          <aside
            className="travel-camera-card glass ui-chrome collapsible-panel"
            data-panel-collapsed={collapsedPanels.camera}
            aria-label={tr('travelCamera')}
            data-perspective={travelView.perspective}
          >
            <PanelToggle
              dockId="camera"
              icon={<Camera size={18} />}
              locale={locale}
              title={tr('travelCamera')}
              expanded={!collapsedPanels.camera}
              onToggle={() => togglePanel('camera')}
            />
            <div className="panel-collapse-heading">
              <Camera size={15} />
              <strong>
                {tr(
                  travelView.perspective === 'first'
                    ? 'firstPersonView'
                    : 'thirdPersonView',
                )}
              </strong>
            </div>
            {settings.mode === 'drive' && (
              <div
                className="car-options"
                role="group"
                aria-label={tr('carModel')}
              >
                {(['classic', 'roadster'] as const).map((model) => (
                  <button
                    key={model}
                    aria-pressed={carModel === model}
                    onClick={() => {
                      engine.current?.navigation?.setCarModel(model);
                      setCarModel(model);
                    }}
                  >
                    {tr(model === 'classic' ? 'classicCar' : 'roadsterCar')}
                  </button>
                ))}
              </div>
            )}
            {(settings.mode === 'drive' || settings.mode === 'boat') &&
            travelView.perspective === 'first' ? (
              <div
                className="interior-options"
                role="group"
                aria-label={tr('vehicleView')}
              >
                {(['interior', 'clear'] as const).map((style) => (
                  <button
                    key={style}
                    aria-pressed={travelView.interior === style}
                    onClick={() =>
                      engine.current?.navigation?.setInterior(style)
                    }
                  >
                    {tr(style === 'interior' ? 'interiorView' : 'clearView')}
                  </button>
                ))}
              </div>
            ) : (
              <p>
                {tr(
                  settings.mode === 'walk'
                    ? 'walkCameraHint'
                    : 'vehicleCameraHint',
                )}
              </p>
            )}
            {settings.mode === 'walk' && walkLook.supported && (
              <button
                type="button"
                className="walk-look"
                aria-pressed={walkLook.locked}
                aria-keyshortcuts="L"
                onClick={walkLook.toggle}
              >
                <Mouse size={15} />
                {tr(walkLook.locked ? 'mouseLookActive' : 'mouseLook')}
                {!walkLook.locked && <kbd>L</kbd>}
              </button>
            )}
          </aside>
        )}
      {ready && !panel && settings.mode === 'orbit' && returnMode && (
        <aside
          className="travel-camera-card glass ui-chrome collapsible-panel"
          data-panel-collapsed={collapsedPanels.camera}
          aria-label={tr('returnToTravel')}
        >
          <PanelToggle
            dockId="camera"
            icon={<Camera size={18} />}
            locale={locale}
            title={tr('returnToTravel')}
            expanded={!collapsedPanels.camera}
            onToggle={() => togglePanel('camera')}
          />
          <div className="panel-collapse-heading">
            <Camera size={15} />
            <strong>
              {tr(
                returnMode === 'walk'
                  ? 'returnToWalk'
                  : returnMode === 'drive'
                    ? 'returnToDrive'
                    : 'returnToBoat',
              )}
            </strong>
          </div>
          <p>{tr('returnToTravelHint')}</p>
        </aside>
      )}
      <div
        className={`map-labels ${!settings.labels || clean || hudHidden || (overview && !!openingTrip) ? 'hide-labels' : ''}`}
        ref={labelHost}
      />
      <header className="masthead ui-chrome">
        <a className="brand" href="/" aria-label="Vancouver Living Atlas">
          <span className="brand-mark">
            <Mountain size={22} />
          </span>
          <span>
            VANCOUVER
            <span className="brand-sub">{tr('brandSubtitle')}</span>
          </span>
        </a>
        {compactDrivingModes && (
          <button
            type="button"
            id="touch-modes-toggle"
            className="touch-modes-toggle"
            aria-controls="travel-mode-options"
            aria-expanded={modeOptionsOpen}
            aria-label={tr('explorationMode')}
            title={tr('explorationMode')}
            onClick={() => {
              setPanel(null);
              setMobilePanel(modeOptionsOpen ? null : 'modes');
            }}
          >
            <Compass size={18} aria-hidden="true" />
            <span>{tr('explorationMode')}</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        )}
        {ready &&
        (settings.mode !== 'orbit' ||
          placing ||
          flight.placing ||
          rocket.placing ||
          rocketChoosing) &&
        !teslaPreparing ? (
          <label className="travel-places">
            <MapPin size={16} aria-hidden="true" />
            <select
              aria-label={tr('exploreTitle')}
              data-trip-view
              value=""
              onChange={(event) => visitFromTrip(event.target.value)}
            >
              <option value="" disabled>
                {tr('exploreTitle')}
              </option>
              {VIEWS.map((v) => (
                <option key={v.id} value={v.id}>
                  {viewText(locale, v.id, 'name')}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="header-meta">
            <span className="status-dot" />
            {tr('region')}
            <span className="coord">49°17′ N · 123°08′ W</span>
          </div>
        )}
        <div className="language-control">
          <Select value={locale} onValueChange={chooseLocale}>
            <SelectTrigger
              className="language-trigger"
              aria-label={tr('language')}
              title={tr('language')}
            >
              <Languages size={16} />
              <span className="language-full">{language.label}</span>
              <span className="language-short">{language.short}</span>
            </SelectTrigger>
            <SelectContent
              finalFocus={restoreStreetFocus}
              align="end"
              alignItemWithTrigger={false}
              className="language-menu"
            >
              {LANGUAGES.map((item) => (
                <SelectItem key={item.id} value={item.id} lang={item.id}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <button
          className="text-button about-button"
          aria-label={tr('about')}
          onClick={() => setAbout(true)}
        >
          <Info size={15} />
          <span>{tr('about')}</span>
        </button>
        <a
          className="github-link"
          href="https://github.com/YiTaChen/vancouver-living-atlas"
          target="_blank"
          rel="noreferrer"
        >
          GitHub <ArrowUpRight size={15} />
        </a>
        {overview && (
          <progress
            className="city-progress"
            max="100"
            value={loadProgress}
            title={tr('overviewLoading')}
            aria-label={tr('loadingProgress')}
          />
        )}
      </header>
      <div
        id="travel-mode-options"
        hidden={compactDrivingModes && !modeOptionsOpen}
        className="mode-switch glass ui-chrome collapsible-panel"
        data-panel-collapsed={!touchUI && collapsedPanels.modes}
      >
        {!touchUI && (
          <PanelToggle
            dockId="modes"
            icon={<Compass size={18} />}
            locale={locale}
            title={tr('explorationMode')}
            expanded={!collapsedPanels.modes}
            onToggle={() => togglePanel('modes')}
          />
        )}
        <RadioGroup
          value={selectedMode}
          onValueChange={(mode) => {
            setRocketChoosing(false);
            engine.current?.rocket?.cancelPlacement();
            switchMode(mode);
          }}
          className="mode-radio"
          aria-label={tr('explorationMode')}
        >
          {[
            { id: 'orbit', name: tr('orbit'), icon: Orbit },
            { id: 'walk', name: tr('walk'), icon: PersonStanding },
            { id: 'drive', name: tr('drive'), icon: Car },
            { id: 'boat', name: tr('boat'), icon: Ship },
            { id: 'flight', name: flightText(locale, 'fly'), icon: Plane },
            { id: 'tesla', name: 'Tesla', icon: FlyingCarIcon },
          ].map((m) => (
            <label
              data-start={
                overview && m.id !== 'orbit' && m.id !== 'tesla'
                  ? m.id === 'flight'
                    ? 'seaplane'
                    : m.id
                  : undefined
              }
              data-early-tool={
                overview && m.id === 'tesla' ? 'tesla' : undefined
              }
              className={`mode-pill ${selectedMode === m.id ? 'active' : ''} ${m.id !== 'orbit' && m.id !== 'tesla' && (placing || !canSwitchStreetMode(settings.mode, m.id)) ? 'figure-handle' : ''}`}
              key={m.id}
              title={
                m.id === 'orbit' ||
                m.id === 'flight' ||
                m.id === 'tesla' ||
                (!placing && canSwitchStreetMode(settings.mode, m.id))
                  ? m.name
                  : tr(
                      m.id === 'walk'
                        ? 'placementDragWalk'
                        : m.id === 'boat'
                          ? 'placementDragBoat'
                          : 'placementDragDrive',
                    )
              }
              onPointerDownCapture={
                m.id === 'orbit' || m.id === 'tesla'
                  ? undefined
                  : m.id === 'flight'
                    ? dragAircraft
                    : (event) => dragFigure(event, m.id as TravelMode)
              }
              onClickCapture={
                m.id === 'flight'
                  ? (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (event.detail === 0) switchMode('flight');
                    }
                  : m.id === 'orbit' || m.id === 'tesla'
                    ? undefined
                    : (event) => {
                        if (event.detail > 0) {
                          event.preventDefault();
                          event.stopPropagation();
                        }
                      }
              }
            >
              <RadioGroupItem
                value={m.id}
                disabled={!interactive || teslaPreparing}
                className="mode-radio-dot"
              />
              <m.icon size={15} />
              {m.name}
            </label>
          ))}
          <button
            type="button"
            data-early-tool={overview ? 'rocket' : undefined}
            className={`mode-pill rocket-mode-button ${selectedMode === 'rocket' ? 'active' : ''}`}
            aria-pressed={selectedMode === 'rocket'}
            onClick={chooseRocket}
            disabled={!interactive || teslaPreparing}
            title={rocketText(locale, 'choose')}
          >
            <Rocket size={15} />
            {rocketText(locale, 'rocket')}
          </button>
        </RadioGroup>
      </div>
      {placing && (
        <>
          <section
            className="placement-panel glass ui-chrome collapsible-panel"
            data-panel-collapsed={collapsedPanels.placement}
            aria-label={tr(
              placing === 'walk'
                ? 'placeWalk'
                : placing === 'boat'
                  ? 'placeBoat'
                  : 'placeDrive',
            )}
          >
            <PanelToggle
              dockId="placement"
              icon={
                placing === 'walk' ? (
                  <Footprints size={18} />
                ) : placing === 'boat' ? (
                  <Ship size={18} />
                ) : (
                  <Car size={18} />
                )
              }
              locale={locale}
              title={tr(
                placing === 'walk'
                  ? 'placeWalk'
                  : placing === 'boat'
                    ? 'placeBoat'
                    : 'placeDrive',
              )}
              expanded={!collapsedPanels.placement}
              onToggle={() => togglePanel('placement')}
            />
            <div className="placement-heading">
              <button
                className="placement-figure figure-handle"
                aria-label={tr(
                  placing === 'walk'
                    ? 'placementDragWalk'
                    : placing === 'boat'
                      ? 'placementDragBoat'
                      : 'placementDragDrive',
                )}
                onPointerDown={(event) => dragFigure(event, placing)}
                onClick={(event) => {
                  if (event.detail === 0) {
                    engine.current?.placement?.aimCentre();
                    engine.current?.renderer.domElement.focus();
                  }
                }}
              >
                {placing === 'walk' ? (
                  <PersonStanding size={29} />
                ) : placing === 'boat' ? (
                  <Ship size={29} />
                ) : (
                  <Car size={29} />
                )}
              </button>
              <h2>
                {tr(
                  placing === 'walk'
                    ? 'placeWalk'
                    : placing === 'boat'
                      ? 'placeBoat'
                      : 'placeDrive',
                )}
              </h2>
              <button
                className="icon-button placement-cancel"
                aria-label={tr('cancelPlacement')}
                title={tr('cancelPlacement')}
                onClick={() => engine.current?.placement?.cancel()}
              >
                <X size={18} />
              </button>
            </div>
            <p className="desktop-placement-hint">{tr('placementHint')}</p>
            <p className="placement-detail">
              {tr(
                placing === 'walk'
                  ? 'placementWalkHint'
                  : placing === 'boat'
                    ? 'placementBoatHint'
                    : 'placementDriveHint',
              )}
            </p>
            <div
              className={`placement-readout ${placementPreview?.result.valid ? 'valid' : 'invalid'}`}
            >
              <b role="status" aria-live="polite">
                {placementPreview
                  ? placementPreview.result.valid
                    ? tr('placementReady')
                    : tr(placementPreview.result.reason)
                  : tr('placementMoveHint')}
              </b>
              {placementPreview && (
                <span>
                  {tr('placementLocation', {
                    lat: placementPreview.coordinate[1].toFixed(5),
                    lon: placementPreview.coordinate[0].toFixed(5),
                    height: Math.round(placementPreview.height),
                  })}
                </span>
              )}
              {placementPreview?.result.valid && placing === 'drive' && (
                <span>
                  {tr('placementRoad', {
                    name:
                      placementPreview.result.point.name ||
                      tr('placementUnnamedRoad'),
                  })}{' '}
                  ·{' '}
                  {tr('placementRoadSnap', {
                    distance: Math.round(
                      placementPreview.result.point.snappedDistance,
                    ),
                  })}
                </span>
              )}
            </div>
            <div className="placement-actions">
              <button
                className="placement-start"
                disabled={!placementPreview?.result.valid}
                onClick={() => engine.current?.placement?.commit()}
              >
                {tr('placementStart')} <ArrowUpRight size={15} />
              </button>
              <button onClick={() => engine.current?.placement?.cancel()}>
                {tr('cancelPlacement')}
              </button>
            </div>
            <div className="placement-quick">
              <span>{tr('placementQuick')}</span>
              {(placing === 'boat'
                ? [
                    [tr('coalHarbour'), 'coal-harbour'],
                    [tr('falseCreek'), 'false-creek'],
                    [tr('lostLagoon'), 'lost-lagoon'],
                  ]
                : [
                    ['Gastown', 'WATER ST'],
                    ['Robson', 'ROBSON ST'],
                    ['Beach Ave', 'BEACH AV'],
                  ]
              ).map(([label, street]) => (
                <button key={street} onClick={() => quickStart(street)}>
                  {label}
                </button>
              ))}
            </div>
            <p className="sr-only">{tr('placementAim')}</p>
          </section>
          {placementPreview && (
            <div
              className={`placement-marker ${placementPreview.result.valid ? 'valid' : 'invalid'}`}
              style={{
                left: placementPreview.screen[0],
                top: placementPreview.screen[1],
              }}
              aria-hidden="true"
            >
              {placing === 'walk' ? (
                <PersonStanding size={30} />
              ) : placing === 'boat' ? (
                <Ship size={30} />
              ) : (
                <Car size={30} />
              )}
              <span>{placementPreview.result.valid ? '✓' : '×'}</span>
            </div>
          )}
        </>
      )}
      <section
        className="explore-panel glass ui-chrome collapsible-panel"
        data-panel-collapsed={collapsedPanels.explore}
        aria-label={tr('exploreTitle')}
      >
        <PanelToggle
          dockId="explore"
          icon={<Compass size={18} />}
          locale={locale}
          title={tr('exploreTitle')}
          expanded={!collapsedPanels.explore}
          onToggle={() => togglePanel('explore')}
        />
        <h1 className="sr-only">{tr('exploreTitle')}</h1>
        <button
          className={`tour-button tour-toggle ${tour ? 'active' : ''}`}
          title={tr('viewpointCount', { count: VIEWS.length })}
          onClick={() => setTour((t) => !t)}
        >
          {tour ? <Pause size={16} /> : <Play size={16} />}
          <span>{tour ? tr('pauseTour') : tr('startTour')}</span>
          <span className="tour-time">
            {localOrbit ? '–' : VIEWS.indexOf(current) + 1}/{VIEWS.length}
          </span>
        </button>
        <div className="view-list">
          {VIEWS.map((v, i) => (
            <button
              key={v.id}
              ref={view === v.id ? selectedView : null}
              data-view={v.id}
              title={`${viewText(locale, v.id, 'name')} · ${viewText(locale, v.id, 'tag')}`}
              aria-pressed={!localOrbit && view === v.id}
              className={`view-button ${!localOrbit && view === v.id ? 'selected' : ''}`}
              onClick={() => selectView(v.id)}
            >
              <span className="view-number">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span>
                <b>{viewText(locale, v.id, 'name')}</b>
                <small>{viewText(locale, v.id, 'tag')}</small>
              </span>
            </button>
          ))}
        </div>
        {view === 'central-library' &&
          !localOrbit &&
          settings.mode === 'orbit' &&
          !placing && (
            <button
              className="tour-button library-visit-action"
              onClick={() =>
                requestVisit(
                  'central-library',
                  tr('enterLibrary'),
                  visitLibrary,
                )
              }
            >
              <Footprints size={17} /> {tr('enterLibrary')}
            </button>
          )}
      </section>
      <div
        className="nav-tools glass ui-chrome collapsible-panel"
        data-panel-collapsed={collapsedPanels.tools}
        role="group"
        aria-label={panelText(locale, 'tools')}
      >
        <PanelToggle
          dockId="tools"
          icon={<SlidersHorizontal size={18} />}
          locale={locale}
          title={panelText(locale, 'tools')}
          expanded={!collapsedPanels.tools}
          onToggle={() => togglePanel('tools')}
        />
        <button
          title={tr('zoomIn')}
          aria-label={tr('zoomIn')}
          onClick={() => engine.current?.zoom(0.75)}
          disabled={!interactive}
        >
          <Plus size={20} />
        </button>
        <button
          title={tr('zoomOut')}
          aria-label={tr('zoomOut')}
          onClick={() => engine.current?.zoom(1.33)}
          disabled={!interactive}
        >
          <Minus size={20} />
        </button>
        <span />
        <button
          title={tr('resetView')}
          aria-label={tr('resetView')}
          onClick={() => selectView('overview')}
        >
          <RotateCcw size={18} />
        </button>
        <button
          title={tr('northView')}
          aria-label={tr('northView')}
          onClick={() => {
            selectView('overview');
            engine.current?.fly({ ...VIEWS[0], azimuth: 0 }, !overview);
          }}
        >
          <Compass
            size={20}
            style={{
              transform: `rotate(${(-(stats.heading || 0) * 180) / Math.PI}deg)`,
            }}
          />
        </button>
        {!touchUI && settings.mode === 'flight' && flight.attached && (
          <button
            title={flightText(locale, 'options')}
            aria-label={flightText(locale, 'options')}
            aria-expanded={mobilePanel === 'travel'}
            aria-controls="flight-options"
            onClick={() => {
              setPanel(null);
              setMobilePanel(mobilePanel === 'travel' ? null : 'travel');
            }}
          >
            <SlidersHorizontal size={19} />
          </button>
        )}
        <span />
        <button
          title={
            hideTime
              ? tr('timeControls')
              : `${tr('timeControls')} · ${clockLabel}`
          }
          aria-label={
            hideTime
              ? tr('timeControls')
              : tr('timeClockLabel', {
                  time: clockLabel,
                  state: tr(clock.running ? 'timeRunning' : 'timeFixed'),
                })
          }
          aria-expanded={panel === 'time'}
          aria-controls="time-panel"
          className={`clock-tool ${hideTime ? 'time-hidden' : ''} ${panel === 'time' ? 'active' : ''} ${clock.running ? 'running' : 'fixed'}`}
          disabled={!interactive}
          onClick={() => setPanel((p) => (p === 'time' ? null : 'time'))}
        >
          <Clock3 size={17} />
          {!hideTime && <span className="clock-tool-time">{clockLabel}</span>}
        </button>
        <button
          title={tr('lightingLayers')}
          aria-label={tr('lightingLayers')}
          aria-expanded={panel === 'layers'}
          aria-controls="layers-panel"
          className={panel === 'layers' ? 'active' : ''}
          onClick={() => setPanel((p) => (p === 'layers' ? null : 'layers'))}
        >
          <Layers size={19} />
        </button>
        <button
          title={tr('downloadImage')}
          aria-label={tr('downloadImage')}
          onClick={capture}
        >
          <Camera size={19} />
        </button>
        <button
          title={tr('immersiveView')}
          aria-label={tr('immersiveView')}
          onClick={() => {
            setHudHidden(true);
            setPanel(null);
            setMobilePanel(null);
          }}
        >
          <Maximize size={18} />
        </button>
      </div>
      {panel === 'time' && (
        <section
          id="time-panel"
          className="settings-panel time-panel glass ui-chrome"
          aria-label={tr('timeControls')}
        >
          <div className="settings-title">
            <h2>
              <Clock3 size={18} />
              {tr('timeControls')}
            </h2>
            <button
              className="icon-button"
              aria-label={tr('closeTime')}
              onClick={() => setPanel(null)}
            >
              <X size={17} />
            </button>
          </div>
          <div className="sun-readout">
            <Sun size={20} />
            <span>
              {clock.hour >= 6 && clock.hour < 18
                ? tr('day')
                : clock.hour >= 18 && clock.hour < 21
                  ? tr('dusk')
                  : tr('night')}
            </span>
            <strong>{clockLabel}</strong>
          </div>
          <label className="clock-field-label">{tr('timeSeek')}</label>
          <Slider
            aria-label={tr('timeSeek')}
            min={0}
            max={1439}
            step={1}
            value={[Math.floor(clock.hour * 60)]}
            onValueChange={(value) =>
              changeClock({
                hour: (Array.isArray(value) ? value[0] : value) / 60,
              })
            }
          />
          <div className="clock-range">
            <span>00:00</span>
            <span>12:00</span>
            <span>23:59</span>
          </div>
          <div className="time-presets">
            {[
              { label: tr('morning'), hour: 8 },
              { label: tr('afternoon'), hour: 15 },
              { label: tr('sunset'), hour: 18 },
              { label: tr('afterDark'), hour: 22 },
            ].map((preset) => (
              <button
                key={preset.hour}
                onClick={() => changeClock({ hour: preset.hour })}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <p className="settings-note">
            {tr(clock.running ? 'timeFlowHint' : 'timeFixedHint')}
          </p>
          <div className="settings-divider" />
          <label className="layer-row time-flow-switch">
            <span>{tr('timeHide')}</span>
            <Switch
              aria-label={tr('timeHide')}
              aria-describedby="time-hide-hint"
              checked={hideTime}
              onCheckedChange={setHideTime}
            />
          </label>
          <p className="clock-background-note" id="time-hide-hint">
            {tr('timeHideHint')}
          </p>
          <label className="layer-row time-flow-switch">
            <span>{tr('timeFlow')}</span>
            <Switch
              aria-label={tr('timeFlow')}
              checked={clock.running}
              onCheckedChange={(running) => changeClock({ running })}
            />
          </label>
          <p className={`clock-state ${clock.running ? 'running' : 'fixed'}`}>
            {clock.running ? <Play size={12} /> : <Pause size={12} />}
            {tr(clock.running ? 'timeRunning' : 'timeFixed')}
          </p>
          <div className="settings-divider" />
          <label className="clock-field-label" id="time-speed-label">
            {tr('timeSpeed')}
          </label>
          <Select
            value={String(clock.rate)}
            onValueChange={(value) => {
              if (value !== null) changeClock({ rate: Number(value) });
            }}
          >
            <SelectTrigger
              className="clock-rate-trigger"
              aria-labelledby="time-speed-label"
            >
              <span>
                {tr('timeRate', { rate: clock.rate })}
                {clock.rate === 1
                  ? ` · ${tr('realTime')}`
                  : clock.rate === DEFAULT_CLOCK.rate
                    ? ` · ${tr('timeDefault')}`
                    : ''}
              </span>
            </SelectTrigger>
            <SelectContent
              finalFocus={restoreStreetFocus}
              alignItemWithTrigger={false}
              className="language-menu"
            >
              {CLOCK_RATES.map((rate) => (
                <SelectItem key={rate} value={String(rate)}>
                  {tr('timeRate', { rate })}
                  {rate === 1
                    ? ` · ${tr('realTime')}`
                    : rate === DEFAULT_CLOCK.rate
                      ? ` · ${tr('timeDefault')}`
                      : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="clock-explanation">
            {tr('timeRateHint', { minutes: number(clock.rate) })}
            <br />
            {tr('timeDayLength', { minutes: number(1440 / clock.rate) })}
          </p>
          <label className="clock-field-label" htmlFor="atmosphere-mode">
            {tr('atmosphereTitle')}
          </label>
          <Select
            value={atmosphere}
            onValueChange={(value) => {
              if (value !== 'clear' && value !== 'overcast') return;
              setAtmosphere(value);
              engine.current?.setAtmosphere(value);
            }}
          >
            <SelectTrigger
              id="atmosphere-mode"
              aria-label={tr('atmosphereTitle')}
            >
              <SelectValue>
                {tr(
                  atmosphere === 'clear'
                    ? 'atmosphereClear'
                    : 'atmosphereOvercast',
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="clear">{tr('atmosphereClear')}</SelectItem>
              <SelectItem value="overcast">
                {tr('atmosphereOvercast')}
              </SelectItem>
            </SelectContent>
          </Select>
          <p className="settings-note">{tr('atmosphereHint')}</p>
          <SkyControls
            value={skySettings}
            tr={tr}
            onChange={(patch) => {
              setSkySettings((current) => normalizeSky(patch, current));
              engine.current?.skyEffects.configure(patch);
            }}
          />
          <p className="clock-background-note">
            {tr('timeBackgroundHint')} {tr('simulatedNote')}
          </p>
        </section>
      )}
      {panel === 'layers' && (
        <section
          id="layers-panel"
          className="settings-panel glass ui-chrome"
          aria-label={tr('lightingSettings')}
        >
          <div className="settings-title">
            <h2>{tr('lightingLayers')}</h2>
            <button
              className="icon-button"
              aria-label={tr('closeSettings')}
              onClick={() => setPanel(null)}
            >
              <X size={17} />
            </button>
          </div>
          <CitySoundControls
            soundscape={engine.current?.soundscape ?? null}
            locale={locale}
          />
          {season.christmas && holidayMusic && (
            <HolidayMusicControls player={holidayMusic} tr={tr} />
          )}
          <SeasonControls
            value={season}
            street={holidayStreet}
            selectStreet={setHolidayStreet}
            tr={tr}
            onVisit={
              ready &&
              selectedMode === 'orbit' &&
              !skyTrainActive &&
              !stats.busVisit?.aboard &&
              !teslaPreparing
                ? visitDisplay
                : undefined
            }
            onChange={(next) => {
              engine.current?.setSeason(next);
              setSeason(next);
            }}
          />
          {[
            { key: 'buildings', label: tr('buildingsLayer') },
            { key: 'trees', label: tr('treesLayer') },
            { key: 'traffic', label: tr('trafficLayer') },
            { key: 'trains', label: tr('trainsLayer') },
            { key: 'harbour', label: tr('harbourLayer') },
            { key: 'labels', label: tr('labelsLayer') },
            { key: 'autoRotate', label: tr('autoRotate') },
          ].map((s) => (
            <label className="layer-row" key={s.key}>
              <span>{s.label}</span>
              <Switch
                aria-label={s.label}
                checked={Boolean(settings[s.key as keyof Settings])}
                onCheckedChange={(v) => change({ [s.key]: v })}
              />
            </label>
          ))}
          <label className="layer-row">
            <span>{tr('interiorCutaway')}</span>
            <Switch
              aria-label={tr('interiorCutaway')}
              checked={interiorCutaway}
              onCheckedChange={(v) => {
                setInteriorCutaway(v);
                if (engine.current) engine.current.data.interiorCutaway = v;
                if (engine.current?.interiors)
                  engine.current.interiors.cutawayEnabled = v;
              }}
            />
          </label>
          <p className="panel-note">{tr('interiorHint')}</p>
          <div className="rail-actions">
            {(['science', 'canada', 'waterfront'] as const).map((id) => (
              <button
                key={id}
                onClick={() =>
                  requestVisit(id, viewText(locale, id, 'name'), () =>
                    visitEntrance(id),
                  )
                }
              >
                {tr(
                  id === 'science'
                    ? 'enterScience'
                    : id === 'canada'
                      ? 'enterCanada'
                      : 'enterWaterfront',
                )}
              </button>
            ))}
            <button
              onClick={() =>
                requestVisit(
                  'central-library',
                  tr('enterLibrary'),
                  visitLibrary,
                )
              }
            >
              {tr('enterLibrary')}
            </button>
          </div>
          <div className="rail-actions">
            <button
              onClick={() =>
                requestVisit('railway', tr('findSteamTrain'), () =>
                  findTrain('steam'),
                )
              }
            >
              <TrainFront size={16} /> {tr('findSteamTrain')}
            </button>
            <button
              onClick={() =>
                requestVisit('skytrain', tr('findSkyTrain'), () =>
                  findTrain('skytrain'),
                )
              }
            >
              <TrainFront size={16} /> {tr('findSkyTrain')}
            </button>
          </div>
          <p className="clock-background-note">{tr('railNote')}</p>
          <div className="rail-actions">
            <button
              onClick={() => {
                setPanel(null);
                change({ harbour: true });
                selectView('harbour');
              }}
            >
              <Ship size={16} />
              {tr('findHarbour')}
            </button>
          </div>
          <div className="rail-actions">
            {(
              [
                { id: 'seaplane', icon: Plane, label: 'findSeaplane' },
                { id: 'helicopter', icon: Helicopter, label: 'findHelicopter' },
                { id: 'cruise', icon: Ship, label: 'findCruise' },
              ] as const
            ).map((a) => (
              <button
                key={a.id}
                onClick={() =>
                  requestVisit('harbour', tr(a.label), () => findHarbour(a.id))
                }
              >
                <a.icon size={16} />
                {tr(a.label)}
              </button>
            ))}
          </div>
          <p className="clock-background-note">{tr('harbourNote')}</p>
          <div className="settings-divider" />
          <label className="quality-label">{tr('quality')}</label>
          <RadioGroup
            aria-label={tr('quality')}
            value={settings.qualityMode === 'auto' ? 'auto' : settings.quality}
            onValueChange={(quality) => {
              if (quality === 'auto') change({ qualityMode: 'auto' });
              else if (
                quality === 'balanced' ||
                quality === 'high' ||
                quality === 'ultra'
              )
                change({ qualityMode: 'manual', quality });
            }}
            className="quality-options"
          >
            <label>
              <RadioGroupItem value="auto" />
              {tr('autoQuality')}
            </label>
            <label>
              <RadioGroupItem value="ultra" />
              {tr('ultraQuality')}
              <span className="quality-badge">ULTRA</span>
            </label>
            <label>
              <RadioGroupItem value="high" />
              {tr('highQuality')}
            </label>
            <label>
              <RadioGroupItem value="balanced" />
              {tr('balancedQuality')}
            </label>
          </RadioGroup>
          <p className="quality-description">
            {tr(
              settings.qualityMode === 'auto'
                ? 'autoQualityDescription'
                : settings.quality === 'ultra'
                  ? 'ultraQualityDescription'
                  : settings.quality === 'high'
                    ? 'highQualityDescription'
                    : 'balancedQualityDescription',
            )}
          </p>
          <div className="quality-performance">
            <span>{tr('effectiveQuality')}</span>
            <span>
              {tr(
                (stats.effectiveQuality ?? settings.quality) === 'ultra'
                  ? 'ultraQuality'
                  : (stats.effectiveQuality ?? settings.quality) === 'high'
                    ? 'highQuality'
                    : 'balancedQuality',
              )}
            </span>
          </div>
          {engine.current?.compatibleGraphics && (
            <p className="quality-description">
              {tr('compatibleGraphicsNote')}
            </p>
          )}
          <div className="quality-performance">
            <span>{tr('renderResolution')}</span>
            <span>
              {stats.renderWidth || '—'} × {stats.renderHeight || '—'} ·{' '}
              {stats.fps || '—'} FPS
            </span>
          </div>
        </section>
      )}
      <section
        className="map-inset glass ui-chrome collapsible-panel"
        data-panel-collapsed={!touchUI && collapsedPanels.map}
        aria-label={tr(settings.mode === 'orbit' ? 'minimap' : 'localMinimap')}
      >
        {!touchUI && (
          <PanelToggle
            dockId="map"
            icon={<MapIcon size={18} />}
            locale={locale}
            title={panelText(locale, 'map')}
            expanded={!collapsedPanels.map}
            onToggle={() => togglePanel('map')}
          />
        )}
        {touchUI && (
          <button
            className="touch-map-close"
            aria-label={tr('close')}
            onClick={() => setMobilePanel(null)}
          >
            <X size={17} />
          </button>
        )}
        <div className="mini-title">
          <span className="mini-location-title">
            {settings.mode !== 'orbit' &&
              (settings.mode === 'tesla' ? (
                <FlyingCarIcon size={15} />
              ) : settings.mode === 'rocket' ? (
                <Rocket size={14} />
              ) : settings.mode === 'flight' ? (
                <Plane size={15} />
              ) : settings.mode === 'boat' ? (
                <Ship size={15} />
              ) : settings.mode === 'drive' ? (
                <Car size={15} />
              ) : (
                <Footprints size={15} />
              ))}
            {tr(settings.mode === 'orbit' ? 'peninsula' : 'youAreHere')}
          </span>
          <span aria-label={tr('northUp')}>N ↑</span>
        </div>
        <div className="mini-map-surface">
          <canvas
            ref={minimap}
            width={560}
            height={360}
            tabIndex={settings.mode === 'orbit' ? -1 : 0}
            aria-label={tr(
              settings.mode === 'orbit' ? 'minimap' : 'localMinimapHelp',
            )}
            onPointerDown={(ev) => ev.stopPropagation()}
            onKeyDown={(ev) => {
              if (settings.mode === 'orbit') return;
              const direction = minimapZoomKey(ev);
              if (direction) {
                ev.preventDefault();
                ev.stopPropagation();
                setMinimapSpan((span) => zoomMinimap(span, direction));
              }
            }}
            onClick={(ev) => {
              if (settings.mode !== 'orbit') return;
              if (overview) {
                chooseOpening(null);
                setLocalOrbit(true);
              }
              engine.current?.navigateMinimap(ev.nativeEvent);
            }}
          />
          {settings.mode !== 'orbit' && (
            <div className="mini-zoom">
              <button
                disabled={!ready || minimapSpan <= MINIMAP_SPANS[0]}
                aria-label={tr('minimapZoomIn')}
                title={tr('minimapZoomIn')}
                onClick={() =>
                  setMinimapSpan((span) => zoomMinimap(span, 'in'))
                }
              >
                <Plus size={16} />
              </button>
              <button
                disabled={
                  !ready ||
                  minimapSpan >= MINIMAP_SPANS[MINIMAP_SPANS.length - 1]
                }
                aria-label={tr('minimapZoomOut')}
                title={tr('minimapZoomOut')}
                onClick={() =>
                  setMinimapSpan((span) => zoomMinimap(span, 'out'))
                }
              >
                <Minus size={16} />
              </button>
            </div>
          )}
        </div>
        <div className="mini-caption">
          {settings.mode === 'orbit' ? (
            <span>Stanley Park ↔ Science World</span>
          ) : (
            <>
              <span className="mini-follow">
                <i />
                {tr('followingLocation')}
              </span>
              <span className="mini-coordinates">
                {stats.lat?.toFixed(5)}, {stats.lon?.toFixed(5)}
              </span>
            </>
          )}
        </div>
      </section>
      {!stats.busVisit?.aboard &&
        !skyTrainActive &&
        settings.mode !== 'orbit' &&
        settings.mode !== 'flight' &&
        settings.mode !== 'rocket' &&
        settings.mode !== 'tesla' && (
          <div
            className="street-controls glass ui-chrome collapsible-panel"
            data-panel-collapsed={collapsedPanels.travel}
          >
            <PanelToggle
              dockId="travel"
              icon={
                settings.mode === 'walk' ? (
                  <Footprints size={18} />
                ) : settings.mode === 'boat' ? (
                  <Ship size={18} />
                ) : (
                  <Car size={18} />
                )
              }
              locale={locale}
              title={tr(
                settings.mode === 'drive'
                  ? 'streetDrive'
                  : settings.mode === 'boat'
                    ? 'streetBoat'
                    : 'streetWalk',
              )}
              expanded={!collapsedPanels.travel}
              onToggle={() => togglePanel('travel')}
            />
            <div className="street-title">
              <span>
                {settings.mode === 'drive'
                  ? tr('streetDrive')
                  : settings.mode === 'boat'
                    ? tr('streetBoat')
                    : tr('streetWalk')}
              </span>
              {(settings.mode === 'drive' || settings.mode === 'boat') && (
                <b>
                  {settings.mode === 'boat'
                    ? (Math.abs(stats.speed || 0) / 1.852).toFixed(1)
                    : Math.abs(stats.speed || 0)}{' '}
                  <small>{settings.mode === 'boat' ? 'kn' : 'km/h'}</small>
                </b>
              )}
            </div>
            {settings.mode === 'walk' && (
              <CharacterOptions
                character={character}
                onChange={chooseCharacter}
                tr={tr}
              />
            )}
            <button
              className="choose-start"
              onClick={() => beginPlacement(settings.mode as TravelMode)}
            >
              <MapPin size={16} />
              {tr('placementChange')}
            </button>
            <div className="street-shortcuts">
              {(settings.mode === 'boat'
                ? [
                    [tr('coalHarbour'), 'coal-harbour'],
                    [tr('falseCreek'), 'false-creek'],
                    [tr('lostLagoon'), 'lost-lagoon'],
                  ]
                : [
                    ['Gastown', 'WATER ST'],
                    ['Robson', 'ROBSON ST'],
                    ['Beach Ave', 'BEACH AV'],
                  ]
              ).map(([label, id]) => (
                <button
                  key={id}
                  onClick={() => {
                    if (!finishBusVisit()) return;
                    if (
                      settings.mode !== 'flight' &&
                      settings.mode !== 'rocket' &&
                      settings.mode !== 'tesla'
                    )
                      engine.current?.navigation?.setMode(settings.mode, id);
                  }}
                >
                  {label}
                </button>
              ))}
              {settings.mode !== 'boat' && (
                <button
                  onClick={() => {
                    if (finishBusVisit())
                      engine.current?.navigation?.startBridge('burrard');
                  }}
                >
                  Burrard
                </button>
              )}
            </div>
            <p>
              {tr(
                settings.mode === 'boat'
                  ? 'boatMovementHelp'
                  : settings.mode === 'walk'
                    ? 'walkMovementHelp'
                    : 'movementHelp',
              )}
              <br />
              {settings.mode === 'boat'
                ? tr('boatNeutralHelp')
                : settings.mode === 'drive'
                  ? tr('brakeHelp')
                  : tr('speedHelp')}{' '}
              · {tr('lookHelp')}
              {settings.mode === 'drive' && (
                <>
                  <br />
                  {tr('driftHelp')}
                </>
              )}
              <br />
              {tr('travelZoomHelp')}
            </p>
            {settings.mode === 'drive' && (
              <DriftHoldButton
                label={tr('drift')}
                hint={tr('driftHelp')}
                onHeld={touchDrift}
                className="drive-drift-hold"
                disabled={touchUI || !driveDriftEnabled}
              />
            )}
            {settings.mode === 'boat' && (
              <button className="boat-neutral" {...helmControl('neutral')}>
                {tr('boatNeutral')}
              </button>
            )}
            <div className="dpad">
              <button aria-label={tr('turnLeft')} {...helmControl('left')}>
                <ChevronLeft />
              </button>
              <button
                aria-label={tr('moveForward')}
                {...helmControl('forward')}
              >
                <ChevronsUp />
              </button>
              <button
                aria-label={tr('moveBackward')}
                {...helmControl('backward')}
              >
                <ChevronDown />
              </button>
              <button aria-label={tr('turnRight')} {...helmControl('right')}>
                <ChevronRight />
              </button>
            </div>
          </div>
        )}
      <div className="view-caption ui-chrome">
        <span>
          {localOrbit
            ? tr('yourLocation')
            : `${viewText(locale, current.id, 'tag')} / ${String(VIEWS.indexOf(current) + 1).padStart(2, '0')}`}
        </span>
        <h2>
          {localOrbit ? tr('localView') : viewText(locale, current.id, 'name')}
        </h2>
        <p>
          {localOrbit
            ? tr('localViewDescription')
            : viewText(locale, current.id, 'description')}
        </p>
      </div>
      <footer
        className="bottom-bar glass ui-chrome collapsible-panel"
        data-panel-collapsed={collapsedPanels.status}
      >
        <PanelToggle
          dockId="status"
          icon={<MapPin size={18} />}
          locale={locale}
          title={panelText(locale, 'status')}
          expanded={!collapsedPanels.status}
          onToggle={() => togglePanel('status')}
        />
        <div>
          <MapPin size={15} />
          <b>
            {skyTrainActive
              ? skyTrainTravelText(locale, 'title')
              : settings.mode === 'orbit'
                ? localOrbit
                  ? tr('localView')
                  : viewText(locale, current.id, 'name')
                : settings.mode === 'rocket'
                  ? rocketText(locale, rocket.kind)
                  : settings.mode === 'flight'
                    ? flightText(locale, flight.kind || 'fly')
                    : settings.mode === 'walk'
                      ? tr('streetWalk')
                      : settings.mode === 'boat'
                        ? tr('streetBoat')
                        : tr('streetDrive')}
          </b>
          <span className="muted">
            {settings.mode === 'orbit'
              ? tr('viewDistance', { distance: number(stats.distance) })
              : tr('elevation', { height: number(stats.elevation) })}
          </span>
        </div>
        <div className="scene-count">
          <span>
            {tr('buildingCount', {
              count: stats.buildings ? number(stats.buildings) : '—',
            })}
          </span>
          <span>
            {tr('treeCount', {
              count: stats.trees ? number(stats.trees) : '—',
            })}
          </span>
          <span>{stats.fps || '—'} FPS</span>
        </div>
        {!skyTrainActive && (
          <p>
            {settings.mode === 'orbit'
              ? tr('orbitHelp')
              : walkLook.locked
                ? tr('mouseLookActive')
                : tr('escapeHelp')}
          </p>
        )}
      </footer>
      <div className="attribution ui-chrome">
        <a
          href="https://opendata.vancouver.ca/pages/licence/"
          target="_blank"
          rel="noreferrer"
        >
          City of Vancouver · OGL
        </a>
        <span> / </span>
        <a
          href="https://www.translink.ca/about-us/doing-business-with-translink/app-developer-resources/gtfs/gtfs-data"
          target="_blank"
          rel="noreferrer"
          title="Offline GTFS · illustrative timing"
        >
          TransLink GTFS
        </a>
        <span> / </span>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap · ODbL
        </a>
      </div>
      {clean && (
        <button className="exit-clean glass" onClick={() => setClean(false)}>
          <Minimize size={16} />
          {tr('restoreControls')}
        </button>
      )}
      {notice && (
        <div className="toast glass" role="status">
          {notice === 'walkMovementHelp' && touchUI
            ? tr('touchWalkHint')
            : tr(notice as MessageKey)}
        </div>
      )}
      <Dialog open={about} onOpenChange={setAbout}>
        <DialogContent className="about-dialog" showCloseButton={false}>
          <DialogClose
            className="about-close icon-button"
            aria-label={tr('close')}
          >
            <X size={18} />
          </DialogClose>
          <a
            className="about-repo-link"
            href="https://github.com/YiTaChen/vancouver-living-atlas"
            target="_blank"
            rel="noreferrer"
          >
            GitHub · Vancouver Living Atlas <ArrowUpRight size={16} />
          </a>
          <DialogHeader>
            <DialogTitle>{tr('pageTitle')}</DialogTitle>
            <DialogDescription>{tr('aboutIntro')}</DialogDescription>
          </DialogHeader>
          <p>{tr('aboutBody')}</p>
          <TransitAttribution />
          <dl>
            {(['terrain', 'buildings', 'detail', 'license'] as const).map(
              (section) => (
                <div key={section}>
                  <dt>{tr(`${section}Heading`)}</dt>
                  <dd>{tr(`${section}Body`)}</dd>
                </div>
              ),
            )}
          </dl>
          <div className="about-links">
            <a
              href="https://github.com/YiTaChen/vancouver-living-atlas"
              target="_blank"
              rel="noreferrer"
            >
              {tr('sourceHistory')} <ArrowUpRight size={14} />
            </a>
            <a
              href="https://github.com/YiTaChen/vancouver-living-atlas/blob/main/DATA_SOURCES.md"
              target="_blank"
              rel="noreferrer"
            >
              {tr('dataAccuracy')} <ArrowUpRight size={14} />
            </a>
          </div>
        </DialogContent>
      </Dialog>
      {overview && (
        <>
          {(openingAction || openingTrip) && (
            <div className="opening-status glass ui-chrome">
              {openingFlight && openingPhase !== 'moving' && (
                <div className="opening-aircraft">
                  {(['seaplane', 'helicopter'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      data-aircraft={kind}
                      data-start={kind === 'helicopter' ? kind : undefined}
                      aria-pressed={openingTrip === kind}
                      onPointerDown={(event) => startOpeningDrag(event, kind)}
                      onClick={(event) => {
                        if (!event.detail) chooseOpening(kind);
                      }}
                    >
                      {kind === 'helicopter' ? (
                        <Helicopter size={16} />
                      ) : (
                        <Plane size={16} />
                      )}
                      {flightText(locale, kind)}
                    </button>
                  ))}
                </div>
              )}
              <output>
                {openingAction
                  ? typeof openingAction === 'object'
                    ? openingAction.label + ' · ' + tr('overviewLoading')
                    : openingAction === 'tesla'
                      ? teslaText(locale, 'preparing')
                      : rocketText(locale, 'loading')
                  : !openingTrip
                    ? tr('overviewLoading')
                    : openingPhase === 'pending'
                      ? tr('preparingTrip')
                      : openingPhase === 'valid'
                        ? tr('placementReady')
                        : openingPhase === 'invalid'
                          ? tr(
                              openingTrip === 'drive'
                                ? 'placementRoadRequired'
                                : openingTrip === 'boat' ||
                                    openingTrip === 'seaplane'
                                  ? 'placementWaterRequired'
                                  : 'placementInvalid',
                            )
                          : openingPhase === 'moving'
                            ? tr(
                                openingTrip === 'seaplane' ||
                                  openingTrip === 'helicopter'
                                  ? 'placementStarted'
                                  : openingTrip,
                              )
                            : tr('placementMoveHint')}
              </output>
              {openingTrip && openingPhase !== 'moving' && (
                <button
                  type="button"
                  className="suggested-place"
                  data-quick={openingTrip}
                  data-suggested={openingTrip}
                  aria-label={tr('placementQuick') + ' · ' + suggestedPlace}
                  onClick={() => shortcut(openingTrip)}
                >
                  {suggestedPlace}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="icon-button"
                aria-label={tr('cancelPlacement')}
                data-trip-cancel
                onClick={() => chooseOpening(null)}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {openingTrip && openingPhase === 'moving' && (
            <div className="opening-choice glass ui-chrome">
              {(openingTrip === 'seaplane' || openingTrip === 'helicopter'
                ? ['R', 'F', 'A', 'D']
                : ['W', 'S', 'A', 'D']
              ).map((key) => (
                <button
                  type="button"
                  key={key}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    engine.current?.openingControl(key.toLowerCase(), true);
                  }}
                  onLostPointerCapture={() =>
                    engine.current?.openingControl(key.toLowerCase(), false)
                  }
                  onKeyDown={(e) => {
                    if (e.key === ' ' || e.key === 'Enter')
                      engine.current?.openingControl(key.toLowerCase(), true);
                  }}
                  onKeyUp={() =>
                    engine.current?.openingControl(key.toLowerCase(), false)
                  }
                  onBlur={() =>
                    engine.current?.openingControl(key.toLowerCase(), false)
                  }
                >
                  {key}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {!ready && !overview && (
        <div className="loading-overlay">
          <div className="loading-brand">
            <Mountain size={40} />
            <h2>VANCOUVER</h2>
            <p>{error ? tr('loadFailed') : tr('loading')}</p>
            {error ? (
              <>
                <p>{tr(error)}</p>
                <button onClick={() => location.reload()}>
                  {tr('reload')}
                </button>
              </>
            ) : (
              <>
                <div className="loading-progress">
                  <div className="loading-progress-label">
                    <span>{tr('loadingProgress')}</span>
                    <strong>{loadProgress}%</strong>
                  </div>
                  <div
                    className="loading-line"
                    role="progressbar"
                    aria-label={tr('loadingProgress')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={loadProgress}
                  >
                    <div
                      className="loading-fill"
                      style={{ width: `${loadProgress}%` }}
                    />
                  </div>
                  <div className="loading-activity" aria-hidden="true" />
                </div>
                <p>{tr('loadingDetails')}</p>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
