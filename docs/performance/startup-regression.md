# Cold-start regression checks

Run on a quiet machine with WebGL2, installed Google Chrome, the project's Node version and `npm ci`. Stop other browser captures, tests and builds before measuring. Keep power mode and monitor configuration fixed. Use two production `npm run build:firebase` outputs from the revisions under comparison. Each output must include a baked overview and city.

```sh
npm run perf:startup -- --baseline ../old/dist/client --candidate dist/client \
  --pairs 5 --out outputs/startup-pairs.json
npm run perf:startup -- --url https://vancouver-living-atlas-yita.web.app/ \
  --runs 3 --out outputs/startup-live.json
```

## Matched procedure

The first command serves both static builds from memory on the same loopback port. It gzip-compresses text and GLB once, leaves binary packets intact, and uses Chrome network emulation at 20 Mbit/s down, 8 Mbit/s up, 35 ms latency. The sequence alternates baseline → candidate, candidate → baseline. The live command uses the real network with no throttle. Compare live observations separately from controlled pairs.

Each navigation uses a fresh headless Chrome process and profile with browser caching disabled and service workers blocked. OS, GPU and CDN caches may still be warm. The default is a 1280 × 800 desktop in Traditional Chinese. The harness checks the root URL with no weather parameters and no stored weather. After measurement it opens Layers and requires both switches, 60% snowfall, 78% accumulation and all twelve Christmas routes. Context loss, missing or unordered milestones, changed renderer, changed document within one build, source/overview fallback, HTTP and browser errors invalidate the run. Intentionally aborted fetches are ignored. The JSON retains run order, warnings, resource timings, host load, WebGL profile, render dimensions and city submission details. Review these alongside visual and gameplay checks. Correct controls alone cannot establish identical rendering.

Use `--season still` to stop falling snow while retaining accumulation and Christmas, or `--season sunny` to switch off both layers. Use `--idle` to omit the drag and `--mobile` for a 390 × 844 emulated touch viewport. This tests mobile input on the host GPU. Run each profile independently and choose a separate `--out` file. Use `--chrome /path/to/chrome` if needed.

## Reading the report

Elapsed times are milliseconds from navigation. The harness uses the first occurrence of each application mark.

| Field                             | Meaning                                                                                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overview`                        | `atlas.overview-interactive` when the panorama is available                                                                                                          |
| `camera`                          | `atlas.camera-response` after an actual mouse or touch drag starting over the canvas, including time waiting for the loading overlay to clear                        |
| `inputLatency`                    | Time from the first drag move to measured camera displacement                                                                                                        |
| `city`                            | `atlas.city-submitted` when the first main-city frame has been submitted for rendering. Later detail streaming and physical display latency are outside this measure |
| `staging`                         | Elapsed interval between `city-staging` and `city-staged`. It can include overlapping shader work                                                                    |
| `handoffGap`                      | Longest animation-frame interval from placement creation through the second callback after city submission                                                           |
| `worker`                          | Time when the building plan was used. `workerOutcomes` distinguishes successful use, timeout, error and missing plan on older builds                                 |
| `workerElapsed` / `workerBlocked` | Worker start to ready / time actually waiting for it. These fields require worker instrumentation                                                                    |
| `transferBytes`                   | Document plus completed page Resource Timing transfers through city submission. Worker-only requests may be absent                                                   |

The frame comparison starts at `placement-created` in both builds. Earlier versions awaited shader linking before emitting `city-staging`. Using that later event as the starting point would omit early stalls in the baseline. Each run includes the five longest intervals with timestamps in `handoffFrames`.

The comparison reports each distribution's median, nearest-rank p90 and worst sample. With five samples p90 equals the maximum. Keep every run, including slow ones. Do not interpret small samples as population percentiles or a speed guarantee.

The local gate exits nonzero when the median slowdown exceeds **both** limits below. The tail guard also fails when p90 grows by over 35% and more than three times the corresponding millisecond allowance. A single stall can fall outside p90 with ten or more samples, so the gate also fails when the worst result more than doubles and increases by over five seconds. These are initial regression tolerances for a matched machine.

| Metric              | Relative allowance | Absolute allowance |
| ------------------- | -----------------: | -----------------: |
| Overview and camera |                10% |             250 ms |
| Input latency       |                20% |              75 ms |
| City                |                 5% |             700 ms |
| Handoff gap         |                20% |             150 ms |

Invalid data stops collection and returns failure. One or two pairs are a smoke check only. At least three complete pairs are required for a regression verdict. The live command reports `observed` or `invalid`. It never claims a speedup from an unmatched production sample.

## CI

The existing `npm test` job exercises the harness and gate rules on pull requests. Browser acceptance needs a WebGL2-capable runner. The repository's hosted Ubuntu browser job documents missing WebGL2 support. On a trusted, isolated graphics runner, check out both revisions' history and run the following command from the candidate checkout.

```sh
bash tools/check-startup-commits.sh "$BASE_SHA" "$HEAD_SHA"
```

The script resolves both commits, exports them into temporary directories, installs locked dependencies, builds without deploying and runs five paired winter starts on the same machine. It uses the candidate's harness, writes `outputs/startup-*.json` and propagates the gate exit status. Collect that file even if the gate fails. Both builds execute repository code, so keep credentials out of this job and run only reviewed commits.

## Native pixel check

Run `node tools/check-winter-panorama.mjs dist/client` separately from timing on a GPU supporting the panorama cache. It keeps the city in preview, fixes the two animation clocks inside the test browser and compares the first direct snow draw with three later restored frames. This catches missing depth after browser presentation and shoreline ties, including defects invisible to frame counters. The command requires an actual cache restore. Use the normal functional checks on devices that take the direct fallback.
