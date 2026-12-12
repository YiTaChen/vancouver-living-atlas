import { hash } from './geo';
import type { CityEngine } from './engine';
import type { RoadGraph } from './road-graph';
import type { TrafficRoute } from './traffic-vehicles';

type Lane = {
  id: number;
  node: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dx: number;
  dz: number;
  length: number;
  inset: number;
};
type Turn = {
  to: Lane;
  length: number;
  startHandle: number;
  endHandle: number;
};
type Car = {
  lane: Lane;
  cruise: number;
  station: number;
  wait: number;
  visits: number;
  turn: Turn | null;
  speed: number;
  active: boolean;
};
export type StreetObstacle = {
  x: number;
  z: number;
  halfLength: number;
  halfWidth: number;
  yaw: number;
};
type TrafficSeed = { lane: number; speed: number; phase: number };
const QUEUE_GAP = 7.3;

/** Claimed cars leave the ambient pool. Use the navigation pose for every
 * ground driver, but never brake for someone on a bridge overhead. */
export function streetUser(e: CityEngine): StreetObstacle | null {
  const nav = e.navigation;
  if (
    !nav ||
    e.settings.mode !== nav.mode ||
    (nav.mode !== 'drive' && nav.mode !== 'walk') ||
    nav.surface !== 'ground' ||
    (nav.surfaceId ?? 'ground') !== 'ground' ||
    (nav.surfaceLayer ?? 0) !== 0 ||
    e.skyTrainTravel?.active ||
    e.busVisit?.aboard ||
    e.placement?.mode ||
    e.interiors?.height(nav.position.x, nav.position.z) !== undefined
  )
    return null;
  return {
    x: nav.position.x,
    z: nav.position.z,
    yaw: nav.yaw,
    halfLength: nav.mode === 'drive' ? 2.4 : 0.45,
    halfWidth: nav.mode === 'drive' ? 1 : 0.45,
  };
}

/** Project an oriented body onto the vehicle's lane. Include its full
 * length in the footprint when the player stops across the lane. */
function obstacleGap(
  x: number,
  z: number,
  tx: number,
  tz: number,
  width: number,
  nose: number,
  obj: StreetObstacle,
) {
  const dx = obj.x - x,
    dz = obj.z - z;
  if (Math.abs(dx) > 40 || Math.abs(dz) > 40) return Infinity;
  const ahead = tx * dx + tz * dz;
  if (ahead <= 0) return Infinity;
  const cross = Math.abs(tx * dz - tz * dx);
  const sin = Math.sin(obj.yaw),
    cos = Math.cos(obj.yaw);
  const parallel = Math.abs(sin * tx + cos * tz);
  const lateral = Math.abs(cos * tx - sin * tz);
  if (cross >= width + obj.halfWidth * parallel + obj.halfLength * lateral)
    return Infinity;
  return Math.max(
    0,
    ahead - nose - obj.halfLength * parallel - obj.halfWidth * lateral,
  );
}

/** Approximate right-hand lanes within the same ground-only graph as the
 * asphalt. Gaps before each node leave room for the curved connector. */
function makeLane(graph: RoadGraph, id: number): Lane {
  const edge = graph.edges[id >> 1];
  const from = id % 2 ? edge.b : edge.a;
  const node = id % 2 ? edge.a : edge.b;
  const [x, z] = graph.nodes[from].point;
  const [endX, endZ] = graph.nodes[node].point;
  const dx = (endX - x) / edge.length,
    dz = (endZ - z) / edge.length;
  const offset = Math.min(2.35, edge.width * 0.22);
  const inset = Math.min(edge.length * 0.28, edge.width * 0.45 + 2);
  return {
    id,
    node,
    dx,
    dz,
    ax: x - dz * offset + dx * inset,
    az: z + dx * offset + dz * inset,
    bx: endX - dz * offset - dx * inset,
    bz: endZ + dx * offset - dz * inset,
    length: edge.length - 2 * inset,
    inset,
  };
}

function connect(from: Lane, to: Lane): Turn {
  const distance = Math.hypot(to.ax - from.bx, to.az - from.bz);
  const startHandle = from.inset * 0.72,
    endHandle = to.inset * 0.72;
  const polygon =
    startHandle +
    endHandle +
    Math.hypot(
      to.ax - to.dx * endHandle - from.bx - from.dx * startHandle,
      to.az - to.dz * endHandle - from.bz - from.dz * startHandle,
    );
  return { to, length: (distance + polygon) / 2, startHandle, endHandle };
}

/** Both render paths use this same local tangent. Wheel phase follows the
 * accumulated travel rather than restarting whenever a car turns. */
function place(route: TrafficRoute, car: Car) {
  const l = car.lane;
  route.speed = car.speed;
  if (!car.turn) {
    route.a[0] = l.ax;
    route.a[1] = l.az;
    route.b[0] = l.bx;
    route.b[1] = l.bz;
    route.length = l.length;
    route.phase = car.station / l.length;
    return;
  }
  const { to, length, startHandle, endHandle } = car.turn;
  const t = car.station / length,
    u = 1 - t;
  const cx = l.bx + l.dx * startHandle,
    cz = l.bz + l.dz * startHandle;
  const ex = to.ax - to.dx * endHandle,
    ez = to.az - to.dz * endHandle;
  const x =
    u ** 3 * l.bx + 3 * u * u * t * cx + 3 * u * t * t * ex + t ** 3 * to.ax;
  const z =
    u ** 3 * l.bz + 3 * u * u * t * cz + 3 * u * t * t * ez + t ** 3 * to.az;
  const dx = u * u * (cx - l.bx) + 2 * u * t * (ex - cx) + t * t * (to.ax - ex);
  const dz = u * u * (cz - l.bz) + 2 * u * t * (ez - cz) + t * t * (to.az - ez);
  route.a[0] = x;
  route.a[1] = z;
  route.b[0] = x + dx;
  route.b[1] = z + dz;
  route.length = length;
  route.phase = 0;
}

/** One index and identity survive lane changes, LOD changes and cabin swaps.
 * Occupancy uses lane lists, not a quadratic all-pairs scan. */
export class TrafficFlow {
  readonly routes: TrafficRoute[] = [];
  private readonly cars: Car[] = [];
  private readonly exits: Lane[][];
  private readonly heads: Int32Array;
  private readonly following: Int32Array;
  private readonly owner: Int32Array;
  private lastTime: number | null = null;

  constructor(
    graph: RoadGraph,
    onLand: (x: number, z: number) => boolean,
    initial?: readonly TrafficSeed[],
  ) {
    this.exits = graph.nodes.map(() => []);
    this.owner = new Int32Array(graph.nodes.length).fill(-1);
    this.heads = new Int32Array(graph.edges.length * 2);
    const lanes = new Map<number, Lane>();
    const seeds: TrafficSeed[] = [];
    for (const edge of graph.edges) {
      if (
        edge.width < 5.6 ||
        edge.classes.every((c) => /lane|bikeway|private|non.city/i.test(c)) ||
        graph.nodes[edge.a].level !== 'ground' ||
        graph.nodes[edge.b].level !== 'ground'
      )
        continue;
      const f = makeLane(graph, edge.id * 2),
        r = makeLane(graph, edge.id * 2 + 1);
      if (!onLand((f.ax + f.bx) / 2, (f.az + f.bz) / 2)) continue;
      lanes.set(f.id, f);
      lanes.set(r.id, r);
      this.exits[edge.a].push(f);
      this.exits[edge.b].push(r);
      if (!initial && edge.length > 55 && hash(edge.id * 23) > 0.6)
        seeds.push({
          lane: hash(edge.id + 7) > 0.5 ? f.id : r.id,
          speed: 6 + hash(edge.id) * 5,
          phase: 0.08 + hash(edge.id + 4) * 0.84,
        });
    }
    for (const seed of initial ?? seeds) {
      const lane = lanes.get(seed.lane);
      if (!lane) continue;
      const station = lane.length * seed.phase;
      const car = {
        lane,
        station,
        cruise: seed.speed,
        speed: seed.speed,
        turn: null,
        wait: 0,
        visits: 0,
        active: true,
      };
      const route = {
        a: [0, 0],
        b: [0, 0],
        length: lane.length,
        phase: seed.phase,
        speed: seed.speed,
        odometer: station,
      };
      place(route, car);
      this.cars.push(car);
      this.routes.push(route);
    }
    this.following = new Int32Array(this.cars.length);
  }

  readonly phase = (index: number) => this.routes[index].phase;

  private nextLane(car: Car, index: number) {
    const l = car.lane,
      exits = this.exits[l.node];
    if (exits.length === 1) return exits[0]; // turn around at a dead end
    let best = exits[0],
      score = -Infinity;
    const variety = hash(index * 17 + car.visits * 101) < 0.32 ? 2.6 : 0.2;
    for (const lane of exits) {
      if (lane.id >> 1 === l.id >> 1) continue;
      const rating =
        l.dx * lane.dx +
        l.dz * lane.dz +
        variety * hash(index * 37 + lane.id + car.visits * 11);
      if (rating > score) {
        best = lane;
        score = rating;
      }
    }
    return best;
  }

  private front(lane: Lane, station: number) {
    let gap = Infinity;
    for (let j = this.heads[lane.id]; j !== -1; j = this.following[j]) {
      const car = this.cars[j];
      if (car.lane === lane && !car.turn && car.station > station)
        gap = Math.min(gap, car.station - station - QUEUE_GAP);
    }
    return gap;
  }

  /** Check the whole insertion envelope, including cross traffic behind
   * the nose. This runs only when placing a new service vehicle. */
  busEntryClear(x: number, z: number, yaw: number) {
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    for (let i = 0; i < this.routes.length; i++) {
      if (!this.cars[i].active) continue;
      const r = this.routes[i];
      const rx = r.a[0] + (r.b[0] - r.a[0]) * r.phase - x;
      const rz = r.a[1] + (r.b[1] - r.a[1]) * r.phase - z;
      if (
        Math.abs(rx * dx + rz * dz) < 11 &&
        Math.abs(rx * dz - rz * dx) < 4
      )
        return false;
    }
    return true;
  }

  /** Ambient crossing traffic already yields to the bus. A player's car
   * can block the lane at any angle, even after leaving the ambient pool. */
  busClearance(
    x: number,
    z: number,
    yaw: number,
    driver?: StreetObstacle | null,
  ) {
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    let clearance = driver
      ? obstacleGap(x, z, dx, dz, 1.48, 8.1, driver)
      : Infinity;
    for (let i = 0; i < this.routes.length; i++) {
      if (!this.cars[i].active) continue;
      const r = this.routes[i];
      const tx = r.b[0] - r.a[0],
        tz = r.b[1] - r.a[1];
      const rx = r.a[0] + tx * r.phase - x,
        rz = r.a[1] + tz * r.phase - z;
      if (Math.abs(rx) > 40 || Math.abs(rz) > 40) continue;
      const ahead = rx * dx + rz * dz;
      if (
        ahead > 0 &&
        Math.abs(rx * dz - rz * dx) < 2.45 &&
        tx * dx + tz * dz > 0.8 * Math.hypot(tx, tz)
      )
        clearance = Math.min(clearance, Math.max(0, ahead - 10.5));
    }
    return clearance;
  }

  update(
    time: number,
    obstacles: readonly StreetObstacle[],
    taken: (index: number) => boolean,
  ) {
    if (!Number.isFinite(time)) return;
    const dt =
      this.lastTime === null
        ? 0
        : Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    if (!dt) return;
    this.heads.fill(-1);
    this.owner.fill(-1);
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      car.active = !taken(i);
      if (!car.active) continue;
      if (car.turn) this.owner[car.lane.node] = i;
      else {
        this.following[i] = this.heads[car.lane.id];
        this.heads[car.lane.id] = i;
      }
    }
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i],
        lane = car.lane,
        route = this.routes[i];
      const remaining = lane.length - car.station;
      const junction = this.exits[lane.node].length >= 3;
      const stop = junction && car.wait < 0.65;
      let gap = Infinity;
      let desired = car.cruise;
      if (car.turn) desired = Math.min(desired, 5);
      else {
        gap = this.front(lane, car.station);
        if (stop || this.owner[lane.node] !== -1)
          gap = Math.min(gap, remaining);
        if (remaining < 12) desired = Math.min(desired, 5 + remaining * 0.4);
      }
      if (car.active && obstacles.length) {
        const x = route.a[0] + (route.b[0] - route.a[0]) * route.phase;
        const z = route.a[1] + (route.b[1] - route.a[1]) * route.phase;
        const tx = route.b[0] - route.a[0],
          tz = route.b[1] - route.a[1];
        const scale = 1 / (Math.hypot(tx, tz) || 1);
        for (const obj of obstacles)
          gap = Math.min(
            gap,
            obstacleGap(x, z, tx * scale, tz * scale, 1.22, 4.1, obj),
          );
      }
      gap = Math.max(0, gap);
      desired = Math.min(desired, Math.sqrt(7 * gap));
      car.speed = Math.max(
        0,
        car.speed + Math.max(-4 * dt, Math.min(2.5 * dt, desired - car.speed)),
      );
      const move = Math.min(
        car.speed * dt,
        gap,
        car.turn ? Infinity : remaining,
      );
      if (move === gap) car.speed = 0;
      route.odometer = (route.odometer ?? 0) + move;
      car.station += move;
      if (car.turn) {
        if (car.station >= car.turn.length) {
          car.station = Math.min(
            car.station - car.turn.length,
            car.turn.to.length,
          );
          car.lane = car.turn.to;
          car.turn = null;
          car.wait = 0;
          car.visits++;
        }
      } else if (car.station >= lane.length - 1e-5) {
        car.station = lane.length;
        if (stop) car.wait += dt;
        else if (this.owner[lane.node] === -1 && gap > 0) {
          const to = this.nextLane(car, i);
          if (this.front(to, -0.01) > 0) {
            car.turn = connect(lane, to);
            car.station = 0;
            if (car.active) this.owner[lane.node] = i;
          } else car.speed = 0;
        }
      }
      place(route, car);
    }
  }
}
