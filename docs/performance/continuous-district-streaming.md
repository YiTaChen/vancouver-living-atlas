# District streaming and frame pacing

The panorama accepts input before the full geographic model is available. A destination or a close camera view prioritizes nearby terrain, buildings, roads and vegetation. The full city continues to build in the background.

## What becomes visible

- The camera ranks 600 m cells using its frustum, focus and recent movement. A short forecast can reserve a slot up to 540 m ahead. The ordinary target set has at most 16 cells. Compatible graphics limits it to six, slow networks to four and data saver to one.
- Land and street layers maintain independent 20-cell caches. A 16 × 16 texture records which parts of the panorama to cover. Each layer keeps previously drawn cells while replacements are in flight. Closing the panorama releases its caches, decoder and masks.
- The first five WebP maps cover city colour, normal and ORM channels, leaves and bark. The build emits full-resolution lossless WebP replacements only when each channel of the decoded image matches the source. A failed WebP request falls back to the source PNG. The material keeps the same Three.js texture reference and the usable image stays visible until its replacement decodes. Explicit selection reserves bandwidth until the primary draw and drops the reservation when cancelled.
- The eight detailed landmarks use the city's geometry workers and detail rules. Primary landmarks take priority, then the camera ranks the remaining visible landmarks across tile boundaries. A preset change recomputes coverage even when both locations share the same tile. Street markings, night lighting, cutaways, piers and the moored ship can appear before full simulation. The same rail factory supplies the local tracks, sleepers and elevated supports for the SkyTrain and Waterfront railway views. They follow the train layer switch independently of buildings. Carriages and smoke stay with the simulation. Dynamic harbour movement, autonomous transit and interactive exhibits still require their respective world data.
- Early travel can use baked elevation and footprint data. The controller receives a replacement road surface index only after the relevant meshes are indexed. Waterfront retains its old hall and collision policy while the replacement station is being built.
- Auto samples real draws during the opening view. It ignores idle intervals and needs at least 22 samples spanning 950 ms before adjusting quality. Up to 384 samples accommodate high refresh rates. Flight mode applies the Balanced cap before the first draw. Manual quality choices remain authoritative.

## Avoiding long pauses

Background work can resume after a 1.2 s priority window even on a slow connection. A transfer gets a separate idle timer that resets on progress, an overall deadline and a retry for transient errors. A visible district keeps retrying with backoff capped at 30 seconds. While the camera stays in place, active rendering retries missing full maps after a cooldown. Reconnecting can trigger an earlier retry. A change of destination cancels obsolete work.

The road and landmark preview uses separate material instances for the city's night receivers. Both scenes share the texture atlas, landmark geometry and lighting fields. Installing walking cutaway shaders during city construction changes only the city's program keys. The visible preview can continue using its compiled programs until the city is ready. Cached preview uniforms follow the live night fields after the lighting handoff.

Road geometry, causeway preparation, ground and water indexing, occlusion, route construction and station work yield between batches. A late station prepares its new shader programs against the current render target before entering the visible scene. The renderer state is restored before awaiting driver readiness. Individual WebGL calls and large, indivisible geometry uploads may still block a frame.

## Reproducing the checks

Run `npm run build:firebase` with the repository's supported Node version. Serve the resulting client directory locally, for example with `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/client`. Use a separate terminal at the repository root and a local Chrome installation.

```sh
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../districts --all
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../high --all --high --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../balanced --all --balanced --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../auto --all --auto --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../landmarks --landmarks --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../continuity --continuity --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../outage --outage --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../slow --slow
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../tour --tour --extended
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../frames --frames
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../handoff --handoff-frames
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../slower-frames --frames --half-cpu
node tools/check-camera-regions.mjs http://127.0.0.1:4173 ../regions --early --limited
node tools/check-camera-regions.mjs http://127.0.0.1:4173 ../minimap --minimap --limited
node tools/check-opening-placement.mjs http://127.0.0.1:4173 ../placement --cold walk drive boat seaplane helicopter carry
```

The 19-view check holds raw GIS requests from navigation onward and verifies progress stays at 3%. It applies 20 Mbps download and 35 ms latency after the panorama responds, then measures elapsed time from each selection in a separate browser context. The default tier is Ultra. `--local` disables network throttling. The slow check uses 1 Mbps and waits for the first usable draw.

| Observation             | Meaning                                                                                                                                                                                                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `atlas.region-usable.*` | The primary region and its applicable first-level city and tree textures were submitted for rendering.                                                                                                                                                                              |
| `atlas.region-ready.*`  | The selected region has submitted the original textures and required primary landmark detail at the chosen quality. Other cells and optional layers can still stream.                                                                                                               |
| `atlas.view-ready.*`    | The rendered view covers every requested land and street cell by identity, including applicable textures, detailed trees, visible landmarks and nearby harbour detail. The mark records the quality, cell count and primary file. It applies to the camera's current detail budget. |
| `atlas.city-submitted`  | The city submitted its first frame. Traffic, transit and distant detail can continue to arrive.                                                                                                                                                                                     |
| `--landmarks`           | Visit all eight full-detail landmarks, including a minimap approach to Vancouver House.                                                                                                                                                                                             |
| `--continuity`          | Change presets within one cell, hold the next destination's land and street requests, then return to the previous view and check cache reuse.                                                                                                                                       |
| `--outage`              | Corrupt four district responses, the full ORM map and three fallback images, and interrupt worker startup. Verify recovery without another selection.                                                                                                                               |
| `--handoff-frames`      | Test downtown and Siwash Rock on Ultra. Wait for camera coverage at 3%, hold GIS for a further 860 ms, then release it. Record frame gaps through city handoff and station preparation using the same 500 ms limit.                                                                 |
| `--frames`              | Auto quality with live GIS. The test measures visible animation callback gaps from the interactive panorama through seven station completions and a further 1.8 s. Any interval of at least 500 ms fails the check.                                                                 |
| `--tour`                | Four circuits of 19 destinations with GIS held, or ten circuits with `--extended`. The test checks resident cell limits, post-GC heap and backing storage, and Three.js geometry and texture counts. The counts do not measure physical VRAM.                                       |

Submission timestamps cannot measure display latency. Frame gaps include browser scheduling, CPU work and GPU waits. The report records the nearest marks around the largest gap and any milestones within it. Compare repeated runs on the same device without competing GPU workloads. For image comparisons, freeze the in-game clock and camera, wait for `atlas.view-ready.*` with GIS held, then release GIS and capture the same camera after handoff. Water, vehicle movement and shadows contribute to pixel differences.
