# District streaming and frame pacing

The panorama accepts input before the full geographic model is available. A destination or a close camera view prioritizes nearby terrain, buildings, roads and vegetation. The full city continues to build in the background.

## What becomes visible

- The camera ranks 600 m cells by projected screen area, focus, direction and recent use. A normal view targets up to 16 cells. Compatible graphics targets six, 2G four and data saver one. Land and streets have separate 20-cell caches. Keep the previous draw until the primary terrain and usable streets have been submitted together. A 16 × 16 mask lets the panorama fill missing layers.
- After the visible layers arrive, the controller predicts up to three extra cells using recent speed and observed request-to-decode time. Look ahead 100–200 m on foot, 300–600 m driving, 400–800 m by boat, 1–2 km in flight and up to 540 m in orbit. Skip predictions on constrained connections. A visible request can adopt an in-flight prediction.
- First-level WebPs cover city colour, normal and ORM channels, leaves and bark. City maps upgrade after the primary draw. The tree pool requests original leaves at an estimated 384 pixels of visible tree height and repeating bark at 768 pixels. These thresholds use drawing-buffer pixels, including camera zoom. Tree originals stay shared through the handoff. The build checks every channel of each lossless replacement against its source. A failed WebP request falls back to PNG, keeping the current image in place until the replacement decodes.
- The eight detailed landmarks use the city's geometry workers and detail rules. Within a priority tier their clipped screen area and distance determine order. A preset change recomputes coverage even when both locations share the same tile. Street markings, night lighting, cutaways, piers and the moored ship can appear before full simulation.
- Up to four nearest districts with street geometry can request native architectural plans for roof equipment, parapets, windows and canopies. This optional layer uses the city instance and work limits. Visible cells take priority within the selected set. Planning uses the same 1.25 ms allowance with up to 1,024 generator steps and one cell attachment per frame during opening. The city prepares its own groups in spare frames before the handoff. Optional details do not block the primary draw. Compatible graphics skips this additional layer.
- Regional rail geometry includes tracks, sleepers, elevated supports and the Main Street–Science World station exterior. The station uses the same replacement mask and guideway clearance as its live owner. Waterfront retains its hall and collision policy. Route service, carriages, passengers, dynamic harbour movement, some storefronts and street furniture, and interactive exhibits depend on their respective world data. Early travel uses baked elevation and footprint data. Road surfaces become available after indexing.
- Auto samples actual local draws, with an initial probe of up to 850 ms. A run of at least 28 stable samples spanning 500 ms can promote early. Ordinary decisions need 22 samples spanning 950 ms. A consistently overloaded device can reduce resolution with fewer samples. Idle intervals are excluded, flight applies its Balanced cap, and manual quality stays fixed.

## Avoiding long pauses

A street packet over 480 KiB is split into fragments of at most 192 KiB. Check SHA-256 on each fragment and the reassembled stream before decompressing. The retry cache retains up to 12 verified fragments (2.25 MiB) across interruptions. Foreground work can request two fragments concurrently. On a fast connection after the primary draw, the two visible street requests can each fetch one fragment at a time. Speculative work remains serial per layer.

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
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../trees --tree-demand --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../station --station --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../continuity --continuity --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../outage --outage --local
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../slow --slow
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../split --split-outage --mbps=1
node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../five --mbps=5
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
| `atlas.region-ready.*`  | The selected region has submitted the original city maps, the tree maps required by this projection and its primary landmarks. Check `treeMaps` for the actual texture level.                                                                                                               |
| `atlas.view-ready.*`    | The rendered view covers every requested land and street cell by identity, including applicable textures, detailed trees, visible landmarks and nearby harbour detail. The mark records quality, tree texture level, cell count and primary file. It applies to the camera's current detail budget. |
| `atlas.city-submitted`  | The city submitted its first frame. Traffic, transit and distant detail can continue to arrive.                                                                                                                                                                                     |
| `atlas.architecture-rendered.*` | First colour draw of an optional architectural detail mesh in a district. |
| `atlas.startup-station-rendered` | First colour draw of the regional Main Street exterior. |
| `--split-outage` | Corrupt the last fragment downtown and check that only the damaged fragment is requested twice. |
| `--auto` | Keep the first view and also wait for a later quality change to draw. Compare `firstCoverage` and `coverage`. |
| `--landmarks`           | Visit all eight full-detail landmarks, including a minimap approach to Vancouver House.                                                                                                                                                                                             |
| `--tree-demand` | Visit Science World, the coast and a close forest. Check the three texture levels and confirm each full map is requested only once. |
| `--station` | Start at the SkyTrain track preset and move to the Main Street exterior via the minimap while holding city data. |
| `--continuity`          | Change presets within one cell, hold the next destination's land and street requests, then return to the previous view and check cache reuse.                                                                                                                                       |
| `--outage`              | Corrupt four district responses, the full ORM map and three fallback images, and interrupt worker startup. Verify recovery without another selection.                                                                                                                               |
| `--handoff-frames`      | Test downtown and Siwash Rock on Ultra. Wait for camera coverage at 3%, hold GIS for a further 860 ms, then release it. Record frame gaps through city handoff and station preparation using the same 500 ms limit.                                                                 |
| `--frames`              | Auto quality with live GIS. The test measures visible animation callback gaps from the interactive panorama through seven station completions and a further 1.8 s. Any interval of at least 500 ms fails the check.                                                                 |
| `--tour`                | Four circuits of 19 destinations with GIS held, or ten circuits with `--extended`. The test checks resident cell limits, post-GC heap and backing storage, and Three.js geometry and texture counts. The counts do not measure physical VRAM.                                       |

Submission timestamps cannot measure display latency. Frame gaps include browser scheduling, CPU work and GPU waits. The report records the nearest marks around the largest gap and any milestones within it. Compare repeated runs on the same device without competing GPU workloads. For image comparisons, freeze the in-game clock and camera, wait for `atlas.view-ready.*` with GIS held, then release GIS and capture the same camera after handoff. Water, vehicle movement and shadows contribute to pixel differences.
