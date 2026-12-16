# District streaming and frame pacing

The panorama accepts input before the full geographic model is available. A destination or a close camera view prioritizes nearby terrain, buildings, roads and vegetation. The full city continues to build in the background.

## What becomes visible

- The camera ranks 600 m cells using its frustum, focus and recent movement. A short forecast can reserve a slot up to 540 m ahead. The ordinary target set has at most 16 cells. Compatible graphics limits it to six, slow networks to four and data saver to one.
- Land and street layers maintain independent 20-cell caches. A 16 × 16 texture records which parts of the panorama to cover. Each layer keeps previously drawn cells while replacements are in flight. Closing the panorama releases its caches, decoder and masks.
- The first five WebP maps cover city colour, normal and ORM channels, leaves and bark. The original images replace them on the same Three.js textures. A failed upgrade leaves the usable image in place. Explicit selection reserves bandwidth until the primary draw and drops the reservation when cancelled.
- The eight detailed landmarks use the city's geometry workers and detail rules. Street markings, night lighting, cutaways, piers and the moored ship can appear before full simulation. Dynamic harbour movement, autonomous transit and other world simulation still require their respective data.
- Early travel can use baked elevation and footprint data. The controller receives a replacement road surface index only after the relevant meshes are indexed. Waterfront retains its old hall and collision policy while the replacement station is being built.
- Auto samples real draws during the opening view. It ignores idle intervals and needs at least 22 samples spanning 950 ms before acting. Manual quality choices remain authoritative.

## Avoiding long pauses

Background work can resume after a 1.2 s priority window even on a slow connection. A transfer gets a separate idle timer that resets on progress, an overall deadline and a retry for transient errors. A visible district can retry with backoff. A change of destination cancels obsolete work.

Road geometry, causeway preparation, ground and water indexing, occlusion, route construction and station work yield between batches. A late station prepares its new shader programs against the current render target before entering the visible scene. The renderer state is restored before awaiting driver readiness. Individual WebGL calls and large, indivisible geometry uploads may still block a frame.

## Reproducing the checks

Run `npm run build:firebase` with the repository's supported Node version. Serve the resulting client directory locally, for example with `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/client`. Use a separate terminal at the repository root and a local Chrome installation.

```sh
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../districts --all
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../slow --slow
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../tour --tour
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../frames --frames
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../slower-frames --frames --half-cpu
node tools/check-camera-regions.mjs http://127.0.0.1:4173 ../regions --early --limited
node tools/check-camera-regions.mjs http://127.0.0.1:4173 ../minimap --minimap --limited
node tools/check-opening-placement.mjs http://127.0.0.1:4173 ../placement --cold walk drive boat seaplane helicopter carry
```

The 19-view check holds raw GIS requests from navigation onward. It applies 20 Mbps download and 35 ms latency after the panorama responds, then measures elapsed time from each selection in a separate browser context. The slow check uses 1 Mbps and waits for the first usable draw.

| Observation | Meaning |
| --- | --- |
| `atlas.region-usable.*` | The primary region and its applicable first-level city and tree textures were submitted for rendering. |
| `atlas.region-ready.*` | The selected region has submitted the original textures and required primary landmark detail at the chosen quality. Other cells and optional layers can still stream. |
| `atlas.city-submitted` | The city submitted its first frame. Traffic, transit and distant detail can continue to arrive. |
| `--frames` | Auto quality with live GIS. The test measures visible animation callback gaps from the interactive panorama through seven station completions and a further 1.8 s. Any interval of at least 500 ms fails the check. |
| `--tour` | Four circuits of 19 destinations with GIS held. The test checks resident cell limits, post-GC heap and backing storage, and Three.js geometry and texture counts. The counts do not measure physical VRAM. |

Submission timestamps cannot measure display latency. Frame gaps include browser scheduling, CPU work and GPU waits. Compare repeated runs on the same device without competing GPU workloads. For image comparisons, freeze the in-game clock and camera, capture the primary view with GIS held, then release GIS and capture the same camera after handoff. Water, vehicle movement and shadows contribute to pixel differences.
