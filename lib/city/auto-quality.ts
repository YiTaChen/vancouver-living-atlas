import type { AutoScene } from './auto-scene';
import { AutoSceneMemory, type SceneProfile } from './auto-scene-memory';
import type { VisualQuality } from './quality';

export type AutoQualityMode = 'orbit' | 'walk' | 'drive' | 'boat' | 'flight';
type AutoTier = Extract<VisualQuality, 'balanced' | 'high'>;
type ResolutionScale = 1 | 0.8 | 0.65;

export interface AutoQualityObservation {
  nowMs: number;
  /** Actual foreground RAF interval; this includes CPU work and ordinary hitches. */
  frameMs: number;
  mode: AutoQualityMode;
  speedMps: number;
  altitudeM: number;
  moving: boolean;
  visible: boolean;
  transitioning: boolean;
  /** Full-city view after navigation and camera updates. */
  scene?: AutoScene;
  /** Compatible graphics can cap the tier while keeping adaptive resolution. */
  maxQuality?: AutoTier;
}

export interface AutoQualitySnapshot {
  quality: VisualQuality;
  /** Linear drawing-buffer/DPR multiplier, rather than a fraction of pixel area. */
  resolutionScale: ResolutionScale;
  /** Policy target, not a guarantee of delivered FPS or a refresh-rate estimate. */
  targetFps: number;
  reason: string;
  /** Median and nearest-rank p95 of the bounded recent foreground window. */
  frameMs: number | null;
  p95Ms: number | null;
  changes: number;
  mode: AutoQualityMode;
  capQuality: AutoTier;
  sampleCount: number;
  samples: number;
  excludedSamples: number;
  timingResets: number;
  decisions: number;
  lastFrameMs: number | null;
  maxFrameMs: number | null;
  /** Cumulative accepted intervals exceeding 100 ms, even when p95 stays low. */
  hitches: number;
  highPromotions: number;
  failedHighUpgrades: number;
  /** Retry delay counts only accepted foreground elapsed time. */
  highRetryMs: number;
  sceneVisits: number;
  sceneHits: number;
  interacting: boolean;
}

interface FrameSample {
  nowMs: number;
  frameMs: number;
}

const MODES: readonly AutoQualityMode[] = [
  'orbit',
  'walk',
  'drive',
  'boat',
  'flight',
];
const SCALES: readonly ResolutionScale[] = [1, 0.8, 0.65];
const WINDOW_MS = 6_000;
const WINDOW_CAPACITY = 240;
const WARMUP_MS = 2_000;
const EVALUATION_MS = 500;
const COOLDOWN_MS = 4_000;
const SLOW_DWELL_MS = 2_500;
const PAUSE_GAP_MS = 5_000;

/**
 * Pure Auto policy. It neither sets renderer state nor controls manual High/Ultra.
 * The caller skips observe while manual and calls resetTiming on return to Auto,
 * page restore, load transitions, or a discontinuous clock. No GPU/CPU bottleneck
 * is inferred from RAF intervals: adaptive resolution is a bounded first attempt.
 */
export class AutoQualityController {
  private quality: AutoTier = 'balanced';
  private scale: ResolutionScale = 1;
  private mode: AutoQualityMode = 'orbit';
  private maxQuality: AutoTier = 'high';
  private moving = false;
  private reason = 'warming-up';
  private changes = 0;
  private accepted = 0;
  private excluded = 0;
  private resets = 0;
  private decisions = 0;
  private hitches = 0;
  private promotions = 0;
  private failedPromotions = 0;
  private retryAt = 0;
  private nextChangeAt = 0;
  private foregroundMs = 0;
  private warmupMs = 0;
  private lastNow: number | null = null;
  private nextEvaluationMs = 0;
  private slowSince: number | null = null;
  private headroomSince: number | null = null;
  private highHeadroomSince: number | null = null;
  private frames: FrameSample[] = [];
  private median: number | null = null;
  private p95: number | null = null;
  private maxFrame: number | null = null;
  private lastFrame: number | null = null;

  private opening: FrameSample[] = [];
  private scene = '';
  private visits = 0;
  private hits = 0;
  private interacting = false;
  private verified = false;
  private motionLimitedUntil = 0;
  private resolutionHoldUntil = 0;
  private provisionalScale = false;
  private pending?: SceneProfile;
  private readonly backoff = new Map<
    string,
    { retry: number; failures: number }
  >();

  constructor(private readonly memory = new AutoSceneMemory()) {}

  flush() {
    this.memory.flush();
  }

  private enter(scene: AutoScene) {
    // A slow view must neither penalize another district nor be retried at
    // High just because the user has gone elsewhere and back.
    const prior = this.backoff.get(scene.key);
    this.failedPromotions = prior?.failures ?? 0;
    this.retryAt = prior?.retry ?? 0;
    this.nextChangeAt = this.foregroundMs;
    this.scene = scene.key;
    this.visits++;
    this.verified = false;
    this.clearTiming('scene-entry');
    const hint = this.memory.read(this.scene);
    // Current pressure takes priority over a faster visit. A slow GPU can
    // otherwise cycle 65% -> 80% -> 65% on every round trip to a saved view.
    const deferUpgrade =
      hint &&
      this.foregroundMs < this.resolutionHoldUntil &&
      (hint.resolutionScale > this.scale ||
        (hint.quality === 'high' && this.quality !== 'high'));
    this.pending =
      hint &&
      !deferUpgrade &&
      (hint.quality !== 'high' ||
        (this.cap() === 'high' && this.foregroundMs >= this.retryAt))
        ? hint
        : undefined;
    if (this.pending) this.hits++;
    // A struggling drag is evidence about the cost of redrawing the whole
    // view, even if the stationary map cache is fast. Use it only when
    // starting a NEW, unmeasured view. Never resize partway through the drag.
    this.provisionalScale =
      !this.pending &&
      this.scale === 1 &&
      this.motionLimitedUntil > this.foregroundMs;
    // An animated flight must not turn on destination shadows en route.
    if (!this.pending || scene.interacting)
      this.change(
        'balanced',
        this.provisionalScale ? 0.8 : this.scale,
        'scene-entry',
      );
  }

  private updateScene(scene: AutoScene) {
    const changed = scene.key !== this.scene;
    if (changed) this.enter(scene);
    if (!scene.interacting && this.pending) {
      const profile = this.pending;
      this.pending = undefined;
      if (profile.quality !== 'high' || this.cap() === 'high')
        this.change(profile.quality, profile.resolutionScale, 'scene-recall');
    }
    // Measurements from the drag should never resize a newly resting view.
    if (!changed && this.interacting !== scene.interacting)
      this.clearTiming(scene.interacting ? 'camera-motion' : 'camera-rest');
    this.interacting = scene.interacting;
    return changed;
  }

  /** Only the RAF immediately following a submitted local draw qualifies.
   * The mode cap still applies before the first draw or after an idle gap. */
  observeOpening(
    nowMs: number,
    frameMs: number | undefined,
    mode: AutoQualityMode = this.mode,
    maxQuality: AutoTier = this.maxQuality,
  ) {
    const changes = this.changes;
    if (this.syncContext(mode, maxQuality)) {
      // The pending interval belongs to the previous camera and scene.
      const changed = this.changes !== changes;
      if (changed) this.decisions++;
      return changed;
    }
    if (frameMs === undefined) return false;
    if (
      !Number.isFinite(frameMs) ||
      frameMs <= 0 ||
      frameMs >= PAUSE_GAP_MS ||
      !Number.isFinite(nowMs)
    ) {
      this.opening.length = 0;
      return false;
    }
    const previous = this.opening.at(-1);
    if (
      previous &&
      (nowMs <= previous.nowMs || nowMs - previous.nowMs - frameMs > 250)
    )
      this.opening.length = 0;
    this.opening.push({ nowMs, frameMs });
    while (
      this.opening.length > WINDOW_CAPACITY ||
      this.opening[0].nowMs < nowMs - 1500
    )
      this.opening.shift();
    // A cheap preview can detect overload, but it cannot establish spare
    // capacity for the full city, its shadows, or its near-field geometry.
    if (this.scale !== 1 || nowMs - this.opening[0].nowMs < 950) return false;
    if (
      this.opening.length < 22 &&
      (this.opening.length < 5 || this.opening.some((s) => s.frameMs < 80))
    )
      return false;
    const sorted = this.opening.map((s) => s.frameMs).sort((a, b) => a - b);
    if (sorted[Math.floor(sorted.length / 2)] <= 38) return false;
    this.change('balanced', 0.8, 'opening-lower-resolution');
    this.decisions++;
    return true;
  }

  observe(input: AutoQualityObservation): AutoQualitySnapshot {
    if (!this.validContext(input)) {
      this.excluded++;
      return this.resetTiming('invalid-input');
    }

    this.syncContext(input.mode, input.maxQuality ?? 'high');
    this.moving = input.moving;
    if (input.visible && input.scene && this.updateScene(input.scene)) {
      // The incoming interval was spent rendering the previous view.
      this.excluded++;
      return this.snapshot();
    }
    if (!input.visible || input.transitioning) {
      this.excluded++;
      return this.resetTiming(!input.visible ? 'hidden' : 'transition');
    }
    if (
      !Number.isFinite(input.frameMs) ||
      input.frameMs <= 0 ||
      input.frameMs >= PAUSE_GAP_MS
    ) {
      this.excluded++;
      return this.resetTiming('invalid-frame');
    }

    const elapsed = this.lastNow === null ? 0 : input.nowMs - this.lastNow;
    if (
      elapsed < 0 ||
      (this.lastNow !== null && elapsed === 0) ||
      elapsed >= PAUSE_GAP_MS
    ) {
      this.excluded++;
      return this.resetTiming('clock-discontinuity');
    }
    this.lastNow = input.nowMs;
    this.foregroundMs += elapsed;
    this.warmupMs += elapsed;
    this.accepted++;
    this.lastFrame = input.frameMs;
    if (input.frameMs > 100) this.hitches++;
    this.frames.push({ nowMs: input.nowMs, frameMs: input.frameMs });
    while (
      this.frames.length > WINDOW_CAPACITY ||
      (this.frames.length > 0 && input.nowMs - this.frames[0].nowMs > WINDOW_MS)
    ) {
      this.frames.shift();
    }

    // Sorting is bounded and occurs at 2 Hz, not on every rendered frame.
    if (this.foregroundMs >= this.nextEvaluationMs) {
      this.nextEvaluationMs = this.foregroundMs + EVALUATION_MS;
      this.evaluate();
    }
    return this.snapshot();
  }

  snapshot(): AutoQualitySnapshot {
    return {
      quality: this.quality,
      resolutionScale: this.scale,
      targetFps: this.targetFps(),
      reason: this.reason,
      frameMs: this.median,
      p95Ms: this.p95,
      changes: this.changes,
      mode: this.mode,
      capQuality: this.cap(),
      sampleCount: this.frames.length,
      samples: this.accepted,
      excludedSamples: this.excluded,
      timingResets: this.resets,
      decisions: this.decisions,
      lastFrameMs: this.lastFrame,
      maxFrameMs: this.maxFrame,
      hitches: this.hitches,
      highPromotions: this.promotions,
      failedHighUpgrades: this.failedPromotions,
      highRetryMs: Math.max(0, this.retryAt - this.foregroundMs),
      sceneVisits: this.visits,
      sceneHits: this.hits,
      interacting: this.interacting,
    };
  }

  /** Preserve tier, scale, cooldown and remaining retry delay; re-anchor timing. */
  resetTiming(reason = 'warming-up'): AutoQualitySnapshot {
    this.clearTiming(reason);
    return this.snapshot();
  }

  private validContext(input: AutoQualityObservation): boolean {
    return (
      Number.isFinite(input.nowMs) &&
      input.nowMs >= 0 &&
      MODES.includes(input.mode) &&
      Number.isFinite(input.speedMps) &&
      input.speedMps >= 0 &&
      Number.isFinite(input.altitudeM) &&
      typeof input.moving === 'boolean' &&
      typeof input.visible === 'boolean' &&
      typeof input.transitioning === 'boolean' &&
      (input.maxQuality === undefined ||
        input.maxQuality === 'balanced' ||
        input.maxQuality === 'high')
    );
  }

  /** Apply the same hard limits to a regional preview and its city handoff.
   * A gesture can inhibit promotion without forcing a change to the tier. */
  private syncContext(mode: AutoQualityMode, maxQuality: AutoTier) {
    if (mode === this.mode && maxQuality === this.maxQuality) return false;
    this.mode = mode;
    this.maxQuality = maxQuality;
    this.failedPromotions = 0;
    this.retryAt = this.foregroundMs;
    this.clearTiming('context-warmup');
    if (this.cap() === 'balanced' && this.quality === 'high') {
      this.change(
        'balanced',
        this.scale,
        this.mode === 'flight' ? 'flight-cap' : 'quality-cap',
      );
    }
    return true;
  }

  private cap(): AutoTier {
    return this.mode === 'flight' || this.maxQuality === 'balanced'
      ? 'balanced'
      : 'high';
  }

  private targetFps(): number {
    return this.mode === 'orbit' || this.mode === 'walk' ? 35 : 45;
  }

  private clearTiming(reason: string): void {
    this.opening.length = 0;
    this.resets++;
    this.lastNow = null;
    this.warmupMs = 0;
    this.nextEvaluationMs = this.foregroundMs;
    this.slowSince = null;
    this.headroomSince = null;
    this.highHeadroomSince = null;
    this.frames = [];
    this.median = null;
    this.p95 = null;
    this.maxFrame = null;
    this.lastFrame = null;
    this.reason = reason;
  }

  private evaluate(): void {
    const sorted = this.frames.map((f) => f.frameMs).sort((a, b) => a - b);
    if (sorted.length === 0) return;
    const percentile = (p: number) =>
      sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
    this.median = percentile(0.5);
    this.p95 = percentile(0.95);
    this.maxFrame = sorted[sorted.length - 1];
    if (this.warmupMs < WARMUP_MS || sorted.length < 4) return;

    this.decisions++;
    const targetMs = 1_000 / this.targetFps();
    const slowFraction =
      sorted.filter((ms) => ms > targetMs * 1.25).length / sorted.length;
    // The median deadband leaves steady 30 Hz walk/orbit usable. Tail latency
    // requires several slow samples, so one 120 ms hitch cannot lower a tier.
    const slow =
      this.median > targetMs * 1.18 ||
      (this.p95 > targetMs * 1.65 && slowFraction > 0.3);
    // Resolution recovery needs a 10% time margin. Raising the feature tier is
    // more expensive and retains its separate 20% margin and longer dwell.
    const resolutionHeadroom = this.p95 <= targetMs * 0.9;
    const highHeadroom = this.p95 <= targetMs * 0.8;
    // Leave ordinary gestures at a single resolution. Only prolonged severe
    // overload can trigger the existing bounded fallback during a gesture.
    if (
      this.interacting &&
      this.scene &&
      this.scale === 1 &&
      this.warmupMs >= 3500 &&
      sorted.length >= 45
    ) {
      // A single hitch cannot affect the next visit. Respect a settled
      // 30 Hz display and expire old pressure even after a long idle.
      if (slow || (this.median > targetMs && slowFraction > 0.2))
        this.motionLimitedUntil = this.foregroundMs + 30000;
      else if (resolutionHeadroom) this.motionLimitedUntil = 0;
    }
    if (this.interacting && this.median <= targetMs * 1.8) {
      this.slowSince = this.headroomSince = this.highHeadroomSince = null;
      this.reason = 'camera-motion';
      return;
    }
    if (
      this.scene &&
      !this.verified &&
      !this.interacting &&
      !slow &&
      this.warmupMs >= 4500 &&
      sorted.length >= 45 &&
      this.p95 <= targetMs * 1.8
    ) {
      this.memory.remember(this.scene, {
        quality: this.quality,
        resolutionScale: this.scale,
      });
      this.verified = true;
    }
    if (slow) {
      this.headroomSince = null;
      this.highHeadroomSince = null;
      this.slowSince ??= this.foregroundMs;
      this.reason = 'sustained-load';
      if (
        this.foregroundMs >= this.nextChangeAt &&
        this.foregroundMs - this.slowSince >= SLOW_DWELL_MS
      ) {
        this.lower();
      }
    } else if (resolutionHeadroom) {
      this.slowSince = null;
      this.headroomSince ??= this.foregroundMs;
      this.highHeadroomSince = highHeadroom
        ? (this.highHeadroomSince ?? this.foregroundMs)
        : null;
      this.reason =
        this.foregroundMs < this.retryAt ? 'high-retry-backoff' : 'headroom';
      if (this.foregroundMs >= this.nextChangeAt) this.raise();
    } else {
      this.slowSince = null;
      this.headroomSince = null;
      this.highHeadroomSince = null;
      this.reason = 'stable';
    }
  }

  private lower(): void {
    this.provisionalScale = false;
    const travel =
      this.mode === 'drive' || this.mode === 'boat' || this.mode === 'flight';
    if (this.quality === 'high' && (!travel || this.scale !== 1)) {
      this.failedPromotions++;
      this.retryAt =
        this.foregroundMs +
        Math.min(240_000, 60_000 * 2 ** Math.min(2, this.failedPromotions - 1));
      if (this.scene) {
        this.backoff.delete(this.scene);
        this.backoff.set(this.scene, {
          retry: this.retryAt,
          failures: this.failedPromotions,
        });
        if (this.backoff.size > 48)
          this.backoff.delete(this.backoff.keys().next().value!);
      }
      this.change('balanced', this.scale, 'lower-quality');
    } else {
      const nextScale = SCALES[SCALES.indexOf(this.scale) + 1];
      this.resolutionHoldUntil = this.foregroundMs + 30_000;
      if (nextScale !== undefined)
        this.change(this.quality, nextScale, 'lower-resolution');
      else this.reason = 'resolution-floor';
    }
  }

  private raise(): void {
    if (this.headroomSince === null) return;
    const stableMs = this.foregroundMs - this.headroomSince;
    const movingTravel =
      this.moving && this.mode !== 'walk' && this.mode !== 'orbit';
    if (this.scale !== 1) {
      const dwell = movingTravel
        ? 12_000
        : this.provisionalScale
          ? 3_000
          : 8_000;
      if (stableMs >= dwell) {
        this.resolutionHoldUntil = 0;
        this.provisionalScale = false;
        this.change(
          this.quality,
          SCALES[SCALES.indexOf(this.scale) - 1],
          'restore-resolution',
        );
      }
    } else if (
      this.quality === 'balanced' &&
      this.cap() === 'high' &&
      this.highHeadroomSince !== null &&
      this.foregroundMs - this.highHeadroomSince >=
        (this.moving ? 24_000 : 18_000) &&
      this.foregroundMs >= this.retryAt
    ) {
      this.promotions++;
      this.change('high', this.scale, 'raise-quality');
    }
  }

  private change(
    quality: AutoTier,
    scale: ResolutionScale,
    reason: string,
  ): void {
    if (quality === this.quality && scale === this.scale) return;
    this.verified = false;
    this.quality = quality;
    this.scale = scale;
    this.changes++;
    this.nextChangeAt = this.foregroundMs + COOLDOWN_MS;
    this.clearTiming(reason);
  }
}
