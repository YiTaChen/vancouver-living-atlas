import * as THREE from 'three';
import { drivingYawDelta } from './driving-steering';
import {
  createVehicleDrift,
  resetVehicleDrift,
  stepVehicleDrift,
  vehicleDriftIntensity,
} from './vehicle-drift';
import { TrafficStop } from './traffic-stop';
import { ROADSTER_ACCELERATION, ROADSTER_TOP_SPEED } from './traffic-stop-state';
import { safeTouchAxis } from './touch-input';
import { walkBodyYaw, walkMotion } from './walk-motion';
import { bridgeSurface } from './bridges';
import { trimRoad } from './road-trim';
import {
  resolveSurfaceStep,
  sampleKnownSurface,
  type SurfaceConnection,
  type SurfaceHit,
} from './surface-reachability';
import type { TravelSurfaceIndex } from './travel-surfaces';
import {
  LIBRARY_WALK_ID,
  libraryLiftDestination,
  libraryLiftFloor,
  libraryOpenPlaza,
  libraryWalkFoot,
  libraryWallSlide,
  nearLibrary,
} from './library-navigation';
import type { CityEngine } from './engine';
import { project, rings, lines, inPolygon } from './geo';
import type { Feature } from './types';
import landmarkFootprints from './landmark-footprints.json';
import { StanleyParkObstacleIndex } from './stanley-park-obstacles';
import {
  canSwitchStreetMode,
  closestOnSegment,
  type RoadSegment,
  type PlacementPoint,
  type TravelMode,
} from './placement-geometry';
import { BoatController } from './boat-controller';
import { makeWalker } from './assets/walker';
import { makeCitizen, type CitizenCharacter } from './citizen';
import { GroundSurfaceIndex, walkableGroundMeshes } from './ground-surface';
import { DriverCameraMotion, DRIVER_LEFT_OFFSET, streetDriveChase } from './driver-camera';
import { streetShowcaseWeight } from './street-quality-profile';
import type { TravelBookmark } from './travel-return';
import { makeRoadster } from './assets/roadster';
import { installPilotContactShadow } from './assets/vehicle-surface';
import { VehicleCondition } from './vehicle-condition';
import { makeCockpit } from './assets/cockpits';
import {
  firstPerson,
  TRAVEL_DEFAULT_DISTANCE,
  zoomTravel,
  type InteriorView,
  type TravelView,
} from './travel-camera';
import { clampTravelPitch, travelLookDirection } from './travel-camera-collision';
function libraryFoot(walker: StreetNavigation, x: number, z: number) {
  const foot = walker.surfaceId === LIBRARY_WALK_ID ? walker.position.y : undefined;
  return libraryWalkFoot(x, z, foot);
}
export interface WalkSeatPose {
  id: string;
  floor: readonly [number, number, number];
  yaw: number;
  height: number;
  stand(): THREE.Vector3 | null;
}
export class StreetNavigation {
  walkSeat: WalkSeatPose | null = null;
  sitOnSeat(seat: WalkSeatPose) {
    if (this.mode !== 'walk' || this.walkSeat ||
      ![...seat.floor, seat.yaw, seat.height].every(Number.isFinite)) return false;
    this.blur();
    this.walkSeat = seat;
    this.position.set(...seat.floor);
    // Keep the approach camera direction; only the seated body faces the chair.
    this.speed = 0;
    this.walker.setSeated?.(true, seat.height);
    this.update(0);
    return true;
  }
  leaveWalkSeat() {
    const seat = this.walkSeat;
    if (!seat) return true;
    const exit = seat.stand();
    if (!exit || !exit.toArray().every(Number.isFinite)) return false;
    this.walkSeat = null;
    this.walker.setSeated?.(false);
    this.blur();
    this.position.copy(exit);
    this.update(0);
    return true;
  }
  mode: 'orbit' | TravelMode = 'orbit';
  keys = new Set<string>();
  touchX = 0;
  touchY = 0;
  touchBrake = false;
  touchDrift = false;
  driftInputEnabled = true;
  private driftKeyBlocked = false;
  readonly drift = createVehicleDrift();
  setDriftHeld(held: boolean) {
    this.touchDrift = held && this.driftInputEnabled && this.mode === 'drive';
  }
  setDriftInputEnabled(enabled: boolean) {
    this.driftInputEnabled = enabled;
    if (!enabled) this.clearDrift();
  }
  clearDrift() {
    this.driftKeyBlocked = true;
    this.touchDrift = false;
    this.keys.delete('x');
    resetVehicleDrift(this.drift);
  }
  get driftIntensity() {
    return this.mode === 'drive' && this.driftInputEnabled
      ? vehicleDriftIntensity(this.drift, this.speed, this.carModel)
      : 0;
  }
  driftVisibility = () => {
    if (typeof document === 'undefined' || !document.hidden) return;
    if (this.mode === 'walk') this.blur();
    else this.clearDrift();
  };
  setTouchAxes(x: number, y: number) {
    this.touchX = safeTouchAxis(x);
    this.touchY = safeTouchAxis(y);
  }
  position = new THREE.Vector3();
  yaw = 0;
  driveLookYaw = 0;
  driverMotion = new DriverCameraMotion();
  steeringPulse: { turn: number; remaining: number } | null = null;
  returnBlend: {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    fov: number;
    elapsed: number;
  } | null = null;
  pitch = 0.04;
  speed = 0;
  surface: 'ground' | 'bridge' | 'water' = 'ground';
  surfaceId: string | undefined;
  surfaceLayer: number | undefined;
  snapCamera = false;
  dragging = false;
  last = [0, 0];
  car = new THREE.Group();
  condition: VehicleCondition;
  carModel: 'classic' | 'roadster' = 'roadster';
  character: CitizenCharacter = 'male';
  classicCar = new THREE.Group();
  roadster = makeRoadster();
  wheelDistance = 0;
  roadsterCockpit = makeCockpit('drive', 'roadster');
  classicCockpit!: THREE.Group;
  get driverEyeHeight() {
    return this.carModel === 'roadster' ? 1.2 : 1.45;
  }
  boat: BoatController;
  trafficStop: TrafficStop;
  cameraDistances = { ...TRAVEL_DEFAULT_DISTANCE };
  renderedDistance = 0;
  interiors: Record<'drive' | 'boat', InteriorView> = {
    drive: 'interior',
    boat: 'interior',
  };
  walker: {
    group: THREE.Group;
    update(distance: number, moving: boolean, dt?: number, speed?: number): void;
    setCharacter(character: CitizenCharacter): void;
    setSeated?(seated: boolean, seatHeight?: number): void;
    dispose?(): void;
  };
  walkingDistance = 0;
  cockpits = { drive: makeCockpit('drive'), boat: makeCockpit('boat') };
  cameraSignature = '';
  cameraDOMSignature = '';
  groundSurface: GroundSurfaceIndex | null = null;
  touches = new Map<number, [number, number]>();
  blockedPointers = new Set<number>();
  pinchDistance = 0;
  wheelQuietUntil = 0;
  steering = 0;
  collisions = new Map<string, number[][][][]>();
  private readonly parkObstacles: StanleyParkObstacleIndex;
  constructor(public e: CityEngine) {
    this.parkObstacles = new StanleyParkObstacleIndex(
      e.data.stanleyParkObstacles ?? [],
    );
    this.walker = e.compatibleGraphics ? makeWalker() : makeCitizen();
    this.boat = new BoatController(e);
    this.trafficStop = new TrafficStop(this);
    this.walker.group.visible = false;
    this.walker.group.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = false;
    });
    // Cheap contact shadow follows the walker without refreshing city shadow maps.
    for (const [radius, opacity] of [
      [0.24, 0.14],
      [0.36, 0.08],
      [0.5, 0.035],
    ]) {
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 24),
        new THREE.MeshBasicMaterial({
          color: 0x15272c,
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.012 + radius * 0.01;
      shadow.scale.y = 0.7;
      this.walker.group.add(shadow);
    }
    this.cockpits.drive.visible = this.cockpits.boat.visible = false;
    e.scene.add(this.walker.group);
    if (!e.camera.parent) e.scene.add(e.camera);
    this.classicCockpit = this.cockpits.drive;
    this.roadsterCockpit.visible = false;
    e.camera.add(this.cockpits.drive, this.cockpits.boat, this.roadsterCockpit);
    // Keep instruments and the steering wheel above the bottom HUD.
    this.cockpits.boat.position.set(0, 0.2, -0.22);
    for (const f of [
      ...e.data.buildings.features,
      ...landmarkFootprints.features,
    ]) {
      if ((f.properties.minHeight || 0) > 4) continue;
      for (const r of rings(f)) {
        const p = r.map((q) => q.map(project)),
          xs = p[0].map((q) => q[0]),
          zs = p[0].map((q) => q[1]);
        for (
          let x = Math.floor(Math.min(...xs) / 80);
          x <= Math.floor(Math.max(...xs) / 80);
          x++
        )
          for (
            let z = Math.floor(Math.min(...zs) / 80);
            z <= Math.floor(Math.max(...zs) / 80);
            z++
          ) {
            const key = x + ',' + z;
            if (!this.collisions.has(key)) this.collisions.set(key, []);
            this.collisions.get(key)!.push(p);
          }
      }
    }
    const mesh = (
      g: THREE.BufferGeometry,
      c: number,
      x: number,
      y: number,
      z: number,
      metal = 0.2,
    ) => {
      const m = new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial({
          color: c,
          metalness: metal,
          roughness: 0.36,
        }),
      );
      m.position.set(x, y, z);
      this.car.add(m);
      return m;
    };
    mesh(new THREE.BoxGeometry(1.95, 0.55, 4.5), 0x9b3e31, 0, 0.7, 0);
    mesh(new THREE.BoxGeometry(1.8, 0.2, 4.7), 0x753329, 0, 0.45, 0);
    mesh(new THREE.BoxGeometry(1.65, 0.68, 2.4), 0x233d48, 0, 1.3, -0.15, 0.5);
    mesh(new THREE.BoxGeometry(1.72, 0.11, 2.4), 0xb44b3a, 0, 1.66, -0.15);
    mesh(new THREE.BoxGeometry(1.85, 0.14, 1.15), 0xad4335, 0, 1.04, 1.55);
    mesh(new THREE.BoxGeometry(1.3, 0.2, 0.06), 0x132f37, 0, 0.64, 2.3);
    mesh(new THREE.BoxGeometry(1.8, 0.12, 0.12), 0xc1c2b2, 0, 0.45, 2.35);
    for (const x of [-1.02, 1.02])
      for (const z of [-1.4, 1.35]) {
        const wheel = mesh(
          new THREE.CylinderGeometry(0.36, 0.36, 0.2, 16),
          0x1c2424,
          x,
          0.38,
          z,
        );
        wheel.rotation.z = Math.PI / 2;
        const rim = mesh(
          new THREE.CylinderGeometry(0.23, 0.23, 0.22, 8),
          0xaaa99b,
          x,
          0.38,
          z,
        );
        rim.rotation.z = Math.PI / 2;
      }
    for (const x of [-0.7, 0.7]) {
      mesh(new THREE.BoxGeometry(0.43, 0.17, 0.07), 0xffedbb, x, 0.84, 2.3);
      mesh(new THREE.BoxGeometry(0.48, 0.14, 0.07), 0xe6472d, x, 0.87, -2.3);
      mesh(
        new THREE.BoxGeometry(0.3, 0.12, 0.27),
        0x883c31,
        x * 1.6,
        1.22,
        0.75,
      );
    }
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 4.9),
      new THREE.MeshBasicMaterial({
        color: 0x15272c,
        transparent: true,
        opacity: 0.23,
        depthWrite: false,
      }),
    );
    installPilotContactShadow(shadow.material);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.05;
    this.car.add(shadow);
    // Both variants share one navigation transform and contact shadow.
    this.classicCar.add(
      ...this.car.children.filter((child) => child !== shadow),
    );
    this.classicCar.visible = false;
    this.roadster.group.visible = true;
    this.cockpits.drive = this.roadsterCockpit;
    this.car.add(this.classicCar, this.roadster.group);
    this.condition = new VehicleCondition(e,this.car,1550,.7);
    this.car.visible = false;
    e.scene.add(this.car);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.blur);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')
      document.addEventListener('visibilitychange', this.driftVisibility);
    const canvas = e.renderer.domElement;
    canvas.addEventListener('wheel', this.wheel, {
      passive: false,
      capture: true,
    });
    canvas.addEventListener('pointerdown', this.pointerDown, true);
    canvas.addEventListener('pointermove', this.pointerMove, true);
    window.addEventListener('pointerup', this.pointerUp, true);
    window.addEventListener('pointercancel', this.pointerUp, true);
  }
  setCarModel(model: 'classic' | 'roadster') {
    if (model !== 'classic' && model !== 'roadster') return;
    this.clearDrift();
    this.carModel = model;
    this.classicCar.visible = model === 'classic';
    this.roadster.group.visible = model === 'roadster';
    this.condition?.refresh();
    this.classicCockpit.visible = this.roadsterCockpit.visible = false;
    this.cockpits.drive =
      model === 'classic' ? this.classicCockpit : this.roadsterCockpit;
    this.updateCockpit(0, 0);
    this.notifyCamera();
  }
  setCharacter(character: CitizenCharacter) {
    if (character !== 'male' && character !== 'female') return;
    this.walker.setCharacter(character);
    this.character = character;
    this.walker.group.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = false;
    });
  }
  keyDown = (ev: KeyboardEvent) => {
    const k = this.movementKey(ev);
    if (
      this.mode === 'orbit' ||
      ev.defaultPrevented ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.altKey ||
      (ev.target instanceof Element &&
        ev.target.closest(
          'select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"], [role="option"], [role="dialog"]',
        )) ||
      ev.target instanceof HTMLInputElement ||
      ev.target instanceof HTMLTextAreaElement
    ) {
      if (k === 'x') {
        this.keys.delete('x');
        this.driftKeyBlocked = true;
      }
      return;
    }
    if (k === 'x') {
      if (ev.isComposing || this.mode !== 'drive' || !this.driftInputEnabled) {
        this.driftKeyBlocked = true;
        return;
      }
      if (ev.repeat && this.driftKeyBlocked) return;
      if (!ev.repeat) this.driftKeyBlocked = false;
    }
    if (ev.target instanceof Element) {
      // Space activates a focused button; arrow keys belong to value selectors.
      // WASD remains available after using an ordinary HUD control.
      if (
        k === ' ' &&
        ev.target.closest('button, a, [role="radio"], [role="slider"]')
      )
        return;
      if (
        k.startsWith('arrow') &&
        ev.target.closest('[role="radio"], [role="slider"]')
      )
        return;
    }
    if (
      [
        'w',
        'a',
        's',
        'd',
        'arrowup',
        'arrowdown',
        'arrowleft',
        'arrowright',
        'shift',
        ' ',
        'x',
      ].includes(k)
    ) {
      ev.preventDefault();
      this.keys.add(k);
    }
  };
  movementKey(ev: KeyboardEvent) {
    const codes: Record<string, string> = {
      KeyW: 'w',
      KeyA: 'a',
      KeyS: 's',
      KeyD: 'd',
      ArrowUp: 'arrowup',
      ArrowDown: 'arrowdown',
      ArrowLeft: 'arrowleft',
      ArrowRight: 'arrowright',
      ShiftLeft: 'shift',
      ShiftRight: 'shift',
      Space: ' ',
      KeyX: 'x',
    };
    return codes[ev.code] || ev.key.toLowerCase();
  }
  keyUp = (ev: KeyboardEvent) => {
    const key = this.movementKey(ev);
    this.keys.delete(key);
    if (key === 'x') this.driftKeyBlocked = false;
  };
  blur = () => {
    this.clearDrift();
    this.keys.clear();
    this.setTouchAxes(0, 0);
    this.touchBrake = false;
    this.dragging = false;
    this.touches.clear();
    this.pinchDistance = 0;
    this.speed = 0;
    this.steeringPulse = null;
    if (this.boat) {
      this.boat.pulse = null;
      this.boat.state.throttle = 0;
    }
  };
  get cameraDistance() {
    return this.mode === 'orbit' ? 0 : this.cameraDistances[this.mode];
  }
  get cameraView(): TravelView {
    return {
      mode: this.mode,
      perspective:
        this.mode !== 'orbit' && firstPerson(this.mode, this.renderedDistance)
          ? 'first'
          : 'third',
      interior:
        this.mode === 'drive' || this.mode === 'boat'
          ? this.interiors[this.mode]
          : 'clear',
    };
  }
  notifyCamera() {
    const view = this.cameraView,
      signature = JSON.stringify(view);
    const distance = this.cameraDistance.toFixed(2);
    const domSignature = signature + distance;
    if (domSignature !== this.cameraDOMSignature) {
      const canvas = this.e.renderer.domElement;
      canvas.setAttribute?.('data-travel-mode', this.mode);
      canvas.setAttribute?.('data-camera-view', view.perspective);
      canvas.setAttribute?.('data-camera-distance', distance);
      this.cameraDOMSignature = domSignature;
    }
    if (signature === this.cameraSignature) return;
    this.cameraSignature = signature;
    this.e.onTravelView?.(view);
  }
  setInterior(view: InteriorView) {
    this.trafficStop?.cancel();
    if (this.mode !== 'drive' && this.mode !== 'boat') return;
    this.interiors[this.mode] = view;
    this.updateCockpit(0, 0);
    this.notifyCamera();
  }
  zoom(factor: number) {
    this.trafficStop?.cancel();
    if (this.mode === 'orbit') return;
    const next = zoomTravel(this.cameraDistance, factor);
    if (next.exit) {
      this.wheelQuietUntil = performance.now() + 450;
      this.touches.forEach((_, id) => this.blockedPointers.add(id));
      this.e.leaveTravelAtLocation(true);
      return;
    }
    this.cameraDistances[this.mode] = next.distance;
    this.notifyCamera();
  }
  wheel = (ev: WheelEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (this.mode === 'orbit') {
      if (performance.now() >= this.wheelQuietUntil) return;
      // Consume the remainder of the same gesture after switching to Orbit.
      this.wheelQuietUntil = performance.now() + 180;
    } else {
      const pixels =
        ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 600 : 1);
      this.zoom(Math.exp(THREE.MathUtils.clamp(pixels * 0.003, -0.7, 0.7)));
    }
    ev.preventDefault();
    ev.stopImmediatePropagation();
  };
  pointerDown = (ev: PointerEvent) => {
    if (this.mode === 'orbit') return;
    if (this.walkMouseLocked) return;
    this.e.renderer.domElement.focus({ preventScroll: true });
    this.e.renderer.domElement.setPointerCapture?.(ev.pointerId);
    if (ev.pointerType === 'touch') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (this.touches.size > 1) {
        const [a, b] = [...this.touches.values()];
        this.pinchDistance = Math.hypot(a[0] - b[0], a[1] - b[1]);
        this.dragging = false;
        return;
      }
    }
    this.dragging = true;
    this.last = [ev.clientX, ev.clientY];
  };
  get walkMouseLocked() {
    return this.mode === 'walk' && typeof document !== 'undefined' &&
      document.pointerLockElement === this.e.renderer.domElement;
  }
  lookWalk(dx: number, dy: number) {
    if (this.mode !== 'walk' || !Number.isFinite(dx + dy)) return;
    this.yaw -= dx * 0.004;
    this.pitch = clampTravelPitch(this.pitch + dy * 0.003);
  }
  pointerMove = (ev: PointerEvent) => {
    if (this.blockedPointers.has(ev.pointerId)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (this.mode === 'orbit') return;
    if (this.touches.has(ev.pointerId)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (this.touches.size > 1) {
        const [a, b] = [...this.touches.values()];
        const distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (this.pinchDistance > 4 && distance > 4)
          this.zoom(this.pinchDistance / distance);
        this.pinchDistance = distance;
        return;
      }
    }
    if (!this.dragging || this.walkMouseLocked) return;
    this.trafficStop?.cancel();
    if (this.mode === 'boat')
      this.boat.lookYaw -= (ev.clientX - this.last[0]) * 0.004;
    else if (this.mode === 'drive')
      this.driveLookYaw = THREE.MathUtils.clamp(
        this.driveLookYaw - (ev.clientX - this.last[0]) * 0.004,
        -1.2,
        1.2,
      );
    else this.lookWalk(ev.clientX - this.last[0], ev.clientY - this.last[1]);
    if (this.mode !== 'walk')
      this.pitch = THREE.MathUtils.clamp(this.pitch + (ev.clientY - this.last[1]) * 0.003, -0.7, 0.7);
    this.last = [ev.clientX, ev.clientY];
  };
  pointerUp = (ev: PointerEvent) => {
    // UI-owned fingers (stick/brake) do not end an independent look or pinch.
    if (
      ev.pointerType === 'touch' &&
      !this.touches.has(ev.pointerId) &&
      !this.blockedPointers.has(ev.pointerId)
    )
      return;
    if (this.blockedPointers.delete(ev.pointerId))
      ev.stopImmediatePropagation();
    this.touches.delete(ev.pointerId);
    this.pinchDistance = 0;
    const remaining = [...this.touches.values()][0];
    this.dragging = this.mode !== 'orbit' && this.touches.size === 1;
    if (this.dragging && remaining) this.last = [...remaining];
  };
  blocked(x: number, z: number) {
    const library = libraryFoot(this, x, z);
    if (library !== undefined) return this.mode !== 'walk' || library === null;
    if (this.surfaceId === LIBRARY_WALK_ID && !libraryOpenPlaza(this.position.x, this.position.z))
      return true;
    if (this.e.busVisit?.blocksGround(x, z)) return true;
    const index = this.e.data.travelSurfaces as TravelSurfaceIndex | undefined;
    if (
      index &&
      (index.surfaceIds.has(this.surfaceId || '') || index.lookup(x, z).length)
    )
      return this.protectedStep(x, z) === undefined;
    if (this.reachableDeck(x, z) !== undefined) return false;
    if (
      this.surface === 'bridge' &&
      Math.abs(this.e.elevation(x, z) + 1.25 - this.position.y) > 4
    )
      return true;
    return !this.clearGround(x, z);
  }
  reachableDeck(x: number, z: number) {
    const deck = bridgeSurface(this.e, x, z, this.position.y, {
      excludeProtected: true,
    });
    if (deck === undefined) return undefined;
    if (
      this.surface === 'bridge' ||
      Math.abs(deck - this.e.elevation(x, z) - 1.25) < 0.8
    )
      return deck;
    return undefined;
  }
  /** Protected upper floors cannot fall back to the highest nearby mesh. */
  protectedStep(x: number, z: number): SurfaceHit | undefined {
    if (this.mode !== 'walk' && this.mode !== 'drive') return undefined;
    const index = this.e.data.travelSurfaces as TravelSurfaceIndex;
    const lookup = (xx: number, zz: number): SurfaceHit[] => {
      const hits = index.lookup(xx, zz);
      if (this.clearGround(xx, zz))
        hits.push({
          surfaceId: 'ground',
          layer: 0,
          y:
            this.mode === 'walk'
              ? this.groundHeight(xx, zz)
              : this.roadHeight(xx, zz) - 0.2,
          allowedModes: ['walk', 'drive'],
          legacySurface: 'ground',
        });
      return hits;
    };
    const identity = index.surfaceIds.has(this.surfaceId || '')
      ? { surfaceId: this.surfaceId!, layer: this.surfaceLayer ?? 1 }
      : { surfaceId: 'ground', layer: 0 };
    const currentY =
      identity.surfaceId === 'ground'
        ? this.mode === 'walk'
          ? this.groundHeight(this.position.x, this.position.z)
          : this.roadHeight(this.position.x, this.position.z) - 0.2
        : this.position.y;
    const connections = (
      (this.e.data.causewayConnections as
        | readonly SurfaceConnection[]
        | undefined) || []
    ).filter((c) => {
      // A pedestrian entrance can cross an ordinary paved road in plan view.
      // Its gate cannot select that floor for a car which is still completely
      // supported by the original road. All other gates retain their priority.
      if (
        this.mode !== 'drive' ||
        identity.surfaceId !== 'ground' ||
        c.allowedModes.includes('drive') ||
        !c.allowedModes.includes('walk') ||
        c.geometry.kind !== 'gate'
      )
        return true;
      const forward = c.from.surfaceId === 'ground' && c.from.layer === 0;
      const reverse =
        !forward &&
        c.to.surfaceId === 'ground' &&
        c.to.layer === 0 &&
        c.twoWay !== false;
      if (!forward && !reverse) return true;
      const target = forward ? c.to : c.from;
      if (target.surfaceId === 'ground') return true;
      const g = c.geometry,
        dx = g.b[0] - g.a[0],
        dz = g.b[1] - g.a[1],
        length = Math.hypot(dx, dz);
      if (![...g.a, ...g.b, g.fromSide].every(Number.isFinite) || length < 1e-8)
        return true;
      const sign = g.fromSide * (reverse ? -1 : 1);
      const d0 =
        ((dx * (this.position.z - g.a[1]) - dz * (this.position.x - g.a[0])) /
          length) *
        sign;
      const d1 = ((dx * (z - g.a[1]) - dz * (x - g.a[0])) / length) * sign;
      if (d0 < -1e-8 || d1 > 1e-8 || d0 - d1 <= 1e-8) return true;
      const t = THREE.MathUtils.clamp(d0 / (d0 - d1), 0, 1);
      const xx = this.position.x + (x - this.position.x) * t,
        zz = this.position.z + (z - this.position.z) * t;
      const u = ((xx - g.a[0]) * dx + (zz - g.a[1]) * dz) / (length * length);
      if (u < -1e-8 || u > 1 + 1e-8) return true;
      return !this.pavedDriveContinuation(x, z, currentY, t);
    });
    const result = resolveSurfaceStep({
      current: {
        ...identity,
        x: this.position.x,
        z: this.position.z,
        y: currentY,
      },
      to: [x, z],
      mode: this.mode,
      lookup,
      connections,
    });
    return result.ok ? result.hit : undefined;
  }
  /** Only a crossed walk-only ground gate asks for this bounded road proof.
   * It grants no new floor identity, ground permission or collision exception. */
  private pavedDriveContinuation(
    x: number,
    z: number,
    currentY: number,
    gateT: number,
  ) {
    const road = this.e.data.roadSurface;
    if (
      !road ||
      typeof road.coversSegment !== 'function' ||
      this.e.interiors?.height(this.position.x, this.position.z) !==
        undefined ||
      this.e.interiors?.height(x, z) !== undefined
    )
      return false;
    const first = road.sample(this.position.x, this.position.z, currentY);
    const last = road.sample(x, z, this.e.elevation(x, z) + 1.05);
    if (
      first === undefined ||
      last === undefined ||
      Math.abs(first - (this.position.y - 0.2)) > 0.08 ||
      Math.abs(first - currentY) > 0.08
    )
      return false;
    const distance = Math.hypot(x - this.position.x, z - this.position.z);
    // moveGround already splits ordinary motion into <=1.5m permission legs.
    // Distant placement/inspection queries must not create unbounded work or
    // receive this local gate exception.
    if (!Number.isFinite(distance) || distance > 1.500001) return false;
    const fromYaw = this.car.rotation.y;
    const angle = Math.atan2(
      Math.sin(this.yaw - fromYaw),
      Math.cos(this.yaw - fromYaw),
    );
    if (!Number.isFinite(angle)) return false;
    const steps = Math.max(
      1,
      Math.ceil(distance / 0.3),
      Math.ceil(Math.abs(angle) / 0.1),
    );
    const fractions = [
      ...new Set([
        gateT,
        ...Array.from({ length: steps + 1 }, (_, i) => i / steps),
      ]),
    ].sort((a, b) => a - b);
    let previous: { x: number; z: number; y: number }[] | undefined;
    for (const t of fractions) {
      const cx = this.position.x + (x - this.position.x) * t,
        cz = this.position.z + (z - this.position.z) * t;
      const height = road.sample(cx, cz, first + (last - first) * t);
      if (
        height === undefined ||
        Math.abs(height - first - (last - first) * t) > 0.2
      )
        return false;
      const yaw = fromYaw + angle * t,
        sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      const probes: { x: number; z: number; y: number }[] = [];
      // Fifteen support tracks across the 4.8m x 2m car, rather than a claim
      // about every point in its continuous footprint or arbitrary potholes.
      for (const longitudinal of [-2.4, -1.2, 0, 1.2, 2.4])
        for (const lateral of [-1, 0, 1]) {
          const px = cx + sin * longitudinal + cos * lateral,
            pz = cz + cos * longitudinal - sin * lateral;
          // These are already offset body probes. Expanding each by the full
          // vehicle radius again would turn a clear roadside object into a wall.
          if (!this.clearGround(px, pz, 'drive', false, true)) return false;
          const surfaceY = road.sample(px, pz, height);
          if (surfaceY === undefined || Math.abs(surfaceY - height) > 1)
            return false;
          probes.push({ x: px, z: pz, y: surfaceY });
        }
      if (previous)
        for (let i = 0; i < probes.length; i++) {
          const a = previous[i],
            b = probes[i];
          if (
            !road.coversSegment(
              [a.x, a.z],
              [b.x, b.z],
              (a.y + b.y) / 2,
              Math.min(4, Math.abs(a.y - b.y) / 2 + 0.2),
            )
          )
            return false;
        }
      previous = probes;
    }
    return true;
  }
  clearGround(x: number, z: number, mode: string = this.mode, pendingFurniture = false, pointProbe = false) {
    const library = libraryFoot(this, x, z);
    if (library !== undefined) return mode === 'walk' && library !== null;
    if (this.parkObstacles?.blocked(
      x, z, () => this.groundHeight(x, z), mode === 'drive' ? 1.5 : 1.7,
    )) return false;
    const interior = this.e.interiors?.clear(x,z,mode);
    if(interior !== undefined) return interior;
    if (this.e.streetFurniture?.blocked(x, z, pointProbe ? 0 : mode === 'drive' ? 1.1 : 0.35, pendingFurniture))
      return false;
    if (!this.e.onLand(x, z)) return false;
    if (this.e.data.waterPolys?.some((p: number[][][]) => inPolygon([x, z], p)))
      return false;
    return !(
      this.collisions
        .get(Math.floor(x / 80) + ',' + Math.floor(z / 80))
        ?.some((p) => inPolygon([x, z], p)) || false
    );
  }
  startAt(mode: TravelMode, point: PlacementPoint) {
    if (!this.leaveWalkSeat()) return false;
    this.trafficStop?.cancel();
    this.e.travelReturn?.invalidate(true);
    this.returnBlend = null;
    this.driverMotion.reset();
    this.steering = 0;
    this.steeringPulse = null;
    this.driveLookYaw = 0;
    if (mode === 'boat' && !this.boat.start(point)) return false;
    if (mode !== 'boat') this.boat.stop();
    this.blur();
    this.mode = mode;
    this.car.visible = mode === 'drive';
    this.e.controls.enabled = false;
    this.e.transition = null;
    this.position.set(point.x, point.y, point.z);
    this.surface = point.surface;
    this.surfaceId = point.surfaceId;
    this.surfaceLayer = point.layer;
    this.yaw = point.yaw;
    this.pitch = 0.04;
    this.snapCamera = true;
    this.update(0);
    this.e.renderer.domElement.focus({ preventScroll: true });
    return true;
  }
  rehomeStreetSurface(mode: 'walk' | 'drive') {
    const index = this.e.data.travelSurfaces as TravelSurfaceIndex | undefined;
    if (
      index?.surfaceIds.has(this.surfaceId || '') &&
      (mode === 'walk' || mode === 'drive') &&
      !sampleKnownSurface(
        index.lookup(this.position.x, this.position.z),
        { surfaceId: this.surfaceId!, layer: this.surfaceLayer ?? 1 },
        mode,
      )
    ) {
      // Bridge footways and roadway are separate. A deliberate mode switch
      // uses the adjacent same-height corridor, keeping the local camera.
      let selected:
        | {
            s: RoadSegment;
            p: NonNullable<ReturnType<typeof closestOnSegment>>;
            hit: SurfaceHit;
          }
        | undefined;
      for (const s of this.e.data.bridgeSurfaces as RoadSegment[]) {
        if (!s.protectedSurface || !s.allowedModes?.includes(mode)) continue;
        const p = closestOnSegment(this.position.x, this.position.z, s);
        if (
          !p ||
          p.distance > 35 ||
          (selected && p.distance >= selected.p.distance)
        )
          continue;
        const hit = sampleKnownSurface(
          index.lookup(p.x, p.z),
          { surfaceId: s.surfaceId!, layer: s.layer! },
          mode,
        );
        if (!hit || Math.abs(hit.y - this.position.y) > 0.35) continue;
        selected = { s, p, hit };
      }
      if (selected) {
        this.position.set(selected.p.x, selected.hit.y, selected.p.z);
        this.surfaceId = selected.hit.surfaceId;
        this.surfaceLayer = selected.hit.layer;
      } else return false;
    }
    return true;
  }
  switchStreetMode(mode: 'orbit' | TravelMode) {
    if (!this.leaveWalkSeat()) return false;
    if(mode!==this.mode) this.trafficStop?.cancel();
    if (mode === 'drive' && this.surfaceId === LIBRARY_WALK_ID) return false;
    if(mode === 'drive' && this.e.interiors?.clear(this.position.x,this.position.z,'drive') === false) return false;
    if (!canSwitchStreetMode(this.mode, mode)) return false;
    if (mode !== this.mode) {
      if (
        (mode === 'walk' || mode === 'drive') &&
        !this.rehomeStreetSurface(mode)
      )
        return false;
      this.blur();
      this.mode = mode;
      this.driveLookYaw = 0;
      this.driverMotion.reset();
      this.steering = 0;
      this.steeringPulse = null;
      this.car.visible = mode === 'drive';
      this.e.controls.enabled = false;
      this.e.transition = null;
      // Retain exact position, ground/bridge layer and look direction.
      this.snapCamera = true;
      this.update(0);
    }
    return true;
  }
  setMode(mode: 'orbit' | TravelMode, streetName?: string) {
    if (!this.leaveWalkSeat()) return;
    this.trafficStop?.cancel();
    if (mode === this.mode && !streetName) return;
    this.clearDrift();
    this.e.travelReturn?.invalidate(true);
    this.returnBlend = null;
    this.driverMotion.reset();
    this.steering = 0;
    this.steeringPulse = null;
    this.driveLookYaw = 0;
    if (!streetName && this.switchStreetMode(mode)) return;
    if (mode === 'boat') {
      this.startWater(streetName || 'coal-harbour');
      return;
    }
    this.boat.stop();
    this.keys.clear();
    this.speed = 0;
    this.mode = mode;
    this.car.visible = mode === 'drive';
    this.e.controls.enabled = mode === 'orbit';
    if (mode === 'orbit') {
      this.blur();
      this.walker.group.visible = false;
      this.cockpits.drive.visible = this.cockpits.boat.visible = false;
      this.e.camera.fov = 42;
      this.e.camera.up.set(0, 1, 0);
      this.e.camera.near = 2;
      this.notifyCamera();
      this.e.camera.updateProjectionMatrix();
      return;
    }
    this.e.transition = null;
    const anchors: Record<string, number[]> = {
      'WATER ST': [-123.1084, 49.28428],
      'ROBSON ST': [-123.1258, 49.2831],
      'BEACH AV': [-123.1422, 49.2841],
    };
    const anchor =
      streetName && anchors[streetName] ? project(anchors[streetName]) : null;
    const target = anchor
      ? new THREE.Vector3(anchor[0], 0, anchor[1])
      : this.e.controls.target;
    let best = Infinity,
      chosen: number[][] | null = null;
    const candidateRoads = this.e.data.roads.features.filter(
      (f: Feature) =>
        !/bikeway|lane|bridge|causeway|private/i.test(
          (f.properties.class || '') + ' ' + (f.properties.name || ''),
        ),
    );
    for (const f of candidateRoads) {
      if (
        streetName &&
        !String(f.properties.name)
          .toUpperCase()
          .includes(streetName.toUpperCase())
      )
        continue;
      for (const [part, line] of lines(f).entries()) {
        const sourceIndex = this.e.data.roads.features.indexOf(f);
        for (const p of trimRoad(
          line.map(project),
          this.e.data.causeway?.cuts.get(`${sourceIndex}:${part}`) || [],
        )) {
          for (let i = 0; i < p.length - 1; i++) {
            const a = p[i],
              b = p[i + 1],
              length = Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (length < 35) continue;
            const x = (a[0] + b[0]) / 2,
              z = (a[1] + b[1]) / 2,
              dist = Math.hypot(x - target.x, z - target.z);
            if (dist < best && this.clearGround(x, z)) {
              best = dist;
              chosen = [[...a], [...b]];
            }
          }
        }
      }
    }
    if (!chosen) {
      this.mode = 'orbit';
      this.car.visible = false;
      this.e.controls.enabled = true;
      return;
    }
    const [a, b] = chosen;
    this.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
    this.surface = 'ground';
    this.surfaceId = undefined;
    this.surfaceLayer = undefined;
    this.position.y = this.roadHeight(this.position.x, this.position.z);
    this.yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    this.pitch = 0.04;
    this.snapCamera = true;
    this.update(0.016);
    this.e.renderer.domElement.focus();
  }
  startWater(id: string) {
    const start = this.e.waterWorld.start(id);
    if (!start) return false;
    return this.startAt('boat', {
      x: start.x,
      z: start.z,
      y: start.surface.level,
      yaw: 0,
      surface: 'water',
      waterId: start.surface.id,
      name: start.surface.name,
      snappedDistance: 0,
    });
  }
  hold(direction: string, active: boolean) {
    // Keep screen controls independent of physical keys held at the same time.
    if (this.mode === 'walk') {
      const button = 'walk:' + direction;
      if (active) this.keys.add(button);
      else this.keys.delete(button);
      return;
    }
    const key: Record<string, string> = {
      forward: 'w',
      backward: 's',
      left: 'a',
      right: 'd',
      neutral: ' ',
    };
    if (!key[direction]) return;
    if (active) {
      this.keys.add(key[direction]);
      this.boat.pulse = null;
    } else this.keys.delete(key[direction]);
  }
  startBridge(kind: string) {
    if (!this.leaveWalkSeat()) return;
    const s = this.e.data.bridges?.mainSpines.find((s: any) => s.kind === kind);
    if (!s || this.mode === 'orbit' || this.mode === 'boat') return;
    this.clearDrift();
    const a = project(s.start),
      b = project(s.end);
    this.keys.clear();
    this.speed = 0;
    this.position.set(
      a[0] + (b[0] - a[0]) * 0.04,
      s.estimatedDeckM + 1.95,
      a[1] + (b[1] - a[1]) * 0.04,
    );
    this.surface = 'bridge';
    this.surfaceId = kind === 'lions' ? 'lions:road' : undefined;
    this.surfaceLayer = kind === 'lions' ? 1 : undefined;
    if (kind === 'lions') this.rehomeStreetSurface(this.mode);
    this.yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    this.pitch = 0;
    this.snapCamera = true;
    this.update(0.016);
    this.e.renderer.domElement.focus();
  }
  step(direction: string) {
    if (this.walkSeat) return;
    if(this.trafficStop?.active) return;
    if (this.mode === 'orbit') return;
    this.e.renderer.domElement.focus({ preventScroll: true });
    if (this.mode === 'boat') {
      this.boat.pulse = { key: direction, remaining: 0.7 };
      return;
    }
    if (direction === 'left' || direction === 'right') {
      const turn = direction === 'left' ? 1 : -1;
      this.yaw += turn * 0.15;
      this.steeringPulse = { turn, remaining: 0.22 };
    } else {
      const s = (direction === 'backward' ? -1 : 1) * (this.mode === 'walk' ? 0.5 : 8);
      this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s);
    }
    this.update(0.016);
  }
  move(dx: number, dz: number) {
    if (this.walkSeat) return;
    if(this.mode==='drive' && this.e.vehicleImpacts) return this.moveDrive(dx,dz);
    this.moveGround(dx,dz);
  }
  /** Continuous full-body prop/rail CCD, then the original surface permissions
   * for every accepted leg. A broken pole never grants passage through water,
   * a protected deck edge, a building or a second unbroken obstacle. */
  private moveDrive(dx:number,dz:number) {
    const total=Math.hypot(dx,dz), speed=Math.abs(this.speed);
    if(total<1e-9||speed<1e-9)return;
    const driftedMove = (this.drift?.slipAngle ?? 0) !== 0;
    let remaining=total/speed, delta=new THREE.Vector3(dx,0,dz);
    const shape={halfExtents:[1,.65,2.4] as const,clearance:.02};
    const quaternion=(yaw=this.yaw)=>new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw).toArray();
    let sweptYaw=this.car.rotation.y;
    const attempted=new Set<string>();
    for(let i=0;i<4 && remaining>1e-5;i++) {
      const from={position:[this.position.x,this.position.y+.7,this.position.z] as const,quaternion:quaternion(sweptYaw)};
      const to={position:[from.position[0]+delta.x,from.position[1],from.position[2]+delta.z] as const,quaternion:quaternion()};
      const hit=this.e.vehicleImpacts!.sweep({from,to,shape});
      if(!hit){
        const before=this.position.clone(), identity={surface:this.surface,surfaceId:this.surfaceId,layer:this.surfaceLayer};
        const targetYaw=this.yaw, angle=Math.atan2(Math.sin(targetYaw-sweptYaw),Math.cos(targetYaw-sweptYaw));
        this.moveGround(delta.x,delta.z,driftedMove);
        const fraction=Math.min(1,Math.hypot(this.position.x-before.x,this.position.z-before.z)/delta.length());
        this.yaw=sweptYaw+angle*fraction;
        const accepted={position:[this.position.x,this.position.y+.7,this.position.z] as const,quaternion:quaternion()};
        if(this.e.vehicleImpacts!.sweep({from,to:accepted,shape})) {
          this.position.copy(before);this.yaw=sweptYaw;this.speed=0;if(this.drift)resetVehicleDrift(this.drift);
          this.surface=identity.surface;this.surfaceId=identity.surfaceId;this.surfaceLayer=identity.layer;
        }
        return;
      }
      if(/invalid.*query|invalid-tesla-world/.test(hit.surfaceId)){this.speed=0;if(this.drift)resetVehicleDrift(this.drift);return;}
      const id=this.e.vehicleImpacts!.obstacle(hit.surfaceId).id;
      if(attempted.has(id)){this.speed=0;if(this.drift)resetVehicleDrift(this.drift);return;}attempted.add(id);
      const length=delta.length(), fraction=Math.max(0,hit.fraction-(length? .002/length:0));
      const requestedYaw=this.yaw;
      const angle=Math.atan2(Math.sin(requestedYaw-sweptYaw),Math.cos(requestedYaw-sweptYaw));
      const before=this.position.clone();
      const identity={surface:this.surface,surfaceId:this.surfaceId,layer:this.surfaceLayer};
      this.moveGround(delta.x*fraction,delta.z*fraction,driftedMove);
      const travelled=Math.hypot(this.position.x-before.x,this.position.z-before.z);
      this.yaw=sweptYaw+angle*Math.min(fraction,length?travelled/length:0);
      const accepted={position:[this.position.x,this.position.y+.7,this.position.z] as const,quaternion:quaternion()};
      if(this.e.vehicleImpacts!.sweep({from,to:accepted,shape})) {
        this.position.copy(before);this.yaw=sweptYaw;this.speed=0;if(this.drift)resetVehicleDrift(this.drift);
        this.surface=identity.surface;this.surfaceId=identity.surfaceId;this.surfaceLayer=identity.layer;return;
      }
      if(travelled+.004<length*fraction)return;
      const pose={position:[from.position[0]+delta.x*hit.fraction,from.position[1],from.position[2]+delta.z*hit.fraction] as const,quaternion:quaternion(sweptYaw+angle*hit.fraction)};
      const velocity = driftedMove
        ? [delta.x / length * Math.abs(this.speed), 0, delta.z / length * Math.abs(this.speed)] as const
        : [Math.sin(requestedYaw)*this.speed,0,Math.cos(requestedYaw)*this.speed] as const;
      const response=this.condition.impact({hit,pose,velocity,shape});
      if(this.drift)resetVehicleDrift(this.drift);
      const out=new THREE.Vector3(...response.velocity);
      const sign=out.dot(new THREE.Vector3(Math.sin(this.yaw),0,Math.cos(this.yaw)))<0?-1:1;
      this.speed=out.length()*sign;
      remaining*=1-hit.fraction;
      if(out.length()<.04){this.speed=0;return;}
      const newYaw=Math.atan2(out.x*sign,out.z*sign);
      const rotated={position:[this.position.x,this.position.y+.7,this.position.z] as const,
        quaternion:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),newYaw).toArray()};
      const current={position:rotated.position,quaternion:quaternion()};
      if(!this.e.vehicleImpacts!.sweep({from:current,to:rotated,shape}))this.yaw=newYaw;
      else if(!response.passThrough){this.speed=0;return;}
      sweptYaw=this.yaw;
      delta=out.multiplyScalar(remaining);
    }
  }
  private moveGround(dx:number,dz:number,driftedMove=false) {
    if (this.mode === 'boat') return;
    if (Math.hypot(dx, dz) < 1e-9) return;
    const nearPublicFloor = nearLibrary(this.position.x, this.position.z) ||
      nearLibrary(this.position.x + dx, this.position.z + dz) ||
      this.e.interiors?.height(this.position.x, this.position.z) !== undefined ||
      this.e.interiors?.height(this.position.x + dx, this.position.z + dz) !== undefined;
    // A full-speed step can otherwise jump straight across a thin physical rail.
    const nearParkBarrier = this.parkObstacles?.near(this.position.x, this.position.z) ||
      this.parkObstacles?.near(this.position.x + dx, this.position.z + dz);
    const maxStep = nearParkBarrier ? 0.15 : nearPublicFloor || this.mode === 'walk' ? 0.3 : 1.5;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / maxStep));
    for (let i = 0; i < steps; i++) {
      const x = this.position.x + dx / steps,
        z = this.position.z + dz / steps;
      const library = libraryFoot(this, x, z);
      if (library !== undefined) {
        if (this.mode !== 'walk' || library === null) {
          if (this.mode === 'walk' && this.surfaceId === LIBRARY_WALK_ID) {
            const p = this.position;
            const slide = libraryWallSlide(p.x, p.y, p.z, x - p.x, z - p.z);
            if (slide) {
              p.set(slide.x, slide.y, slide.z);
              continue;
            }
          }
          this.speed = 0;
          break;
        }
        this.position.set(x, library, z);
        this.surface = 'ground';
        this.surfaceId = LIBRARY_WALK_ID;
        this.surfaceLayer = undefined;
        continue;
      }
      const index = this.e.data.travelSurfaces as
        | TravelSurfaceIndex
        | undefined;
      if (
        index &&
        (index.surfaceIds.has(this.surfaceId || '') ||
          index.lookup(x, z).length)
      ) {
        const hit = this.protectedStep(x, z);
        if (!hit) {
          this.impactBuilding(x,z,driftedMove ? [dx,dz] : undefined);
          this.speed = 0;
          break;
        }
        this.position.set(x, hit.y + (hit.surfaceId === 'ground' ? 0.2 : 0), z);
        this.surface = hit.surfaceId === 'ground' ? 'ground' : 'bridge';
        this.surfaceId = hit.surfaceId;
        this.surfaceLayer = hit.layer;
        continue;
      }
      if (!this.blocked(x, z)) {
        const deck = this.reachableDeck(x, z);
        this.position.x = x;
        this.position.z = z;
        this.position.y = deck ?? this.roadHeight(x, z);
        this.surface = deck === undefined ? 'ground' : 'bridge';
        this.surfaceId = undefined;
        this.surfaceLayer = undefined;
      } else if (
        this.mode === 'walk' && this.surface === 'ground' &&
        (!this.surfaceId || this.surfaceId === 'ground') &&
        !nearPublicFloor && !nearParkBarrier && this.slideAlongFacade(x, z, index)
      ) {
        continue;
      } else {
        this.impactBuilding(x,z,driftedMove ? [dx,dz] : undefined);
        this.speed = 0;
        break;
      }
    }
  }
  // Project a blocked pedestrian step onto the first wall it actually crosses.
  // Vancouver's diagonal streets make independent X/Z retries particularly jerky.
  private slideAlongFacade(x: number, z: number, index?: TravelSurfaceIndex) {
    const buildings = this.collisions.get(Math.floor(x / 80) + ',' + Math.floor(z / 80));
    if (!buildings) return false;
    const from = this.position;
    const dx = x - from.x, dz = z - from.z;
    let first = Infinity, slideX = 0, slideZ = 0;
    for (const polygon of buildings) {
      if (!inPolygon([x, z], polygon)) continue;
      for (const ring of polygon) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          const vx = b[0] - a[0], vz = b[1] - a[1];
          const cross = dx * vz - dz * vx;
          if (Math.abs(cross) < 1e-10) continue;
          const ax = a[0] - from.x, az = a[1] - from.z;
          const t = (ax * vz - az * vx) / cross;
          const u = (ax * dz - az * dx) / cross;
          if (t < 0 || t > 1 || t >= first || u < 0 || u > 1) continue;
          first = t;
          const along = (dx * vx + dz * vz) / (vx * vx + vz * vz);
          slideX = vx * along;
          slideZ = vz * along;
        }
      }
    }
    if (Math.hypot(slideX, slideZ) < 1e-6) return false;
    const sx = from.x + slideX, sz = from.z + slideZ;
    // Stay on ordinary ground. Doors, decks and protected paths keep their
    // own collision rules, and a second wall at a corner still stops the step.
    if (
      libraryFoot(this, sx, sz) !== undefined ||
      this.e.interiors?.height(sx, sz) !== undefined ||
      index?.lookup(sx, sz).length ||
      this.reachableDeck(sx, sz) !== undefined || this.blocked(sx, sz)
    ) return false;
    from.set(sx, this.roadHeight(sx, sz), sz);
    return true;
  }
  private impactBuilding(x:number,z:number,travel?:readonly [number,number]) {
    if(this.mode!=='drive'||!this.condition||Math.abs(this.speed)<.3)return;
    const polygon=this.collisions?.get(Math.floor(x/80)+','+Math.floor(z/80))?.find(p=>inPolygon([x,z],p));
    if(!polygon)return;
    let best=Infinity,point=[x,z],normal=[-Math.sin(this.yaw),-Math.cos(this.yaw)];
    for(const ring of polygon)for(let i=0;i<ring.length;i++) {
      const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;
      if(d<1e-9)continue;
      const t=THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/d,0,1),xx=a[0]+dx*t,zz=a[1]+dz*t;
      const gap=(x-xx)**2+(z-zz)**2;if(gap>=best)continue;
      best=gap;point=[xx,zz];normal=[dz/Math.sqrt(d),-dx/Math.sqrt(d)];
      if(inPolygon([xx+normal[0]*.03,zz+normal[1]*.03],polygon))normal=normal.map(n=>-n);
    }
    this.condition.impact({hit:{surfaceId:`drive-building:${polygon[0][0].join(',')}`,kind:'wall',
      point:[point[0],this.position.y+.7,point[1]],normal:[normal[0],0,normal[1]],fraction:1,adherable:false},
      pose:{position:[this.position.x,this.position.y+.7,this.position.z],
        quaternion:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),this.yaw).toArray()},
      velocity:travel && Math.hypot(...travel)>1e-8
        ? [travel[0]/Math.hypot(...travel)*Math.abs(this.speed),0,travel[1]/Math.hypot(...travel)*Math.abs(this.speed)]
        : [Math.sin(this.yaw + (this.drift?.slipAngle ?? 0))*this.speed,0,Math.cos(this.yaw + (this.drift?.slipAngle ?? 0))*this.speed],
      shape:{halfExtents:[1,.65,2.4],clearance:.02}});
  }
  roadHeight(x: number, z: number) {
    const interior=this.e.interiors?.height(x,z);
    if(interior!==undefined)return interior+1.25;
    const fallback = this.e.elevation(x, z) + 1.05;
    return (this.e.data?.roadSurface?.sample(x, z, fallback) ?? fallback) + 0.2;
  }
  update(dt: number) {
    if (this.mode === 'orbit') return;
    dt = Math.max(0, Math.min(0.05, dt));
    this.trafficStop?.update(dt);
    const stopped = this.trafficStop?.active;
    this.renderedDistance = this.snapCamera
      ? this.cameraDistance
      : THREE.MathUtils.lerp(
          this.renderedDistance,
          stopped ? 22 : this.cameraDistance,
          1 - Math.exp(-dt * 12),
        );
    const before = this.position.clone();
    const previousSpeed = this.speed,
      previousYaw = this.yaw;
    this.walker.group.visible =
      this.mode === 'walk' && this.renderedDistance >= 2;
    this.car.visible = this.mode === 'drive' && this.renderedDistance > 3.5;
    this.e.camera.up.set(0, 1, 0);
    const pressed = (...s: string[]) => s.some((k) => this.keys.has(k)),
      forward = safeTouchAxis(
        Number(pressed('w', 'arrowup', 'walk:forward')) -
          Number(pressed('s', 'arrowdown', 'walk:backward')) +
          this.touchY,
      ),
      turn = this.mode === 'walk'
        ? Number(pressed('arrowleft', 'walk:left')) -
          Number(pressed('arrowright', 'walk:right'))
        : safeTouchAxis(
            Number(pressed('a', 'arrowleft')) -
              Number(pressed('d', 'arrowright')) -
              this.touchX,
          );
    if (this.mode === 'boat') {
      const input = {
        thrust: forward,
        turn,
        neutral: pressed(' ') || this.touchBrake,
      };
      this.boat.update(
        dt,
        input,
        this.pitch,
        this.snapCamera || !!this.returnBlend,
        this.renderedDistance,
      );
      this.position.copy(this.boat.model.position);
      this.yaw = this.boat.state.yaw;
      this.speed = this.boat.state.speed;
      this.finishReturnBlend(dt);
      this.updateCockpit(dt, input.turn);
      this.notifyCamera();
      this.snapCamera = false;
      return;
    }
    if (this.mode === 'drive') {
      this.condition?.update(dt);
      const handling=this.condition?.performance;
      this.speed = THREE.MathUtils.clamp(
        stopped ? Math.max(0,this.speed-12*dt) : this.speed + (this.touchBrake ? 0 : forward) * dt * (this.carModel === 'roadster' ? ROADSTER_ACCELERATION : 8)*(handling?.acceleration??1),
        -5,
        (this.carModel === 'roadster' ? ROADSTER_TOP_SPEED : 21)*(handling?.topSpeed??1),
      );
      if (!stopped && !forward) this.speed *= Math.pow(0.78, dt);
      if (!stopped && (pressed(' ') || this.touchBrake)) this.speed *= Math.pow(0.007, dt*(handling?.braking??1));
      const steering = turn*(handling?.steering??1)+(Math.abs(this.speed)>1?(handling?.steeringBias??0):0);
      if (stopped) this.clearDrift();
      const drift = dt > 0 ? stepVehicleDrift(this.drift, {
        dt,
        speed: this.speed,
        steer: steering,
        held: !stopped && this.driftInputEnabled && (pressed('x') || this.touchDrift),
        grounded: !stopped,
        brake: pressed(' ') || this.touchBrake,
        normalYawDelta: stopped ? 0 : drivingYawDelta(steering, this.speed, dt),
        profile: this.carModel,
      }) : { speed: this.speed, yawDelta: 0, travelYawOffset: this.drift.slipAngle };
      this.speed = drift.speed;
      if (!stopped) this.yaw += drift.yawDelta;
      const travelYaw = this.yaw + drift.travelYawOffset;
      this.move(
        Math.sin(travelYaw) * this.speed * dt,
        Math.cos(travelYaw) * this.speed * dt,
      );
      if (Math.abs(this.speed) < Math.abs(drift.speed) * 0.9)
        resetVehicleDrift(this.drift);
    } else if (!this.walkSeat) {
      const right = Number(pressed('d')) - Number(pressed('a')) + this.touchX;
      const motion = walkMotion(this.yaw, forward, right, turn, pressed('shift') ? 12 : 4, dt);
      this.yaw = motion.yaw;
      this.move(motion.dx, motion.dz);
    }
    if (this.mode === 'drive')
      this.driverMotion.update(
        dt,
        this.speed,
        previousSpeed,
        this.yaw - previousYaw,
      );
    const distance = this.renderedDistance;
    const viewYaw = this.yaw + (this.mode === 'drive' ? this.driveLookYaw : 0);
    const dir = new THREE.Vector3(Math.sin(viewYaw), 0, Math.cos(viewYaw));
    const walked = this.position.distanceTo(before);
    this.walkingDistance += walked;
    this.walker.group.position.copy(this.position);
    if (this.mode === 'walk')
      this.walker.group.position.y = this.walkingHeight();
    if (this.mode === 'walk') {
      const facing = this.walkSeat?.yaw ?? walkBodyYaw(
        this.walker.group.rotation.y, this.yaw,
        this.position.x - before.x, this.position.z - before.z,
        this.snapCamera ? 0 : dt,
      );
      this.walker.group.rotation.set(0, facing, 0);
      this.walker.update(
        this.walkingDistance, walked > 0.0001, dt, dt > 0 ? walked / dt : 0,
      );
    }
    this.car.position.copy(this.position);
    this.car.rotation.y = this.yaw;
    if (this.mode === 'drive') {
      this.wheelDistance += walked * Math.sign(this.speed);
      this.roadster.update(this.wheelDistance, this.steering);
    }
    const eyeHeight = this.mode === 'walk'
      ? this.walkSeat ? this.walkSeat.height + 0.78 : 1.68
      : this.driverEyeHeight;
    const eye = (
      this.mode === 'walk' ? this.walker.group.position : this.position
    )
      .clone()
      .add(new THREE.Vector3(0, eyeHeight, 0));
    const blend = THREE.MathUtils.smoothstep(
      distance,
      0,
      this.mode === 'walk' ? 2 : 5,
    );
    if (this.mode === 'drive') {
      const left = new THREE.Vector3(
        Math.cos(this.yaw),
        0,
        -Math.sin(this.yaw),
      );
      const forward = new THREE.Vector3(
        Math.sin(this.yaw),
        0,
        Math.cos(this.yaw),
      );
      eye.addScaledVector(
        left,
        (DRIVER_LEFT_OFFSET + this.driverMotion.sway) * (1 - blend),
      );
      eye.addScaledVector(forward, this.driverMotion.surge * (1 - blend));
    }
    const driveChase = this.mode === 'drive'
      ? streetDriveChase(distance, streetShowcaseWeight(this.position.x, this.position.z))
      : null;
    const pos = eye.clone().addScaledVector(dir, -(driveChase?.distance ?? distance) * blend);
    pos.y += (driveChase?.lift ?? distance * (this.mode === 'walk' ? 0.28 : 0.35)) * blend;
    const walkThird = this.mode === 'walk' && !firstPerson('walk', distance);
    const walkTarget = eye.clone().add(new THREE.Vector3(0, this.walkSeat ? -0.35 : -0.55, 0));
    if (walkThird) {
      // Keep the player's requested angle. Occluders are cut away by the renderer.
      const angle = Math.atan(0.28) + THREE.MathUtils.clamp(this.pitch, -0.22, 1.1);
      pos.copy(walkTarget).addScaledVector(dir, -distance * Math.cos(angle));
      pos.y += distance * Math.sin(angle);
    }
    // Clip the chase segment at walls/banks; collision checks never move the player.
    const steps = Math.ceil(distance / 1.5);
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const x = eye.x + (pos.x - eye.x) * t,
        z = eye.z + (pos.z - eye.z) * t;
      if (this.mode !== 'walk' && !this.clearGround(x, z) && this.surface !== 'bridge') {
        pos.x = eye.x + ((pos.x - eye.x) * (step - 1)) / steps;
        pos.z = eye.z + ((pos.z - eye.z) * (step - 1)) / steps;
        break;
      }
    }
    if (blend > 0.5)
      pos.y = Math.max(pos.y, this.mode === 'walk'
        ? this.walker.group.position.y + 0.25 : this.e.elevation(pos.x, pos.z) + 2);
    // The library has walkable floors and a permanent exterior. Keep the
    // requested zoom while resolving only the rendered view around the walker.
    const requestedArm = walkThird ? pos.distanceTo(walkTarget) : 0;
    if (walkThird && this.e.libraryVisit) {
      const arm = this.e.libraryVisit.constrainCamera(walkTarget.clone(), pos, walkTarget, dt, this.snapCamera);
      if (arm !== undefined && arm < .72) this.walker.group.visible = false;
    } else this.e.libraryVisit?.resetCamera();
    // Distance itself is eased, so the eye remains attached to movement without drift.
    this.e.camera.position.copy(pos);
    this.e.camera.lookAt(
      this.mode === 'walk' ? walkThird ? walkTarget
        : pos.clone().add(travelLookDirection(viewYaw, -this.pitch)) : eye
        .clone()
        .addScaledVector(
          dir,
          THREE.MathUtils.lerp(25, driveChase?.lookAhead ?? 2, blend),
        )
        .add(
          new THREE.Vector3(
            0,
            -0.25 * blend - this.pitch * (25 - blend * 15),
            0,
          ),
        ),
    );
    if (this.mode === 'drive') {
      this.e.camera.quaternion.premultiply(
        this.driverMotion.worldRotation(this.yaw, 1 - blend),
      );
      const shake=this.e.impactFeedback?.shake??0;
      if(shake>0)this.e.camera.position.add(new THREE.Vector3(
        Math.sin(performance.now()*.081)*shake*.3,Math.sin(performance.now()*.097)*shake*.2,0));
    }
    this.e.controls.target.copy(this.position).addScaledVector(dir, 25);
    this.e.camera.near = 0.08;
    this.e.camera.fov = walkThird ? Math.max(48, Math.min(100,
      THREE.MathUtils.radToDeg(2 * Math.atan((this.walkSeat ? 0.85 : 1.12) /
        Math.max(0.1, requestedArm)))))
      : THREE.MathUtils.lerp(58, 48, blend);
    this.e.camera.updateProjectionMatrix();
    this.finishReturnBlend(dt);
    this.updateCockpit(dt, stopped ? 0 : turn);
    this.notifyCamera();
    this.snapCamera = false;
  }
  libraryLiftLevel() {
    if (this.mode !== 'walk' || this.surfaceId !== LIBRARY_WALK_ID || this.walkSeat)
      return null;
    const level = libraryLiftFloor(this.position.x, this.position.y, this.position.z, this.yaw);
    return level !== null && this.e.libraryVisit?.isFloorVisible(level) ? level : null;
  }

  useLibraryLift(level: number) {
    const from = this.libraryLiftLevel();
    if (from === null || from === level) return false;
    const y = libraryLiftDestination(this.position.x, this.position.z, level);
    if (y === undefined) return false;
    this.blur();
    this.returnBlend = null;
    this.position.y = y;
    this.e.libraryVisit!.update();
    this.snapCamera = true;
    this.update(0);
    return true;
  }

  walkingHeight() {
    if (this.walkSeat) return this.walkSeat.floor[1];
    if (this.surface === 'bridge' || this.surfaceId === LIBRARY_WALK_ID)
      return this.position.y;
    return this.groundHeight(this.position.x, this.position.z) + 0.02;
  }
  groundHeight(x: number, z: number) {
    const library = libraryFoot(this, x, z);
    if (typeof library === 'number') return library;
    const interior = this.e.interiors?.height(x,z);
    if(interior !== undefined) return interior;
    if (!this.groundSurface) {
      this.groundSurface = new GroundSurfaceIndex(
        walkableGroundMeshes(this.e.scene),
        // Only explicit, static curb chunks from the source road group. Keep
        // them out of placement raycasts and navigation height sampling.
        (this.e.roads?.children ?? []).filter(
          (object): object is THREE.Mesh =>
            object instanceof THREE.Mesh &&
            object.userData.groundObstruction === true &&
            !object.userData.protectedSurface,
        ),
      );
    }
    return (
      this.groundSurface.sample(x, z, this.e.elevation(x, z) + 1.25) ??
      this.e.elevation(x, z)
    );
  }
  snapshotTravel(): TravelBookmark | null {
    if (this.mode === 'orbit') return null;
    return {
      mode: this.mode,
      position: this.position.clone(),
      yaw: this.yaw,
      pitch: this.pitch,
      lookYaw: this.mode === 'boat' ? this.boat.lookYaw : this.driveLookYaw,
      surface: this.surface,
      surfaceId: this.surfaceId,
      layer: this.surfaceLayer,
      waterId: this.mode === 'boat' ? this.boat.state.surfaceId : undefined,
      distance: this.cameraDistance,
      interior: this.cameraView.interior,
    };
  }
  restoreFromMap(saved: TravelBookmark) {
    const from = {
      position: this.e.camera.position.clone(),
      quaternion: this.e.camera.quaternion.clone(),
      fov: this.e.camera.fov,
      elapsed: 0,
    };
    this.cameraDistances[saved.mode] = saved.distance;
    if (saved.mode !== 'walk') this.interiors[saved.mode] = saved.interior;
    if (
      !this.startAt(saved.mode, {
        x: saved.position.x,
        y: saved.position.y,
        z: saved.position.z,
        yaw: saved.yaw,
        surface: saved.surface,
        surfaceId: saved.surfaceId,
        layer: saved.layer,
        waterId: saved.waterId,
        name: '',
        snappedDistance: 0,
      })
    )
      return false;
    this.pitch = saved.pitch;
    if (saved.mode === 'boat') this.boat.lookYaw = saved.lookYaw;
    else if (saved.mode === 'drive') this.driveLookYaw = saved.lookYaw;
    this.snapCamera = true;
    this.update(0);
    this.returnBlend = from;
    this.e.camera.position.copy(from.position);
    this.e.camera.quaternion.copy(from.quaternion);
    this.e.camera.fov = from.fov;
    this.e.camera.updateProjectionMatrix();
    return true;
  }
  finishReturnBlend(dt: number) {
    const blend = this.returnBlend;
    if (!blend) return;
    blend.elapsed += dt;
    const t = THREE.MathUtils.smoothstep(blend.elapsed, 0, 0.45);
    this.e.camera.position.lerpVectors(
      blend.position,
      this.e.camera.position,
      t,
    );
    this.e.camera.quaternion.slerpQuaternions(
      blend.quaternion,
      this.e.camera.quaternion,
      t,
    );
    this.e.camera.fov = THREE.MathUtils.lerp(blend.fov, this.e.camera.fov, t);
    this.e.camera.updateProjectionMatrix();
    if (t === 1) this.returnBlend = null;
  }
  updateCockpit(dt: number, turn: number) {
    if (this.steeringPulse) {
      if (!turn) turn = this.steeringPulse.turn;
      this.steeringPulse.remaining -= dt;
      if (this.steeringPulse.remaining <= 0) this.steeringPulse = null;
    }
    this.steering = THREE.MathUtils.lerp(
      this.steering,
      turn,
      1 - Math.exp(-dt * 7),
    );
    for (const mode of ['drive', 'boat'] as const) {
      const cockpit = this.cockpits[mode];
      cockpit.visible =
        this.mode === mode &&
        !this.returnBlend &&
        firstPerson(mode, this.renderedDistance) &&
        this.interiors[mode] === 'interior';
      if (!cockpit.visible) continue;
      const {
        speedGauge: spec,
        speedNeedle,
        steeringWheel,
        steeringMaxRadians,
      } = cockpit.userData;
      const value = Math.abs(this.speed) * spec.metresPerSecondMultiplier;
      speedNeedle.rotation.z = THREE.MathUtils.lerp(
        spec.startAngle,
        spec.endAngle,
        Math.min(1, value / spec.maxSpeed),
      );
      steeringWheel.rotation.z = this.steering * steeringMaxRadians;
      if (mode === 'drive') {
        // Interior remains attached to the car while the driver's head looks/moves.
        const base = this.position
          .clone()
          .add(
            new THREE.Vector3(
              Math.cos(this.yaw) * DRIVER_LEFT_OFFSET,
              this.driverEyeHeight,
              -Math.sin(this.yaw) * DRIVER_LEFT_OFFSET,
            ),
          );
        const inverse = this.e.camera.quaternion.clone().invert();
        cockpit.position
          .copy(base)
          .sub(this.e.camera.position)
          .applyQuaternion(inverse);
        cockpit.quaternion
          .copy(inverse)
          .multiply(
            new THREE.Quaternion().setFromAxisAngle(
              new THREE.Vector3(0, 1, 0),
              this.yaw + Math.PI,
            ),
          );
      }
    }
  }

  destroy() {
    this.clearDrift();
    this.condition?.dispose();
    this.walker.dispose?.();
    this.trafficStop?.destroy();
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.blur);
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function')
      document.removeEventListener('visibilitychange', this.driftVisibility);
    const c = this.e.renderer.domElement;
    c.removeEventListener('wheel', this.wheel, true);
    c.removeEventListener('pointerdown', this.pointerDown, true);
    c.removeEventListener('pointermove', this.pointerMove, true);
    window.removeEventListener('pointerup', this.pointerUp, true);
    window.removeEventListener('pointercancel', this.pointerUp, true);
    this.touches.clear();
    this.blockedPointers.clear();
    this.groundSurface = null;
  }
}
