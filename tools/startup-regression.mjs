// Keep the public default under test: no winter parameters, no saved weather.
export const seasons = {
  winter: { query: '', switches: ['true', 'true'], amounts: ['60', '78'] },
  still: {
    query: '?snowfall=0',
    switches: ['true', 'true'],
    amounts: ['0', '78'],
  },
  sunny: {
    query: '?snow=0&christmas=0',
    switches: ['false', 'false'],
    amounts: [],
  },
};

export function schedule(count, live) {
  return Array.from({ length: count }, (_, i) => {
    const order = live
      ? ['live']
      : i % 2
        ? ['candidate', 'baseline']
        : ['baseline', 'candidate'];
    return order.map((build) => ({ build, pair: i + 1 }));
  }).flat();
}

export function validate(run, { season, idle }) {
  const issues = [...run.errors];
  const marks = run.marks ?? {};
  const phases = [
    'overview-interactive',
    ...(idle ? [] : ['first-input', 'camera-response']),
    'placement-created',
    'city-staging',
    'city-staged',
    'city-submitted',
  ];
  let previous = 0;
  for (const phase of phases) {
    const t = marks[phase];
    if (!Number.isFinite(t) || t <= 0 || t < previous)
      issues.push('Missing or out-of-order ' + phase);
    else previous = t;
  }
  if (
    !Number.isFinite(marks['cache-installed']) ||
    'source-fallback' in marks ||
    'overview-fallback' in marks
  )
    issues.push('Expected baked city and overview');
  if (!run.graphics?.active || !run.graphics.renderer)
    issues.push('WebGL2 unavailable or lost');
  if (!Number.isFinite(run.handoffGap) || !(run.handoffGap > 0))
    issues.push('No handoff frame interval');
  for (const key of ['switches', 'amounts']) {
    if (
      JSON.stringify(run.controls?.[key]) !==
      JSON.stringify(seasons[season][key])
    )
      issues.push('Unexpected ' + season + ' ' + key);
  }
  if (season !== 'sunny' && !(run.controls?.streets >= 12))
    issues.push('Expected all Christmas routes');
  return issues;
}

// All durations are milliseconds. Guard absolute elapsed times AND input latency.
// A noisy sub-frame difference alone should never block a release.
export const limits = {
  overview: { fraction: 0.1, ms: 250 },
  camera: { fraction: 0.1, ms: 250 },
  inputLatency: { fraction: 0.2, ms: 75 },
  city: { fraction: 0.05, ms: 700 },
  handoffGap: { fraction: 0.2, ms: 150 },
};

export function metrics(run) {
  const m = run.marks;
  const camera = m['camera-response'];
  return {
    overview: m['overview-interactive'],
    ...(camera == null
      ? {}
      : { camera, inputLatency: camera - m['first-input'] }),
    cache: m['cache-installed'],
    ...(m['building-worker'] == null ? {} : { worker: m['building-worker'] }),
    ...(m['building-worker-ready'] == null
      ? {}
      : {
          workerElapsed:
            m['building-worker-ready'] - m['building-worker-start'],
          workerBlocked:
            m['building-worker-wait'] == null
              ? 0
              : m['building-worker-ready'] - m['building-worker-wait'],
        }),
    staging: m['city-staged'] - m['city-staging'],
    handoffGap: run.handoffGap,
    city: m['city-submitted'],
    transferBytes: run.transferBytes,
  };
}

function distribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const n = sorted.length;
  return {
    count: n,
    median: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    p90: sorted[Math.ceil(n * 0.9) - 1],
    worst: sorted[n - 1],
  };
}

export function report(runs, options) {
  const invalid = runs.filter((r) => r.issues.length);
  if (invalid.length)
    return {
      status: 'invalid',
      failedRuns: invalid.map((r) => r.build + ' ' + r.pair),
    };
  const expected = schedule(options.count, Boolean(options.url));
  if (
    runs.length !== expected.length ||
    expected.some(
      ({ build, pair }, i) => build !== runs[i].build || pair !== runs[i].pair,
    )
  )
    return { status: 'invalid', reason: 'Incomplete or out-of-order sample' };
  if (
    new Set(
      runs.map((r) =>
        JSON.stringify([r.chrome, r.graphics.renderer, r.graphics.mode]),
      ),
    ).size !== 1
  )
    return { status: 'invalid', reason: 'Browser or renderer changed' };
  for (const build of new Set(runs.map((r) => r.build))) {
    const hashes = new Set(
      runs.filter((r) => r.build === build).map((r) => r.indexHash),
    );
    if (hashes.size !== 1)
      return {
        status: 'invalid',
        reason: build + ' changed during measurement',
      };
  }
  const stats = {};
  for (const build of options.url ? ['live'] : ['baseline', 'candidate']) {
    const samples = runs.filter((r) => r.build === build);
    const rows = samples.map(metrics);
    const keys = new Set(rows.flatMap((row) => Object.keys(row)));
    stats[build] = Object.fromEntries(
      [...keys].map((key) => [
        key,
        distribution(rows.map((row) => row[key]).filter(Number.isFinite)),
      ]),
    );
    stats[build].workerOutcomes = { used: 0, timeout: 0, error: 0, noPlan: 0 };
    for (const { marks } of samples) {
      const outcome =
        'building-worker' in marks
          ? 'used'
          : 'building-worker-timeout' in marks
            ? 'timeout'
            : 'building-worker-error' in marks
              ? 'error'
              : 'noPlan';
      stats[build].workerOutcomes[outcome]++;
    }
  }
  if (options.url) return { status: 'observed', stats };
  const deltas = {};
  const failures = [];
  for (const [key, { fraction, ms }] of Object.entries(limits)) {
    if (options.idle && (key === 'camera' || key === 'inputLatency')) continue;
    const before = stats.baseline[key],
      after = stats.candidate[key];
    const medianMs = after.median - before.median;
    const p90Ms = after.p90 - before.p90;
    const worstMs = after.worst - before.worst;
    deltas[key] = {
      medianMs,
      p90Ms,
      worstMs,
      medianPercent:
        before.median > 0 ? (100 * medianMs) / before.median : null,
    };
    if (medianMs > Math.max(ms, before.median * fraction))
      failures.push(key + ' median');
    if (p90Ms > Math.max(3 * ms, before.p90 * 0.35))
      failures.push(key + ' p90');
    // A single minute-long stall falls outside p90 with ten or more samples.
    else if (worstMs > Math.max(5000, before.worst))
      failures.push(key + ' worst');
  }
  const status =
    options.count < 3 ? 'smoke' : failures.length ? 'regressed' : 'passed';
  return { status, stats, deltas, failures, limits };
}
